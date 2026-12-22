//! dc-world: deterministic procedural town generation.
//!
//! This is the redesigned generation core. The first milestone wires the
//! end-to-end pipeline (seed -> terrain + blocks -> packed [`Mesh`]); the full
//! district / street / vegetation systems are ported into focused modules on
//! top of this data-oriented foundation.

pub mod frame;
pub mod limits;
pub mod seed;

// Domain modules (ported incrementally; owned by focused workers).
pub mod alignment;
pub mod county;
pub mod ecology;
pub mod geology;
pub mod programs;
pub mod roads;
pub mod survey;
pub mod tile;
pub mod terrain;
pub mod watershed;
pub mod zoning;

use dc_geo::Mesh;
use dc_math::{fbm2, Rng, Vec3};
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct WorldConfig {
    pub seed: u64,
    /// Half-extent of the square terrain in world units.
    pub extent: f32,
    /// Terrain resolution (segments per side).
    pub terrain_segments: u32,
    pub building_count: u32,
}

impl Default for WorldConfig {
    fn default() -> Self {
        Self { seed: 20261221, extent: 60.0, terrain_segments: 96, building_count: 120 }
    }
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct WorldStats {
    pub vertices: usize,
    pub indices: usize,
    pub buildings: u32,
}

#[derive(Clone, Debug)]
pub struct GeneratedWorld {
    pub mesh: Mesh,
    pub stats: WorldStats,
}

/// Shared terrain height function so buildings can sit on the surface.
pub fn terrain_height(x: f32, z: f32, seed: u64) -> f32 {
    let broad = fbm2(x * 0.018, z * 0.018, seed ^ 0x51ee, 4);
    let detail = fbm2(x * 0.09, z * 0.09, seed ^ 0x7e57, 3);
    (broad - 0.5) * 7.0 + (detail - 0.5) * 0.9
}

fn terrain_color(h: f32, slope_hint: f32) -> [f32; 3] {
    // Grass -> dry earth -> paved grey by altitude / slope.
    let grass = [0.23, 0.36, 0.20];
    let dry = [0.45, 0.42, 0.28];
    let pave = [0.42, 0.43, 0.44];
    let t = ((h + 3.0) / 7.0).clamp(0.0, 1.0);
    let mut c = [
        grass[0] + (dry[0] - grass[0]) * t,
        grass[1] + (dry[1] - grass[1]) * t,
        grass[2] + (dry[2] - grass[2]) * t,
    ];
    let s = slope_hint.clamp(0.0, 1.0) * 0.5;
    c[0] += (pave[0] - c[0]) * s;
    c[1] += (pave[1] - c[1]) * s;
    c[2] += (pave[2] - c[2]) * s;
    c
}

const PALETTE: [[f32; 3]; 8] = [
    [0.78, 0.72, 0.62], // warm plaster
    [0.72, 0.55, 0.45], // brick
    [0.62, 0.66, 0.70], // cool concrete
    [0.80, 0.78, 0.70], // cream
    [0.55, 0.60, 0.58], // sage
    [0.70, 0.60, 0.52], // clay
    [0.66, 0.68, 0.72], // grey
    [0.82, 0.74, 0.58], // sand
];

/// Generate the demo world used to validate the Rust -> WASM -> WebGL2 path.
pub fn generate(config: &WorldConfig) -> GeneratedWorld {
    let mut rng = Rng::new(config.seed);
    let mut mesh = Mesh::with_capacity(200_000, 400_000);

    // --- Terrain heightfield -------------------------------------------------
    let n = config.terrain_segments;
    let row = n + 1;
    let mut heights = vec![0.0f32; (row * row) as usize];
    let span = config.extent * 2.0;
    for iz in 0..row {
        for ix in 0..row {
            let x = -config.extent + (ix as f32 / n as f32) * span;
            let z = -config.extent + (iz as f32 / n as f32) * span;
            heights[(iz * row + ix) as usize] = terrain_height(x, z, config.seed);
        }
    }
    mesh.add_heightfield(
        Vec3::new(-config.extent, 0.0, -config.extent),
        span,
        span,
        n,
        n,
        &heights,
        |x, z, h| {
            let hx = terrain_height(x + 1.0, z, config.seed) - terrain_height(x - 1.0, z, config.seed);
            let hz = terrain_height(x, z + 1.0, config.seed) - terrain_height(x, z - 1.0, config.seed);
            terrain_color(h, (hx * hx + hz * hz).sqrt())
        },
    );

    // --- Deterministic building blocks --------------------------------------
    let mut buildings = 0u32;
    let cell = 9.0;
    let mut placed = 0u32;
    let attempts = config.building_count * 6;
    for _ in 0..attempts {
        if placed >= config.building_count {
            break;
        }
        let gx = rng.range_f32(-config.extent + 6.0, config.extent - 6.0);
        let gz = rng.range_f32(-config.extent + 6.0, config.extent - 6.0);
        // Keep buildings off the steepest terrain.
        let h0 = terrain_height(gx, gz, config.seed);
        let slope = (terrain_height(gx + 1.5, gz, config.seed) - h0).abs()
            + (terrain_height(gx, gz + 1.5, config.seed) - h0).abs();
        if slope > 1.4 {
            continue;
        }
        let w = rng.range_f32(3.2, 6.4);
        let d = rng.range_f32(3.2, 6.4);
        let h = rng.range_f32(3.0, 11.0);
        // Snap to a loose street grid.
        let x = (gx / cell).round() * cell + rng.range_f32(-1.2, 1.2);
        let z = (gz / cell).round() * cell + rng.range_f32(-1.2, 1.2);
        let base_y = terrain_height(x, z, config.seed);
        let color = PALETTE[(rng.next_u64() as usize) % PALETTE.len()];
        // Slight per-building tone variation.
        let tone = rng.range_f32(0.92, 1.06);
        let c = [color[0] * tone, color[1] * tone, color[2] * tone];
        mesh.add_box(Vec3::new(x, base_y + h * 0.5, z), Vec3::new(w * 0.5, h * 0.5, d * 0.5), c);
        buildings += 1;
        placed += 1;
    }

    let stats = WorldStats {
        vertices: mesh.vertex_count(),
        indices: mesh.index_count(),
        buildings,
    };
    GeneratedWorld { mesh, stats }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn generation_is_deterministic() {
        let cfg = WorldConfig { terrain_segments: 16, building_count: 20, ..Default::default() };
        let a = generate(&cfg);
        let b = generate(&cfg);
        assert_eq!(a.mesh.vertices.len(), b.mesh.vertices.len());
        assert_eq!(a.mesh.indices, b.mesh.indices);
        assert_eq!(a.stats.buildings, b.stats.buildings);
    }
}
