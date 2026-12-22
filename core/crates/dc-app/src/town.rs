use dc_ecology::TreeSpec;
use dc_render::{MeshGpu, Renderer};
use dc_world::county::CountyPlan;
use dc_world::frame::Frame;
use dc_world::limits::{from_q, to_q, COUNTY_PITCH, TILE_SIZE};
use dc_world::survey::Survey;
use dc_world::tile::TileKey;
use wasm_bindgen::JsValue;

use crate::content::{building_to_global, ContentStream};
use crate::stream::RADIUS;
use crate::walk::{Collider, Obb};

type CountyAddress = (i64, i64);
const TILES_PER_COUNTY: i64 = (COUNTY_PITCH / TILE_SIZE) as i64;
pub(crate) const MAX_TOWNS: usize = 5;
// Keep extra space beyond the street endpoints for frontage, crowns and preloading.
const TOWN_REACH: f64 = 140.0;

pub(crate) struct CountyStream {
    seed: u32,
    loaded: Vec<CachedTown>,
    colliders: Vec<Collider>,
    checked_tile: Option<TileKey>,
}

struct CachedTown {
    plan: CountyPlan,
    trees: MeshGpu,
    tree_specs: Vec<TreeSpec>,
    content: ContentStream,
    buildings: Vec<Obb>,
}

impl CountyStream {
    pub(crate) fn new(seed: u32) -> Self {
        Self {
            seed,
            loaded: Vec::with_capacity(MAX_TOWNS),
            colliders: Vec::new(),
            checked_tile: None,
        }
    }

    pub(crate) fn ensure(
        &mut self,
        survey: &Survey,
        tile: TileKey,
        renderer: &Renderer,
    ) -> Result<(), JsValue> {
        if self.checked_tile == Some(tile) {
            return Ok(());
        }

        let wanted = nearby_counties(survey, tile);
        self.checked_tile = None;
        // Drop evicted towns before uploading so the GPU cache stays bounded.
        let old_count = self.loaded.len();
        self.loaded
            .retain(|town| wanted.contains(&(town.plan.column, town.plan.row)));
        let retained = self.loaded.len();
        let loaded = wanted.into_iter().try_for_each(|(column, row)| -> Result<(), JsValue> {
            if self
                .loaded
                .iter()
                .any(|town| (town.plan.column, town.plan.row) == (column, row))
            {
                return Ok(());
            }
            let plan = CountyPlan::build(u64::from(self.seed), survey, column, row);
            let tree_specs = plan_trees(self.seed, survey, &plan);
            let mesh = dc_ecology::build_forest(&tree_specs);
            let gpu = renderer.upload_mesh(&mesh)?;
            let content = ContentStream::new(&plan);
            let buildings = plan.specs.iter().map(|&spec| Obb::from_building(&building_to_global(&plan.frame, spec))).collect();
            web_sys::console::log_1(&format!(
                "[dreamcore-rust] town county=({column},{row}) planned_roads={} planned_buildings={} trees={} tree_verts={}",
                plan.roads.len(), plan.specs.len(), tree_specs.len(), mesh.vertex_count()
            ).into());
            self.loaded.push(CachedTown {
                plan,
                trees: gpu,
                tree_specs,
                content,
                buildings,
            });
            Ok(())
        });
        if retained != old_count || retained != self.loaded.len() {
            // Include preloaded neighbors whose buildings or trees can cross county edges.
            self.colliders.clear();
            self.colliders.extend(self.loaded.iter().flat_map(|town| {
                town.buildings
                    .iter()
                    .copied()
                    .map(Collider::Building)
                    .chain(town.tree_specs.iter().map(Collider::from_tree))
            }));
        }
        loaded?;
        for town in &mut self.loaded {
            town.content.ensure(tile, &town.plan, survey, renderer)?;
        }
        self.checked_tile = Some(tile);
        Ok(())
    }

