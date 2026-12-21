//! Deterministic semantic seed tree.
//!
//! The legacy generator uses a 15-level typed seed hierarchy with two 32-bit
//! words and canonical ASCII addresses. We keep the same *idea* (every subsystem
//! derives independent streams from `(world seed, role, stable ids)`) but use a
//! single 64-bit domain-separated hash and a human-readable canonical path.
//! This is fully deterministic across native and WASM.

use dc_math::{splitmix64, Rng};

/// A stable address atom for seed derivation.
#[derive(Clone, Debug)]
pub enum Atom {
    Str(String),
    Int(i64),
    Uint(u64),
}

impl Atom {
    pub fn str(s: impl Into<String>) -> Self {
        Atom::Str(s.into())
    }
}

/// A node in the semantic seed tree.
#[derive(Clone, Debug)]
pub struct Seed {
    /// World seed.
    pub world: u32,
    /// Current derived 64-bit hash.
    pub hash: u64,
    /// Canonical ASCII address (debugging / reproducibility).
    pub path: String,
}

const DOMAIN_CHILD: u64 = 0x9e37_79b9_7f4a_7c15;
const DOMAIN_DRAW: u64 = 0xbf58_476d_1ce4_e5b9;

fn fnv1a(s: &str) -> u64 {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for b in s.as_bytes() {
        h ^= *b as u64;
        h = h.wrapping_mul(0x100_0000_01b3);
    }
    h
}

fn encode_atom(a: &Atom, out: &mut String) {
    match a {
        Atom::Str(s) => {
            out.push_str("s");
            out.push_str(&s.len().to_string());
            out.push(':');
            out.push_str(s);
        }
        Atom::Int(v) => {
            out.push_str("i");
            out.push_str(&v.to_string());
            out.push(',');
        }
        Atom::Uint(v) => {
            out.push_str("u");
            out.push_str(&v.to_string());
            out.push(',');
        }
    }
}

impl Seed {
    /// Root world seed.
    pub fn world(seed: u32) -> Self {
        Self {
            world: seed,
            hash: splitmix64(seed as u64 ^ 0x5eed_1234),
            path: format!("worldgen-rs/{seed}"),
        }
    }

    /// Derive a persistent child node `role/ids...`.
    pub fn child(&self, role: &str, ids: &[Atom]) -> Seed {
        let mut token = format!("s{}:{}", role.len(), role);
        for id in ids {
            encode_atom(id, &mut token);
        }
        let h = splitmix64(self.hash ^ fnv1a(&token) ^ DOMAIN_CHILD);
        Seed {
            world: self.world,
            hash: h,
            path: format!("{}/{token}", self.path),
        }
    }

    /// One-shot deterministic 64-bit draw for `role/ids...`.
    pub fn draw_u64(&self, role: &str, ids: &[Atom]) -> u64 {
        let mut token = format!("s{}:{}", role.len(), role);
        for id in ids {
            encode_atom(id, &mut token);
        }
        splitmix64(self.hash ^ fnv1a(&token) ^ DOMAIN_DRAW)
    }

    /// Uniform `[0,1)` draw.
    pub fn unit(&self, role: &str, ids: &[Atom]) -> f32 {
        ((self.draw_u64(role, ids) >> 40) as u32) as f32 * (1.0 / (1u32 << 24) as f32)
    }

    /// Uniform integer in `[lo, hi]` (inclusive).
    pub fn range_i32(&self, role: &str, ids: &[Atom], lo: i32, hi: i32) -> i32 {
        debug_assert!(hi >= lo);
        lo + (self.draw_u64(role, ids) % (hi - lo + 1) as u64) as i32
    }

    /// Build an independent [`Rng`] stream for a subsystem.
    pub fn rng(&self, role: &str, ids: &[Atom]) -> Rng {
        Rng::new(self.draw_u64(role, ids))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn deterministic_and_distinct() {
        let a = Seed::world(7);
        let b = Seed::world(7);
        assert_eq!(a.child("road", &[Atom::Int(0), Atom::Int(1)]).hash,
                   b.child("road", &[Atom::Int(0), Atom::Int(1)]).hash);
        let x = a.child("road", &[Atom::Int(0), Atom::Int(1)]).hash;
        let y = a.child("road", &[Atom::Int(0), Atom::Int(2)]).hash;
        assert_ne!(x, y);
    }

    #[test]
    fn unit_in_range() {
        let s = Seed::world(1);
        for i in 0..1000 {
            let u = s.unit("x", &[Atom::Int(i)]);
            assert!((0.0..1.0).contains(&u));
        }
    }
}
