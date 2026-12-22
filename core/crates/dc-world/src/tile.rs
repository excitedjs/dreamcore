//! Independent terrain compilation on the 36 m survey-space tile lattice.

use dc_geo::{Mesh, Vertex};
use dc_math::{hash2, Vec3};

use crate::limits::{CELLS_PER_TILE, CELL_SIZE, TILE_SIZE};
use crate::survey::Survey;
use crate::terrain::{sample_at, TerrainSample};

const CELL_COUNT: usize = CELLS_PER_TILE as usize;
const GRID_WIDTH: usize = CELL_COUNT + 1;
const HALO_WIDTH: usize = GRID_WIDTH + 2;

/// A tile address along the survey X and Z axes, respectively.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct TileKey {
    pub i: i32,
    pub j: i32,
}

impl TileKey {
    /// The tile's closed horizontal bounds in survey metres.
    pub fn bounds(&self) -> TileBounds {
        let min_x = f64::from(self.i) * TILE_SIZE;
        let min_z = f64::from(self.j) * TILE_SIZE;
        TileBounds {
            min_x,
            max_x: min_x + TILE_SIZE,
            min_z,
            max_z: min_z + TILE_SIZE,
        }
    }
}

/// The horizontal extent of a tile in survey metres.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct TileBounds {
    pub min_x: f64,
    pub max_x: f64,
    pub min_z: f64,
    pub max_z: f64,
}

impl TileBounds {
    /// Whether the point lies inside the bounds, including shared edges.
    pub fn contains_xz(&self, x: f64, z: f64) -> bool {
        (self.min_x..=self.max_x).contains(&x) && (self.min_z..=self.max_z).contains(&z)
    }

    /// The tile center as `(x, z)` in survey metres.
    pub fn center(&self) -> (f64, f64) {
        (
            (self.min_x + self.max_x) * 0.5,
            (self.min_z + self.max_z) * 0.5,
        )
    }
}

/// A self-contained tile mesh whose positions and normals use survey axes.
#[derive(Clone, Debug)]
pub struct TilePacket {
    pub key: TileKey,
    pub mesh: Mesh,
    /// Lowest rendered terrain or water elevation before packing into `f32`.
    pub min_y: f64,
    /// Highest rendered terrain or water elevation before packing into `f32`.
    pub max_y: f64,
}

/// Compile the 13 × 13 terrain grid for a tile in row-major order (X fastest).
/// A one-cell sampling halo gives adjacent tiles identical edge normals.
pub fn compile_terrain_tile(survey: &Survey, key: TileKey) -> TilePacket {
    let bounds = key.bounds();
    let x_at = |column: usize| bounds.min_x + (column as f64 - 1.0) * CELL_SIZE;
    let z_at = |row: usize| bounds.min_z + (row as f64 - 1.0) * CELL_SIZE;

    // The lattice coordinates are exact in f64 across TileKey's address range.
    // Sample each point once, including the ring outside the emitted mesh.
    let samples: [[TerrainSample; HALO_WIDTH]; HALO_WIDTH] = std::array::from_fn(|row| {
        std::array::from_fn(|column| sample_at(x_at(column), z_at(row), survey))
    });

    let mut mesh = Mesh::with_capacity(GRID_WIDTH * GRID_WIDTH, 6 * CELL_COUNT * CELL_COUNT);
    let mut min_y = f64::INFINITY;
    let mut max_y = f64::NEG_INFINITY;
    for row in 1..=GRID_WIDTH {
        let z = z_at(row);
        for column in 1..=GRID_WIDTH {
            let x = x_at(column);
            let sample = &samples[row][column];
            let y = rendered_height(sample);
            let dx = (rendered_height(&samples[row][column + 1])
                - rendered_height(&samples[row][column - 1]))
                / (2.0 * CELL_SIZE);
            let dz = (rendered_height(&samples[row + 1][column])
                - rendered_height(&samples[row - 1][column]))
                / (2.0 * CELL_SIZE);
            let slope_squared = dx * dx + dz * dz;
            let normal_scale = (1.0 + slope_squared).sqrt().recip();
            let normal = Vec3::new(
                (-dx * normal_scale) as f32,
                normal_scale as f32,
                (-dz * normal_scale) as f32,
            );
            let vertex = Vertex::new(
                Vec3::new(x as f32, y as f32, z as f32),
                normal,
                terrain_color(sample, slope_squared.sqrt(), x, z),
            );
            mesh.vertices.push(if sample.water_surface.is_some() {
                vertex.with_water()
            } else {
                vertex
            });
            min_y = min_y.min(y);
            max_y = max_y.max(y);
        }
    }

    let stride = GRID_WIDTH as u32;
    for row in 0..CELLS_PER_TILE {
        for column in 0..CELLS_PER_TILE {
            let a = row * stride + column;
            let b = a + 1;
            let c = a + stride;
            let d = c + 1;
            mesh.indices.extend_from_slice(&[a, c, b, b, c, d]);
        }
    }

    TilePacket {
        key,
        mesh,
        min_y,
        max_y,
    }
}