    pub(crate) fn meshes(&self) -> impl Iterator<Item = &MeshGpu> {
        self.loaded
            .iter()
            .flat_map(|town| std::iter::once(&town.trees).chain(town.content.mesh()))
    }

    pub(crate) fn county_count(&self) -> usize {
        self.loaded.len()
    }

    pub(crate) fn colliders(&self) -> &[Collider] {
        &self.colliders
    }

    pub(crate) fn sidewalk_height_at(&self, position: dc_math::Vec3) -> Option<f32> {
        self.loaded
            .iter()
            .filter_map(|town| town.content.sidewalk_height_at(position))
            .reduce(f32::max)
    }

    /// World-space AABB reflection proxies for the nearest buildings to
    /// `focus`, capped to the BVH's 256-box limit.
    pub(crate) fn ray_boxes(&self, focus: dc_math::Vec3, max: usize) -> Vec<dc_render::RayBox> {
        let mut boxes: Vec<(f32, dc_render::RayBox)> = self
            .loaded
            .iter()
            .flat_map(|town| town.buildings.iter().map(|obb| {
                let (min, max) = obb.aabb();
                let center = (min + max) * 0.5;
                let dist = (center.x - focus.x).hypot(center.z - focus.z);
                (dist, dc_render::RayBox { min, max })
            }))
            .collect();
        boxes.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal));
        boxes.into_iter().take(max).map(|(_, rb)| rb).collect()
    }

    pub(crate) fn content_counts(&self) -> (usize, usize) {
        self.loaded.iter().fold((0, 0), |(roads, buildings), town| {
            let (town_roads, town_buildings) = town.content.counts();
            (roads + town_roads, buildings + town_buildings)
        })
    }
}

pub(crate) fn county_at_tile(tile: TileKey) -> CountyAddress {
    // Columns start at pitch multiples. Valley rows straddle their nominal axes.
    (
        i64::from(tile.i).div_euclid(TILES_PER_COUNTY),
        (i64::from(tile.j) + TILES_PER_COUNTY / 2).div_euclid(TILES_PER_COUNTY),
    )
}

fn nearby_counties(survey: &Survey, tile: TileKey) -> Vec<CountyAddress> {
    let active = county_at_tile(tile);
    let (x, z) = tile.bounds().center();
    let reach = (f64::from(RADIUS) + 0.5) * TILE_SIZE + TOWN_REACH;
    let mut nearby = Vec::with_capacity(MAX_TOWNS);
    nearby.push((active, 0.0));
    for row in active.1 - 1..=active.1 + 1 {
        for column in active.0 - 1..=active.0 + 1 {
            if (column, row) == active {
                continue;
            }
            let seat = survey.county(column, row).seat;
            let dx = x - seat.x;
            let dz = z - seat.z;
            if dx.abs() <= reach && dz.abs() <= reach {
                nearby.push(((column, row), dx * dx + dz * dz));
            }
        }
    }
    nearby.sort_by(|a, b| a.1.total_cmp(&b.1));
    nearby
        .into_iter()
        .take(MAX_TOWNS)
        .map(|(address, _)| address)
        .collect()
}

/// Rotate about the county seat while keeping the result in global space.
pub(crate) fn county_point(frame: &Frame, x: f64, z: f64) -> (f64, f64) {
    let (x, z) = frame.point_to_display(to_q(x), to_q(z));
    (from_q(frame.u0_q + x), from_q(frame.v0_q + z))
}

