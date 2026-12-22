use std::collections::HashMap;

use dc_geo::{Mesh, Vertex};
use dc_math::Vec3;
use dc_render::{MeshGpu, Renderer};
use dc_world::county::{CountyPlan, PlannedRoad};
use dc_world::frame::Frame;
use dc_world::limits::TILE_SIZE;
use dc_world::programs::build_town_mesh_with_shops;
use dc_world::roads::{RibbonOptions, RoadRibbon, CURB_W, SIDEWALK_W};
use dc_world::survey::Survey;
use dc_world::terrain::height_at;
use dc_world::tile::{TileBounds, TileKey};
use dc_world::zoning::BuildingSpec;
use wasm_bindgen::JsValue;

use crate::append_mesh;
use crate::shop::{plan_shops, Shop};
use crate::sidewalk::{append_sidewalks, WalkSurface};
use crate::stream::{ring_keys, RADIUS};
use crate::town::county_point;

pub(crate) const ROAD_SPACING: f64 = 2.5;

#[derive(Default)]
struct TileContent {
    buildings: Vec<BuildingSpec>,
    roads: Vec<usize>,
    shops: Vec<Shop>,
}

/// Index a county's visible content by global tile. Keep one combined GPU
/// mesh for the current selection and release it when the selection is empty.
pub(crate) struct ContentStream {
    tiles: HashMap<TileKey, TileContent>,
    visible: VisibleContent,
    mesh: Option<MeshGpu>,
    walk_surfaces: Vec<WalkSurface>,
    drawn_roads: usize,
}

#[derive(Default, PartialEq, Eq)]
struct VisibleContent {
    building_tiles: Vec<TileKey>,
    roads: Vec<usize>,
}

impl ContentStream {
    pub(crate) fn new(plan: &CountyPlan) -> Self {
        let mut tiles = index_tiles(plan);
        for shop in plan_shops(plan) {
            tiles
                .entry(building_tile(shop.building))
                .or_default()
                .shops
                .push(shop);
        }
        Self {
            tiles,
            visible: VisibleContent::default(),
            mesh: None,
            walk_surfaces: Vec::new(),
            drawn_roads: 0,
        }
    }

    pub(crate) fn ensure(
        &mut self,
        center: TileKey,
        plan: &CountyPlan,
        survey: &Survey,
        renderer: &Renderer,
    ) -> Result<(), JsValue> {
        let visible = self.select(ring_keys(center, RADIUS), plan.roads.len());
        if visible == self.visible {
            return Ok(());
        }

        let mut mesh = Mesh::new();
        let mut walk_surfaces = Vec::new();
        let mut drawn_roads = 0;
        for &index in &visible.roads {
            let road = &plan.roads[index];
            let options = RibbonOptions {
                half_width: road.half_width,
                spacing: ROAD_SPACING,
                crossfall: 0.02,
                grade_limit: road.grade_limit,
            };
            if let Ok(ribbon) = RoadRibbon::from_terrain(&road.alignment, options, |x, z| {
                // The county geometry is rotated about the seat. Fit against
                // the terrain at its final location in the global tile stream.
                let (x, z) = county_point(&plan.frame, x, z);
                height_at(x, z, survey)
            }) {
                let color = if road.half_width > 4.0 {
                    [0.235, 0.235, 0.245]
                } else {
                    [0.285, 0.285, 0.295]
                };
                append_ribbon(&mut mesh, &ribbon, &plan.frame, color, road.extra_lift);
                append_sidewalks(
                    &mut mesh,
                    &mut walk_surfaces,
                    &ribbon,
                    road,
                    &plan.roads,
                    &plan.frame,
                );
                drawn_roads += 1;
            }
        }
        for key in &visible.building_tiles {
            let tile = &self.tiles[key];
            append_mesh(
                &mut mesh,
                &build_town_mesh_with_shops(&tile.buildings, |spec| {
                    tile.shops.iter().any(|shop| shop.building == *spec)
                }),
            );
            for shop in &tile.shops {
                shop.append(&mut mesh, |pos| sidewalk_height_at(&walk_surfaces, pos));
            }
        }

        if mesh.indices.is_empty() {
            self.mesh = None;
        } else if let Some(gpu) = &mut self.mesh {
            gpu.replace(&mesh)?;
        } else {
            self.mesh = Some(renderer.upload_mesh(&mesh)?);
        }
        self.visible = visible;
        self.walk_surfaces = walk_surfaces;
        self.drawn_roads = drawn_roads;
        Ok(())
    }

    fn select(&self, keys: impl Iterator<Item = TileKey>, road_count: usize) -> VisibleContent {
        let mut building_tiles = Vec::new();
        let mut referenced_roads = vec![false; road_count];
        for key in keys {
            if let Some(tile) = self.tiles.get(&key) {
                if !tile.buildings.is_empty() {
                    building_tiles.push(key);
                }
                for &road in &tile.roads {
                    referenced_roads[road] = true;
                }
            }
        }
        let roads = referenced_roads
            .into_iter()
            .enumerate()
            .filter_map(|(index, referenced)| referenced.then_some(index))
            .collect();
        VisibleContent {
            building_tiles,
            roads,
        }
    }

