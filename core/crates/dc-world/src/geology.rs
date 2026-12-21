//! Regional geology knots and continuous bedrock relief.

use dc_math::{hash2, splitmix64};

use crate::limits::REGION_PITCH;
use crate::survey::Survey;

/// Rock classes in the order used by the geology sample's rock weights.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Rock {
    Sandstone,
    Shale,
    Granite,
    Alluvium,
}

const ROCKS: [Rock; 4] = [Rock::Sandstone, Rock::Shale, Rock::Granite, Rock::Alluvium];

/// Properties interpolated from the four surrounding regional knots.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct GeologySample {
    /// Relative bedrock hardness in [0, 1].
    pub hardness: f64,
    /// Relative rainfall in [0, 1].
    pub rainfall: f64,
    /// Regional ground moisture in [0, 1].
    pub moisture: f64,
    /// Regional relief amplitude before the ridge and erosion masks, in metres.
    pub relief_amplitude: f64,
    /// Fractional contribution of each rock class, summing to one.
    pub rock_weights: [f64; 4],
}

impl GeologySample {
    /// The rock with the largest local weight, breaking ties in enum order.
    pub fn dominant_rock(self) -> Rock {
        let mut dominant = 0;
        for i in 1..ROCKS.len() {
            if self.rock_weights[i] > self.rock_weights[dominant] {
                dominant = i;
            }
        }
        ROCKS[dominant]
    }
}

/// Sample geology and climate at a point in survey metres.
pub fn geology_at(x: f64, z: f64, survey: &Survey) -> GeologySample {
    survey.geology.sample(x, z)
}