/// County-wide street-tree specs in the global survey axes.
fn plan_trees(seed_u32: u32, survey: &Survey, plan: &CountyPlan) -> Vec<TreeSpec> {
    let frame = plan.frame;
    // --- Street trees along the same road alignments -------------------------
    let mut polylines: Vec<Vec<[f64; 2]>> = Vec::with_capacity(plan.roads.len());
    for road in &plan.roads {
        let pts = road
            .alignment
            .sample(2.5)
            .map(|poses| {
                poses
                    .iter()
                    .map(|p| [p.position[0], p.position[2]])
                    .collect()
            })
            .unwrap_or_default();
        polylines.push(pts);
    }
    let centers: Vec<dc_ecology::RoadCenterline<'_>> = plan
        .roads
        .iter()
        .zip(polylines.iter())
        .map(|(road, points)| dc_ecology::RoadCenterline {
            points,
            half_width: road.half_width,
        })
        .collect();
    let tree_specs = dc_ecology::plan_street_trees(seed_u32 as u64 ^ 0x7ee5, survey, &centers);
    let mut mapped_trees = tree_specs;
    for tree in &mut mapped_trees {
        (tree.x, tree.z) = county_point(&frame, tree.x, tree.z);
    }
    // Remove trees whose canopy would intersect a building façade. The ecology
    // planner is intentionally building-unaware; apply the county footprint
    // clearance here using the same global OBBs as the walk colliders.
    let building_boxes: Vec<(dc_math::Vec3, dc_math::Vec3)> = plan
        .specs
        .iter()
        .map(|spec| {
            let global = building_to_global(&frame, *spec);
            Obb::from_building(&global).aabb()
        })
        .collect();
    mapped_trees.retain(|tree| {
        let canopy_r = (tree.height as f32 * 0.20).max(1.1);
        let px = tree.x as f32;
        let pz = tree.z as f32;
        for (min, max) in &building_boxes {
            // Distance from the tree centre to the building's XZ AABB.
            let dx = if px < min.x {
                min.x - px
            } else if px > max.x {
                px - max.x
            } else {
                0.0
            };
            let dz = if pz < min.z {
                min.z - pz
            } else if pz > max.z {
                pz - max.z
            } else {
                0.0
            };
            if dx.hypot(dz) < canopy_r * 0.75 + 0.35 {
                return false;
            }
        }
        true
    });
    mapped_trees
}

#[cfg(test)]
mod tests {
    use super::*;
    use dc_world::seed::Seed;

    #[test]
    fn county_rotation_keeps_the_seat_and_rotates_offsets() {
        let (x, z) = (153.25, -224.5);
        for (turn, (dx, dz)) in [(10.0, 0.0), (0.0, -10.0), (-10.0, 0.0), (0.0, 10.0)]
            .into_iter()
            .enumerate()
        {
            let frame = Frame::new(x, z, turn as u32);
            assert_eq!(county_point(&frame, x, z), (x, z));
            assert_eq!(county_point(&frame, x + 10.0, z), (x + dx, z + dz));
        }
    }

    #[test]
    fn county_address_uses_west_edges_and_centered_valley_rows() {
        for (tile, address) in [
            (TileKey { i: 0, j: 0 }, (0, 0)),
            (TileKey { i: 31, j: -16 }, (0, 0)),
            (TileKey { i: 32, j: 16 }, (1, 1)),
            (TileKey { i: -1, j: 15 }, (-1, 0)),
            (TileKey { i: -33, j: -17 }, (-2, -1)),
        ] {
            assert_eq!(county_at_tile(tile), address);
        }
    }

    #[test]
    fn neighboring_towns_preload_across_county_edges_and_age_out_with_distance() {
        let survey = Survey::new(Seed::world(20261221));
        let home = survey.county(0, 0).seat;
        let row = (home.z / TILE_SIZE).floor() as i32;
        let west_of_home = nearby_counties(&survey, TileKey { i: -1, j: row });
        assert_eq!(west_of_home[0], (-1, 0));
        assert!(west_of_home.contains(&(0, 0)));
        assert!(west_of_home.len() <= MAX_TOWNS);

        let away = nearby_counties(&survey, TileKey { i: -20, j: row });
        assert_eq!(away[0], (-1, 0));
        assert!(!away.contains(&(0, 0)));
    }
}