    pub(crate) fn mesh(&self) -> Option<&MeshGpu> {
        self.mesh.as_ref()
    }

    pub(crate) fn sidewalk_height_at(&self, position: Vec3) -> Option<f32> {
        sidewalk_height_at(&self.walk_surfaces, position)
    }

    pub(crate) fn counts(&self) -> (usize, usize) {
        let buildings = self
            .visible
            .building_tiles
            .iter()
            .map(|key| self.tiles[key].buildings.len())
            .sum();
        (self.drawn_roads, buildings)
    }
}

fn sidewalk_height_at(surfaces: &[WalkSurface], position: Vec3) -> Option<f32> {
    surfaces
        .iter()
        .filter_map(|surface| surface.height_at(position))
        .reduce(f32::max)
}

fn building_tile(spec: BuildingSpec) -> TileKey {
    let [x, _, z] = spec.center;
    TileKey {
        i: (x / TILE_SIZE).floor() as i32,
        j: (z / TILE_SIZE).floor() as i32,
    }
}

fn index_tiles(plan: &CountyPlan) -> HashMap<TileKey, TileContent> {
    let mut tiles = HashMap::<TileKey, TileContent>::new();
    let mut source_tiles: Vec<_> = plan.content_tiles().into_iter().collect();
    source_tiles.sort_by_key(|key| (key.j, key.i));
    let road_bounds: Vec<_> = plan
        .roads
        .iter()
        .map(|road| road_bounds(&plan.frame, road))
        .collect();
    for source in source_tiles {
        for spec in plan.specs_in_tile(source) {
            let spec = building_to_global(&plan.frame, *spec);
            // The rotated source lattice can straddle global tile edges. Assign
            // each transformed center to exactly one global tile.
            let key = building_tile(spec);
            tiles.entry(key).or_default().buildings.push(spec);
        }

        let bounds = source.bounds();
        let a = county_point(&plan.frame, bounds.min_x, bounds.min_z);
        let b = county_point(&plan.frame, bounds.max_x, bounds.max_z);
        for road in plan.roads_intersecting_tile(source) {
            let index = plan
                .roads
                .iter()
                .position(|candidate| std::ptr::eq(candidate, road))
                .unwrap();
            if let Some(road) = road_bounds[index] {
                // Trim the rotated candidate tile to the road and sidewalk extent.
                let min_x = a.0.min(b.0).max(road.min_x);
                let max_x = a.0.max(b.0).min(road.max_x);
                let min_z = a.1.min(b.1).max(road.min_z);
                let max_z = a.1.max(b.1).min(road.max_z);
                if min_x <= max_x && min_z <= max_z {
                    for j in touching_tiles(min_z, max_z) {
                        for i in touching_tiles(min_x, max_x) {
                            let roads = &mut tiles.entry(TileKey { i, j }).or_default().roads;
                            if !roads.contains(&index) {
                                roads.push(index);
                            }
                        }
                    }
                }
            }
        }
    }
    tiles
}

pub(crate) fn building_to_global(frame: &Frame, mut spec: BuildingSpec) -> BuildingSpec {
    (spec.center[0], spec.center[2]) = county_point(frame, spec.center[0], spec.center[2]);
    spec.rotation_y += f64::from(frame.turn) * std::f64::consts::FRAC_PI_2;
    spec
}

fn touching_tiles(min: f64, max: f64) -> std::ops::RangeInclusive<i32> {
    // A ribbon touching an edge may be selected by either adjoining tile.
    ((min / TILE_SIZE).ceil() - 1.0) as i32..=(max / TILE_SIZE).floor() as i32
}

fn road_bounds(frame: &Frame, road: &PlannedRoad) -> Option<TileBounds> {
    // Bound the two outer sidewalk edges before compiling the visible mesh.
    let reach = road.half_width + CURB_W + SIDEWALK_W;
    let mut points = road
        .alignment
        .sample(ROAD_SPACING)
        .ok()?
        .into_iter()
        .flat_map(|pose| {
            let [x, _, z] = pose.position;
            let [nx, nz] = pose.normal;
            [-reach, reach].map(|w| county_point(frame, x + nx * w, z + nz * w))
        });
    let (x, z) = points.next()?;
    let first = TileBounds {
        min_x: x,
        max_x: x,
        min_z: z,
        max_z: z,
    };
    Some(points.fold(first, |mut bounds, (x, z)| {
        bounds.min_x = bounds.min_x.min(x);
        bounds.max_x = bounds.max_x.max(x);
        bounds.min_z = bounds.min_z.min(z);
        bounds.max_z = bounds.max_z.max(z);
        bounds
    }))
}