pub(crate) fn smooth(t: f64) -> f64 {
    let t = t.clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

pub(crate) fn lerp(a: f64, b: f64, t: f64) -> f64 {
    a * (1.0 - t) + b * t
}

pub(crate) fn lattice_unit(seed: u64, x: i64, z: i64) -> f64 {
    // Fold the upper address bits into the seed before using dc-math's lattice hash.
    // Fast-path addresses representable directly by the hash.
    let low_x = x as i32;
    let low_z = z as i32;
    let high_x = x.wrapping_sub(i64::from(low_x)) as u64;
    let high_z = z.wrapping_sub(i64::from(low_z)) as u64;
    let seed = if high_x | high_z == 0 {
        seed
    } else {
        splitmix64(seed ^ high_x.rotate_left(11) ^ high_z.rotate_left(27))
    };
    f64::from(hash2(low_x, low_z, seed))
}

fn unit_noise(seed: u64, x: f64, z: f64) -> f64 {
    // Keep sub-metre detail at large offsets using f64 coordinates and weights.
    // dc-math supplies the deterministic corner values.
    let ix = x.floor() as i64;
    let iz = z.floor() as i64;
    let tx = smooth(x - ix as f64);
    let tz = smooth(z - iz as f64);
    lerp(
        lerp(
            lattice_unit(seed, ix, iz),
            lattice_unit(seed, ix + 1, iz),
            tx,
        ),
        lerp(
            lattice_unit(seed, ix, iz + 1),
            lattice_unit(seed, ix + 1, iz + 1),
            tx,
        ),
        tz,
    )
}

pub(crate) fn signed_noise(seed: u64, x: f64, z: f64) -> f64 {
    2.0 * unit_noise(seed, x, z) - 1.0
}

fn ridge(noise: f64) -> f64 {
    // A rounded ridge helps preserve smooth gradients at crests.
    const ROUNDING: f64 = 0.0121;
    let limit = (1.0 + ROUNDING).sqrt();
    (limit - (noise * noise + ROUNDING).sqrt()) / (limit - 0.11)
}

#[derive(Clone, Debug)]
pub(crate) struct Geology {
    seed: u64,
    strike_x: f64,
    strike_z: f64,
}

impl Geology {
    pub(crate) fn new(seed: u64) -> Self {
        let bearing = 2.0 * lattice_unit(seed, 0, 0) - 1.0;
        let length = (1.0 + bearing * bearing).sqrt();
        let (strike_x, strike_z) = if seed & 1 == 0 {
            (1.0 / length, bearing / length)
        } else {
            (bearing / length, 1.0 / length)
        };
        Self {
            seed,
            strike_x,
            strike_z,
        }
    }

    fn hardness_at(&self, gx: f64, gz: f64) -> f64 {
        unit_noise(self.seed ^ 0x69db, gx, gz)
    }

    fn amplitude_at(&self, gx: f64, gz: f64) -> f64 {
        22.0 + 19.0 * unit_noise(self.seed ^ 0xac10, gx, gz)
    }

    pub(crate) fn sample(&self, x: f64, z: f64) -> GeologySample {
        let gx = x / REGION_PITCH;
        let gz = z / REGION_PITCH;
        let ix = gx.floor() as i64;
        let iz = gz.floor() as i64;
        let tx = smooth(gx - ix as f64);
        let tz = smooth(gz - iz as f64);
        let mut rock_weights = [0.0; 4];
        for (kx, kz, weight) in [
            (ix, iz, (1.0 - tx) * (1.0 - tz)),
            (ix + 1, iz, tx * (1.0 - tz)),
            (ix, iz + 1, (1.0 - tx) * tz),
            (ix + 1, iz + 1, tx * tz),
        ] {
            let rock = (lattice_unit(self.seed ^ 0x0c71, kx, kz) * 4.0) as usize;
            rock_weights[rock] += weight;
        }
        GeologySample {
            hardness: self.hardness_at(gx, gz),
            rainfall: unit_noise(self.seed ^ 0xf172, gx, gz),
            moisture: unit_noise(self.seed ^ 0x1c66, gx, gz),
            relief_amplitude: self.amplitude_at(gx, gz),
            rock_weights,
        }
    }

    pub(crate) fn bedrock(&self, x: f64, z: f64) -> (f64, f64) {
        let hardness = self.hardness_at(x / REGION_PITCH, z / REGION_PITCH);
        let relief_amplitude = self.amplitude_at(x / REGION_PITCH, z / REGION_PITCH);
        let u = x * self.strike_x + z * self.strike_z;
        let v = -x * self.strike_z + z * self.strike_x;
        let noise = |salt, a, b| signed_noise(self.seed ^ salt, a, b);

        let warp = 260.0 * noise(0x351217, u / 2200.0, v / 1700.0);
        let fold = smooth(ridge(noise(0x61b733, u / 1800.0, (v + warp) / 610.0)));
        let spur = ridge(noise(
            0x2ac841,
            (u + 0.30 * v) / 970.0,
            (v - 0.32 * warp) / 310.0,
        ));
        let cross = (u + 95.0 * noise(0x5a61f1, u / 800.0, v / 900.0)) / 330.0;
        let branch = ridge(noise(0x18943d, cross, (v + 0.15 * u) / 820.0));
        let gully = ridge(noise(0x34c91a, cross * 1.5, (v - 0.10 * u) / 750.0));
        let foothill = ridge(noise(0x1e0a5d, u / 510.0, v / 230.0));
        let crest = noise(0x4c1037, u / 520.0, v / 900.0);
        let crag = noise(0x74c21b, u / 180.0, v / 125.0);

        let mass =
            fold * (2.0 * relief_amplitude + 26.0 * crest + 30.0 * branch - 22.0 * gully.powi(3));
        let relief = (0.78 + 0.38 * hardness)
            * (14.0 + mass + 34.0 * spur * (0.3 + 0.7 * fold) + 11.0 * foothill + 8.0 * crag);
        let floor = 8.35
            + 2.3 * noise(0x75a1, x / 520.0, z / 480.0)
            + 0.55 * noise(0x56f2, u / 210.0, v / 180.0);
        (floor, relief.max(0.0))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::seed::Seed;

    #[test]
    fn regional_knots_blend_continuously() {
        let survey = Survey::new(Seed::world(42));
        for x in [-REGION_PITCH, 0.0, REGION_PITCH] {
            let a = geology_at(x - 0.01, -715.0, &survey);
            let b = geology_at(x + 0.01, -715.0, &survey);
            assert!((a.hardness - b.hardness).abs() < 1e-8);
            assert!((a.relief_amplitude - b.relief_amplitude).abs() < 1e-8);
            assert!((a.rock_weights.iter().sum::<f64>() - 1.0).abs() < 1e-12);
            assert_eq!(a.dominant_rock(), b.dominant_rock());
        }
    }
}
