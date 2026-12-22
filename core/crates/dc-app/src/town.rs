use dc_geo::{Mesh, Vertex};
use dc_math::Vec3;
use dc_render::{MeshGpu, Renderer};
use dc_world::county::CountyPlan;
use dc_world::frame::Frame;
use dc_world::limits::{from_q, to_q, COUNTY_PITCH, TILE_SIZE};
use dc_world::roads::{RibbonOptions, RoadRibbon};
use dc_world::survey::Survey;
use dc_world::tile::TileKey;
use wasm_bindgen::JsValue;

use crate::append_mesh;
use crate::stream::RADIUS;

type CountyAddress = (i64, i64);
const TILES_PER_COUNTY: i64 = (COUNTY_PITCH / TILE_SIZE) as i64;
pub(crate) const MAX_TOWNS: usize = 5;
// Keep extra space beyond the street endpoints for frontage, crowns and preloading.
const TOWN_REACH: f64 = 140.0;

pub(crate) struct CountyStream {
    seed: u32,
    loaded: Vec<CachedTown>,
    checked_tile: Option<TileKey>,
}

struct CachedTown {
    plan: CountyPlan,
    mesh: MeshGpu,
}

impl CountyStream {
    pub(crate) fn new(seed: u32) -> Self {
        Self {
            seed,
            loaded: Vec::with_capacity(MAX_TOWNS),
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
        self.loaded
            .retain(|town| wanted.contains(&(town.plan.column, town.plan.row)));
        for (column, row) in wanted {
            if self
                .loaded
                .iter()
                .any(|town| (town.plan.column, town.plan.row) == (column, row))
            {
                continue;
            }
            let plan = CountyPlan::build(u64::from(self.seed), survey, column, row);
            let (mesh, trees) = build_town(self.seed, survey, &plan);
            let gpu = renderer.upload_mesh(&mesh)?;
            web_sys::console::log_1(&format!(
                "[dreamcore-rust] town county=({column},{row}) roads={} buildings={} trees={trees} town_verts={} town_idx={}",
                plan.roads.len(), plan.specs.len(), mesh.vertex_count(), mesh.index_count()
            ).into());
            self.loaded.push(CachedTown { plan, mesh: gpu });
        }
        self.checked_tile = Some(tile);
        Ok(())
    }

    pub(crate) fn meshes(&self) -> impl ExactSizeIterator<Item = &MeshGpu> {
        self.loaded.iter().map(|town| &town.mesh)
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
fn county_point(frame: &Frame, x: f64, z: f64) -> (f64, f64) {
    let (x, z) = frame.point_to_display(to_q(x), to_q(z));
    (from_q(frame.u0_q + x), from_q(frame.v0_q + z))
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

/// Build a county's town mesh in the shared global survey axes.
fn build_town(seed_u32: u32, survey: &Survey, plan: &CountyPlan) -> (Mesh, usize) {
    let frame = plan.frame;
    let mut mesh = Mesh::new();

    // --- Road ribbons fitted to the survey terrain --------------------------
    for road in &plan.roads {
        let options = RibbonOptions {
            half_width: road.half_width,
            spacing: 2.5,
            crossfall: 0.02,
            grade_limit: road.grade_limit,
        };
        if let Ok(ribbon) = RoadRibbon::from_survey(&road.alignment, options, survey) {
            let color = if road.half_width > 4.0 {
                [0.235, 0.235, 0.245]
            } else {
                [0.285, 0.285, 0.295]
            };
            append_ribbon(&mut mesh, &ribbon, &frame, color, road.extra_lift);
        }
    }

    // --- Frontage building shells (frame-mapped, yaw corrected) --------------
    let mut specs = plan.specs.clone();
    let turn = frame.turn as f64 * std::f64::consts::FRAC_PI_2;
    for spec in &mut specs {
        (spec.center[0], spec.center[2]) = county_point(&frame, spec.center[0], spec.center[2]);
        spec.rotation_y += turn;
    }
    let town = dc_world::programs::build_town_mesh(&specs);
    append_mesh(&mut mesh, &town);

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
    let mut mapped_trees: Vec<dc_ecology::TreeSpec> = Vec::with_capacity(tree_specs.len());
    for t in &tree_specs {
        let (x, z) = county_point(&frame, t.x, t.z);
        mapped_trees.push(dc_ecology::TreeSpec {
            x,
            y: t.y,
            z,
            seed: t.seed,
            species: t.species,
            height: t.height,
        });
    }
    let forest = dc_ecology::build_forest(&mapped_trees);
    append_mesh(&mut mesh, &forest);
    let trees = mapped_trees.len();

    (mesh, trees)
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