/// Append one terrain-fitted survey ribbon to the global mesh.
fn append_ribbon(
    mesh: &mut Mesh,
    ribbon: &RoadRibbon,
    frame: &Frame,
    color: [f32; 3],
    extra_lift: f32,
) {
    let base = mesh.vertex_count() as u32;
    let n = ribbon.vertices.len();

    let mut display = Vec::with_capacity(n);
    for v in &ribbon.vertices {
        let (x, z) = county_point(frame, v[0], v[2]);
        display.push(Vec3::new(x as f32, v[1] as f32 + extra_lift, z as f32));
    }

    // Accumulate smooth face normals in display space.
    let mut normals = vec![Vec3::ZERO; n];
    for tri in ribbon.indices.chunks(3) {
        if tri.len() != 3 {
            continue;
        }
        let a = display[tri[0] as usize];
        let b = display[tri[1] as usize];
        let c = display[tri[2] as usize];
        let mut face = (b - a).cross(c - a);
        if face.y < 0.0 {
            face = -face;
        }
        for &idx in tri {
            normals[idx as usize] += face;
        }
    }
    for (i, p) in display.into_iter().enumerate() {
        let nrm = normals[i];
        let nrm = if nrm.length_squared() > 1e-12 {
            nrm.normalize()
        } else {
            Vec3::Y
        };
        mesh.vertices.push(Vertex::new(p, nrm, color));
    }
    for idx in &ribbon.indices {
        mesh.indices.push(base + idx);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use dc_world::seed::Seed;

    const APP_SEED: u32 = 20261221;

    fn home_plan() -> CountyPlan {
        let survey = Survey::new(Seed::world(APP_SEED));
        CountyPlan::build(u64::from(APP_SEED), &survey, 0, 0)
    }

    #[test]
    fn overlapping_tile_references_emit_each_road_identity_once() {
        let mut plan = home_plan();
        plan.roads.truncate(1);
        plan.roads.push(plan.roads[0].clone());
        plan.specs.clear();
        let content = ContentStream::new(&plan);
        let first = TileKey { i: 4, j: 6 };
        let tiles: Vec<_> = content.tiles.keys().copied().collect();
        assert!(tiles.len() > 1);
        for &tile in &tiles {
            assert_eq!(content.select(std::iter::once(tile), 2).roads, [0, 1]);
        }
        assert_eq!(content.select(ring_keys(first, RADIUS), 2).roads, [0, 1]);
        assert!(content
            .select(ring_keys(TileKey { i: -30, j: 6 }, RADIUS), 2)
            .roads
            .is_empty());
    }

    #[test]
    fn a_tile_touching_only_the_rotated_sidewalk_selects_its_road() {
        let mut plan = home_plan();
        plan.frame = Frame::new(0.0, 0.0, 1);
        plan.specs.clear();
        plan.roads.truncate(1);
        let road = &mut plan.roads[0];
        road.alignment =
            dc_world::alignment::Alignment::from_plan(&[[-20.0, 34.0], [-10.0, 34.0]], 18.0)
                .unwrap();
        road.half_width = 1.0;

        let content = ContentStream::new(&plan);
        // The rotated asphalt ends at x=35, while the pavers reach x=36.39.
        let keys = [TileKey { i: 0, j: 0 }, TileKey { i: 1, j: 0 }];
        assert_eq!(content.select(keys[1..].iter().copied(), 1).roads, [0]);
        assert_eq!(content.select(keys.into_iter(), 1).roads, [0]);
        assert!(content
            .select([TileKey { i: 2, j: 0 }].into_iter(), 1)
            .roads
            .is_empty());
    }

    #[test]
    fn transformed_buildings_partition_by_global_pad_center() {
        let plan = home_plan();
        let content = ContentStream::new(&plan);
        assert_eq!(
            content
                .tiles
                .values()
                .map(|tile| tile.buildings.len())
                .sum::<usize>(),
            plan.specs.len()
        );

        for original in &plan.specs {
            let (x, z) = county_point(&plan.frame, original.center[0], original.center[2]);
            let center = [x, original.center[1], z];
            let owner = TileKey {
                i: (x / TILE_SIZE).floor() as i32,
                j: (z / TILE_SIZE).floor() as i32,
            };
            assert_eq!(
                content.tiles[&owner]
                    .buildings
                    .iter()
                    .filter(|spec| spec.center == center)
                    .count(),
                1
            );
        }
    }

    #[test]
    fn a_rotated_building_on_a_global_seam_has_one_owner() {
        let mut plan = home_plan();
        plan.frame = Frame::new(10.0, 20.0, 1);
        plan.roads.clear();
        plan.specs.truncate(1);
        plan.specs[0].center = [-6.0, 8.0, 46.0];
        let content = ContentStream::new(&plan);
        assert_eq!(content.tiles.len(), 1);
        let owner = TileKey { i: 1, j: 1 };
        assert_eq!(content.tiles[&owner].buildings[0].center, [36.0, 8.0, 36.0]);
        assert_eq!(
            content.select(ring_keys(owner, 0), 0).building_tiles,
            [owner]
        );
        assert!(content
            .select(ring_keys(TileKey { i: 0, j: 1 }, 0), 0)
            .building_tiles
            .is_empty());
    }
}