fn rendered_height(sample: &TerrainSample) -> f64 {
    sample.water_surface.unwrap_or(sample.elevation)
}

fn terrain_color(sample: &TerrainSample, slope: f64, x: f64, z: f64) -> [f32; 3] {
    let color = if sample.water_surface.is_some() {
        [0.16, 0.34, 0.50]
    } else {
        let dry_mix = ((sample.elevation - 3.0) / 48.0).clamp(0.0, 1.0) as f32;
        let high_rock = ((sample.elevation - 34.0) / 60.0).clamp(0.0, 1.0);
        let steep_rock = ((slope - 0.25) / 0.35).clamp(0.0, 1.0);
        let rock_mix = high_rock.max(steep_rock) as f32;
        let grass = [0.235, 0.365, 0.195];
        let dry = [0.46, 0.43, 0.29];
        let rock = [0.44, 0.43, 0.41];
        std::array::from_fn(|channel| {
            let soil = grass[channel] + (dry[channel] - grass[channel]) * dry_mix;
            soil + (rock[channel] - soil) * rock_mix
        })
    };
    // Hash absolute lattice coordinates so both copies of an edge have the same tint.
    let cell_x = (x / CELL_SIZE) as i64 as i32;
    let cell_z = (z / CELL_SIZE) as i64 as i32;
    let variation = 0.95 + 0.10 * hash2(cell_x, cell_z, 0x51ee);
    color.map(|channel| channel * variation)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::seed::Seed;

    #[test]
    fn adjacent_tiles_share_identical_edge_vertices() {
        let survey = Survey::new(Seed::world(42));
        let west_north = compile_terrain_tile(&survey, TileKey { i: -1, j: -1 });
        let east = compile_terrain_tile(&survey, TileKey { i: 0, j: -1 });
        let south = compile_terrain_tile(&survey, TileKey { i: -1, j: 0 });
        for k in 0..GRID_WIDTH {
            let vertices = &west_north.mesh.vertices;
            for (a, b) in [
                (
                    vertices[k * GRID_WIDTH + CELL_COUNT],
                    east.mesh.vertices[k * GRID_WIDTH],
                ),
                (
                    vertices[CELL_COUNT * GRID_WIDTH + k],
                    south.mesh.vertices[k],
                ),
            ] {
                assert_eq!(a.pos.map(f32::to_bits), b.pos.map(f32::to_bits));
                assert_eq!(a.normal.map(f32::to_bits), b.normal.map(f32::to_bits));
                assert_eq!(a.color.map(f32::to_bits), b.color.map(f32::to_bits));
            }
        }
    }

    #[test]
    fn negative_indices_produce_exact_bounds_and_finite_heights() {
        let key = TileKey { i: -2, j: -3 };
        let bounds = key.bounds();
        assert_eq!(
            bounds,
            TileBounds {
                min_x: -72.0,
                max_x: -36.0,
                min_z: -108.0,
                max_z: -72.0,
            }
        );
        assert_eq!(bounds.center(), (-54.0, -90.0));
        assert!(bounds.contains_xz(-72.0, -108.0));
        assert!(bounds.contains_xz(-36.0, -72.0));
        assert!(!bounds.contains_xz(-35.99, -72.0));
        let extreme = TileKey {
            i: i32::MAX,
            j: i32::MIN,
        }
        .bounds();
        assert_eq!(extreme.max_x, (f64::from(i32::MAX) + 1.0) * TILE_SIZE);
        assert_eq!(extreme.min_z, f64::from(i32::MIN) * TILE_SIZE);

        let survey = Survey::new(Seed::world(42));
        let packet = compile_terrain_tile(&survey, key);
        assert_eq!(packet.key, key);
        assert!(packet.min_y.is_finite() && packet.max_y.is_finite());
        for vertex in &packet.mesh.vertices {
            assert!(vertex.pos[1].is_finite());
            assert!(bounds.contains_xz(f64::from(vertex.pos[0]), f64::from(vertex.pos[2])));
        }
    }

    #[test]
    fn terrain_mesh_has_expected_counts_bounds_and_winding() {
        let survey = Survey::new(Seed::world(42));
        let packet = compile_terrain_tile(&survey, TileKey { i: 2, j: 0 });
        let mesh = &packet.mesh;
        assert_eq!(mesh.vertex_count(), 169);
        assert_eq!(mesh.index_count(), 864);
        for triangle in mesh.indices.chunks_exact(3) {
            assert!(triangle.iter().all(|&i| (i as usize) < mesh.vertex_count()));
            let [a, b, c] = [triangle[0], triangle[1], triangle[2]]
                .map(|i| Vec3::from_array(mesh.vertices[i as usize].pos));
            assert!((b - a).cross(c - a).y > 0.0);
        }

        let mut min_y = f64::INFINITY;
        let mut max_y = f64::NEG_INFINITY;
        for vertex in &mesh.vertices {
            let [x, y, z] = vertex.pos.map(f64::from);
            let sample = sample_at(x, z, &survey);
            let expected_y = sample.water_surface.unwrap_or(sample.elevation);
            assert_eq!(y, f64::from(expected_y as f32));
            assert_eq!(vertex.is_water(), sample.water_surface.is_some());
            min_y = min_y.min(expected_y);
            max_y = max_y.max(expected_y);
        }
        assert_eq!((packet.min_y, packet.max_y), (min_y, max_y));
    }

    #[test]
    fn repeated_compiles_produce_identical_mesh_bytes() {
        let survey = Survey::new(Seed::world(42));
        let key = TileKey { i: 2, j: -1 };
        let a = compile_terrain_tile(&survey, key);
        let b = compile_terrain_tile(&survey, key);
        assert_eq!(a.mesh.vertex_bytes(), b.mesh.vertex_bytes());
        assert_eq!(a.mesh.index_bytes(), b.mesh.index_bytes());
        assert_eq!((a.min_y, a.max_y), (b.min_y, b.max_y));
    }

    #[test]
    fn county_tile_window_covers_the_seat_and_contains_water() {
        let survey = Survey::new(Seed::world(42));
        let seat = survey.county(0, 0).seat;
        let center = TileKey {
            i: (seat.x / TILE_SIZE).floor() as i32,
            j: (seat.z / TILE_SIZE).floor() as i32,
        };
        assert!(center.bounds().contains_xz(seat.x, seat.z));

        let mut found_water = false;
        for j in center.j - 6..=center.j + 6 {
            for i in center.i - 6..=center.i + 6 {
                let packet = compile_terrain_tile(&survey, TileKey { i, j });
                assert!(packet.min_y.is_finite() && packet.max_y.is_finite());
                for vertex in &packet.mesh.vertices {
                    if vertex.is_water() {
                        let [x, y, z] = vertex.pos;
                        let stage = sample_at(f64::from(x), f64::from(z), &survey).water_surface;
                        assert_eq!(Some(y), stage.map(|height| height as f32));
                        let [r, g, b] = vertex.color.map(f32::abs);
                        assert!(r < g && g < b);
                        found_water = true;
                    }
                }
            }
        }
        assert!(
            found_water,
            "no water-colored vertices near the county seat"
        );
    }
}
