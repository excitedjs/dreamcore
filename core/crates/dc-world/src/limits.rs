//! Canonical world-generation constants and fixed-point quantization.
//!
//! These mirror the engineering limits of the legacy v3 generator
//! (`src/world/v3/limits.js`) but are re-expressed as Rust constants. The
//! fixed-point convention is `Q = 1024` ticks per metre so that all exact
//! powers of two remain exactly representable when converted to f32.

/// Fixed-point ticks per metre.
pub const Q: i64 = 1024;
/// Display tile size in metres.
pub const TILE_SIZE: f64 = 36.0;
/// Tile size in ticks.
pub const TILE_TICKS: i64 = (TILE_SIZE as i64) * Q; // 36864
/// Grid cell size in metres.
pub const CELL_SIZE: f64 = 3.0;
/// Cell size in ticks.
pub const CELL_TICKS: i64 = (CELL_SIZE as i64) * Q; // 3072
/// Cells per tile (12 x 12).
pub const CELLS_PER_TILE: u32 = (TILE_SIZE / CELL_SIZE) as u32;

// Macro pitches (metres).
pub const REGION_PITCH: f64 = 4608.0;
pub const BASIN_PITCH: f64 = 1152.0;
pub const COUNTY_PITCH: f64 = 1152.0;

// Walker / navigation engineering limits (must match dc-nav).
pub const WALKER_RADIUS: f32 = 0.26;
pub const WALKER_EYE: f32 = 1.58;
pub const WALKER_STEP_UP: f32 = 0.345;
pub const WALKER_DROP_MAX: f32 = 0.44;
pub const WALKER_SUBSTEP: f32 = 0.092;
pub const HEADROOM_MIN: f32 = 2.1;
pub const STAIR_MAX_RISE: f32 = 0.17;
pub const STAIR_MIN_TREAD: f32 = 0.30;
pub const RAMP_MAX_GRADE: f32 = 1.0 / 12.0;
pub const NATURAL_WALK_MAX_GRADE: f32 = 0.35;
pub const TRUNK_MAX_GRADE: f32 = 0.06;
pub const LANE_MAX_GRADE: f32 = 0.08;
pub const CROSSFALL_MAX: f32 = 0.02;

// Hard per-tile budgets.
pub const MAX_SEGMENTS_PER_CELL: u32 = 32;
pub const MAX_BIN_TRIS: u32 = 64;
pub const MAX_PROXY_TRIS: u32 = 3500;
pub const MAX_FULL_TRIS: u32 = 250_000;
pub const MAX_RAY_PRIMS_PER_TILE: u32 = 42_000;

/// Quantize metres to signed ticks (nearest, ties toward +infinity).
#[inline]
pub fn to_q(metres: f64) -> i64 {
    debug_assert!(metres.is_finite());
    let scaled = metres * Q as f64;
    if scaled == scaled.trunc() {
        scaled as i64
    } else {
        (scaled + 0.5).floor() as i64
    }
}

/// Convert ticks back to metres.
#[inline]
pub fn from_q(ticks: i64) -> f64 {
    ticks as f64 / Q as f64
}

/// Euclidean floor division for positive divisor.
#[inline]
pub fn floor_div(a: i64, b: i64) -> i64 {
    debug_assert!(b > 0);
    let q = a / b;
    let r = a % b;
    if r < 0 { q - 1 } else { q }
}

/// Non-negative modulo.
#[inline]
pub fn euclid_mod(a: i64, b: i64) -> i64 {
    debug_assert!(b > 0);
    ((a % b) + b) % b
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn q_roundtrip() {
        assert_eq!(to_q(1.0), 1024);
        assert_eq!(to_q(36.0), TILE_TICKS);
        assert_eq!(from_q(TILE_TICKS), TILE_SIZE);
        assert_eq!(to_q(0.5), 512);
    }

    #[test]
    fn euclid() {
        assert_eq!(euclid_mod(-1, 1024), 1023);
        assert_eq!(floor_div(-1, 1024), -1);
        assert_eq!(floor_div(1025, 1024), 1);
    }
}
