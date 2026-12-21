//! Survey <-> display coordinate frame with exact fixed-point arithmetic and
//! lossless quarter-turn transforms.
//!
//! The legacy convention (see `src/world/v3/frame.js`):
//! turn 0: (+du, +dv), turn 1: (+dv, -du), turn 2: (-du, -dv),
//! turn 3: (-dv, +du).

use crate::limits::{euclid_mod, floor_div, from_q, to_q};

/// A survey-to-display frame anchored at `(u0Q, v0Q)` ticks with a quarter turn.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Frame {
    pub u0_q: i64,
    pub v0_q: i64,
    pub turn: u32,
}

impl Frame {
    pub fn new(u0_m: f64, v0_m: f64, turn: u32) -> Self {
        Frame { u0_q: to_q(u0_m), v0_q: to_q(v0_m), turn: turn % 4 }
    }

    pub fn from_ticks(u0_q: i64, v0_q: i64, turn: u32) -> Self {
        Frame { u0_q, v0_q, turn: turn % 4 }
    }

    /// Survey ticks -> display ticks (origin + rotation).
    pub fn point_to_display(&self, u_q: i64, v_q: i64) -> (i64, i64) {
        let du = u_q - self.u0_q;
        let dv = v_q - self.v0_q;
        match self.turn {
            0 => (du, dv),
            1 => (dv, -du),
            2 => (-du, -dv),
            _ => (-dv, du),
        }
    }

    /// Display ticks -> survey ticks.
    pub fn point_to_survey(&self, x_q: i64, z_q: i64) -> (i64, i64) {
        let (du, dv) = match self.turn {
            0 => (x_q, z_q),
            1 => (-z_q, x_q),
            2 => (-x_q, -z_q),
            _ => (z_q, -x_q),
        };
        (self.u0_q + du, self.v0_q + dv)
    }

    /// Rotate a vector (no translation).
    pub fn vec_to_display(&self, du: i64, dv: i64) -> (i64, i64) {
        match self.turn {
            0 => (du, dv),
            1 => (dv, -du),
            2 => (-du, -dv),
            _ => (-dv, du),
        }
    }

    /// Display metres -> survey metres convenience.
    pub fn display_to_survey_m(&self, x: f64, z: f64) -> (f64, f64) {
        let (u, v) = self.point_to_survey(to_q(x), to_q(z));
        (from_q(u), from_q(v))
    }
}

/// Tile address `(i, j)` (integer tile indices) to world origin ticks.
#[inline]
pub fn tile_origin_ticks(i: i64, j: i64, tile_ticks: i64) -> (i64, i64) {
    (i * tile_ticks, j * tile_ticks)
}

/// Wrap a coordinate into its tile and local offset (Euclidean).
#[inline]
pub fn tile_of(coord_q: i64, tile_ticks: i64) -> (i64, i64) {
    let tile = floor_div(coord_q, tile_ticks);
    let local = euclid_mod(coord_q, tile_ticks);
    (tile, local)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quarter_turn_roundtrip() {
        for turn in 0..4 {
            let f = Frame::new(10.0, -20.0, turn);
            for (u, v) in [(0i64, 0i64), (12345, -6789), (crate::limits::Q * 36, crate::limits::Q * 12)] {
                let (x, z) = f.point_to_display(u, v);
                let (u2, v2) = f.point_to_survey(x, z);
                assert_eq!((u2, v2), (u, v), "turn {turn}");
            }
        }
    }

    #[test]
    fn tile_wrap() {
        assert_eq!(tile_of(-1, 36864), (-1, 36863));
        assert_eq!(tile_of(36864, 36864), (1, 0));
    }
}
