//! Deterministic frontage lots in survey metres.

use dc_math::Rng;

use crate::alignment::Alignment;
use crate::roads::SIDEWALK_W;
use crate::seed::{Atom, Seed};
use crate::survey::Survey;
use crate::terrain::sample_at;

const DEFAULT_ROAD_HALF_WIDTH: f64 = 4.0;
const ROAD_SAMPLE_SPACING: f64 = 2.0;
const END_CLEARANCE: f64 = 2.0;
const LOT_GAP: f64 = 1.1;
const FLOOD_CLEARANCE: f64 = 0.48;
const MAX_PAD_GRADE: f64 = 0.12;
const MAX_PAD_RELIEF: f64 = 1.30;
const PAD_LIFT: f64 = 0.075;
pub(crate) const FOUNDATION_DEPTH: f64 = MAX_PAD_RELIEF + PAD_LIFT + 0.05;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum BuildingStyle {
    PlasterResidential,
    BrickResidential,
    ConcreteCommercial,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct BuildingSpec {
    /// Centre of the level pad in survey XYZ metres.
    pub center: [f64; 3],
    /// Right-handed yaw about +Y, in radians. Local +X runs along the frontage
    /// and local +Z points toward the road. Positive yaw rotates +X toward −Z
    /// and +Z toward +X, counterclockwise when viewed from +Y with −Z up.
    /// A county frame adds `frame.turn * π/2` to this yaw.
    pub rotation_y: f64,
    pub width: f64,
    pub depth: f64,
    /// Height from the pad to the roof top, in metres.
    pub height: f64,
    pub floors: u32,
    pub style: BuildingStyle,
    /// Wall RGB in the 0–1 mesh color range.
    pub tone: [f32; 3],
}

/// Road centreline with the asphalt half-width supplied to its ribbon.
#[derive(Clone, Copy, Debug)]
pub struct FrontageRoad<'a> {
    pub alignment: &'a Alignment,
    pub half_width: f64,
}

/// Plan both sides of each road using a uniform 4 m asphalt half-width.
pub fn plan_town(seed: u64, survey: &Survey, roads: &[Alignment]) -> Vec<BuildingSpec> {
    let frontages: Vec<_> = roads
        .iter()
        .map(|alignment| FrontageRoad {
            alignment,
            half_width: DEFAULT_ROAD_HALF_WIDTH,
        })
        .collect();
    plan_town_with_widths(seed, survey, &frontages)
}

/// Plan frontages using the asphalt width of each road. Earlier roads have
/// priority where their lots compete for the same space. Invalid widths and
/// alignments that fail to sample are skipped.
pub fn plan_town_with_widths(
    seed: u64,
    survey: &Survey,
    roads: &[FrontageRoad<'_>],
) -> Vec<BuildingSpec> {
    let town_seed = Seed::world(seed as u32).child("zoning", &[Atom::Uint(seed)]);
    let corridors: Vec<_> = roads
        .iter()
        .enumerate()
        .filter_map(|(index, road)| {
            if !road.half_width.is_finite() || road.half_width <= 0.0 {
                return None;
            }
            let samples = road.alignment.sample(ROAD_SAMPLE_SPACING).ok()?;
            Some((index, road, samples))
        })
        .collect();
    let mut occupied = Vec::new();
    let mut specs = Vec::new();

    for (index, road, _) in &corridors {
        let alignment = road.alignment;
        for side in [-1, 1] {
            let mut rng = town_seed.rng("frontage", &[Atom::Uint(*index as u64), Atom::Int(side)]);
            let mut start = END_CLEARANCE;
            let end = alignment.length() - END_CLEARANCE;
            while start + 6.0 <= end {
                let width = 6.0 + 8.0 * rng.next_f64();
                if start + width > end {
                    break;
                }
                let station = start + width * 0.5;
                start += width + LOT_GAP;

                let depth = 8.0 + 10.0 * rng.next_f64();
                let setback = 1.25 + 1.5 * rng.next_f64();
                let (style, floors, height, tone) = building_form(&mut rng, road.half_width);
                let Some(pose) = alignment.pose_at(station) else {
                    break;
                };
                let [nx, nz] = pose.normal;
                let side = side as f64;
                let offset = side * (road.half_width + SIDEWALK_W + setback + depth * 0.5);
                let footprint = Footprint {
                    center: [
                        pose.position[0] + nx * offset,
                        pose.position[2] + nz * offset,
                    ],
                    axes: [pose.tangent, pose.normal],
                    half: [width * 0.5, depth * 0.5],
                };
                let intrudes_on_road = corridors.iter().any(|(_, road, samples)| {
                    // Along the alignment, every point is within half a sample
                    // interval of a sampled centre. Reserve that margin as well.
                    let buffer = road.half_width + SIDEWALK_W + ROAD_SAMPLE_SPACING * 0.5;
                    samples.iter().any(|sample| {
                        footprint.contains([sample.position[0], sample.position[2]], buffer)
                    })
                });
                if intrudes_on_road || occupied.iter().any(|other| footprint.conflicts(other)) {
                    continue;
                }
                if let Some(pad_y) = footprint.pad_elevation(survey) {
                    occupied.push(footprint);
                    specs.push(BuildingSpec {
                        center: [footprint.center[0], pad_y, footprint.center[1]],
                        rotation_y: (-side * nx).atan2(-side * nz),
                        width,
                        depth,
                        height,
                        floors,
                        style,
                        tone,
                    });
                }
            }
        }
    }
    specs
}

fn building_form(rng: &mut Rng, road_half_width: f64) -> (BuildingStyle, u32, f64, [f32; 3]) {
    let commercial_share = if road_half_width >= 4.0 { 0.45 } else { 0.15 };
    let (style, min_floors, max_floors, pitch, wall) = if rng.next_f64() < commercial_share {
        (
            BuildingStyle::ConcreteCommercial,
            3,
            6,
            3.4,
            [0.64, 0.64, 0.60],
        )
    } else if rng.next_f64() < 0.38 {
        (
            BuildingStyle::BrickResidential,
            2,
            4,
            3.0,
            [0.61, 0.40, 0.31],
        )
    } else {
        (
            BuildingStyle::PlasterResidential,
            2,
            5,
            3.05,
            [0.76, 0.71, 0.62],
        )
    };
    let floors = rng.range_i32(min_floors, max_floors) as u32;
    let tone = wall.map(|channel| channel * rng.range_f32(0.94, 1.06));
    (style, floors, f64::from(floors) * pitch, tone)
}

#[derive(Clone, Copy)]
struct Footprint {
    center: [f64; 2],
    axes: [[f64; 2]; 2],
    half: [f64; 2],
}

impl Footprint {
    fn contains(self, point: [f64; 2], buffer: f64) -> bool {
        let offset = [point[0] - self.center[0], point[1] - self.center[1]];
        dot(offset, self.axes[0]).abs() <= self.half[0] + buffer
            && dot(offset, self.axes[1]).abs() <= self.half[1] + buffer
    }

    fn conflicts(self, other: &Self) -> bool {
        let delta = [
            other.center[0] - self.center[0],
            other.center[1] - self.center[1],
        ];
        // Separate the two oriented rectangles along either lot's axes,
        // leaving an alley even where the streets meet at an angle.
        self.axes.into_iter().chain(other.axes).all(|axis| {
            let reach = |lot: &Self| {
                lot.half[0] * dot(lot.axes[0], axis).abs()
                    + lot.half[1] * dot(lot.axes[1], axis).abs()
            };
            dot(delta, axis).abs() < reach(&self) + reach(other) + LOT_GAP - 1e-9
        })
    }

    fn pad_elevation(self, survey: &Survey) -> Option<f64> {
        let mut heights = [[0.0_f64; 3]; 3];
        let mut min = f64::INFINITY;
        let mut max = f64::NEG_INFINITY;
        for ix in 0..3 {
            for iz in 0..3 {
                let dx = (ix as f64 - 1.0) * self.half[0];
                let dz = (iz as f64 - 1.0) * self.half[1];
                let sample = sample_at(
                    self.center[0] + dx * self.axes[0][0] + dz * self.axes[1][0],
                    self.center[1] + dx * self.axes[0][1] + dz * self.axes[1][1],
                    survey,
                );
                let h = sample.elevation;
                if sample.water_surface.is_some() || h < sample.flood_elevation + FLOOD_CLEARANCE {
                    return None;
                }
                if (ix > 0 && (h - heights[ix - 1][iz]).abs() > self.half[0] * MAX_PAD_GRADE)
                    || (iz > 0 && (h - heights[ix][iz - 1]).abs() > self.half[1] * MAX_PAD_GRADE)
                {
                    return None;
                }
                heights[ix][iz] = h;
                min = min.min(h);
                max = max.max(h);
            }
        }
        (max - min <= MAX_PAD_RELIEF).then_some(max + PAD_LIFT)
    }
}

fn dot(a: [f64; 2], b: [f64; 2]) -> f64 {
    a[0] * b[0] + a[1] * b[1]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn frontages_are_deterministic_and_in_scale() {
        let survey = Survey::new(Seed::world(42));
        let seat = survey.county(0, 0).seat;
        let roads =
            [
                Alignment::from_plan(&[[seat.x - 72.0, seat.z], [seat.x + 72.0, seat.z]], 18.0)
                    .unwrap(),
            ];
        let specs = plan_town(42, &survey, &roads);
        assert_eq!(specs, plan_town(42, &survey, &roads));
        assert_ne!(specs, plan_town((1 << 32) | 42, &survey, &roads));
        assert!(specs.iter().any(|spec| spec.center[2] > seat.z));
        assert!(specs.iter().any(|spec| spec.center[2] < seat.z));
        for spec in specs {
            assert!((6.0..=14.0).contains(&spec.width));
            assert!((8.0..=18.0).contains(&spec.depth));
            assert!((2..=6).contains(&spec.floors));
            assert!((3.0..=3.4 + 1e-12).contains(&(spec.height / f64::from(spec.floors))));
            let offset = spec.center[2] - seat.z;
            let setback = offset.abs() - spec.depth * 0.5 - DEFAULT_ROAD_HALF_WIDTH - SIDEWALK_W;
            assert!((1.25..=2.75).contains(&setback));
            assert!((spec.rotation_y.cos() + offset.signum()).abs() < 1e-12);
        }
    }

    #[test]
    fn water_and_flood_prone_lots_are_rejected() {
        let survey = Survey::new(Seed::world(42));
        let lake = survey.basin(0, 0).lake();
        let x = lake.center.x;
        let z = lake.center.z;
        let mut footprint = Footprint {
            center: [x, z],
            axes: [[1.0, 0.0], [0.0, 1.0]],
            half: [3.0, 4.0],
        };
        assert!(sample_at(x, z, &survey).water_surface.is_some());
        assert_eq!(footprint.pad_elevation(&survey), None);
        footprint.center[1] = z + lake.half_width + 8.0;
        let bank = sample_at(x, footprint.center[1], &survey);
        assert!(bank.water_surface.is_none());
        assert!(bank.elevation < bank.flood_elevation + FLOOD_CLEARANCE);
        assert_eq!(footprint.pad_elevation(&survey), None);

        let reach = lake.half_width + 88.0;
        let road = Alignment::from_plan(&[[x, z - reach], [x, z + reach]], 18.0).unwrap();
        let specs = plan_town(42, &survey, &[road]);
        assert!(specs.iter().any(|spec| spec.center[2] > z));
        assert!(specs.iter().any(|spec| spec.center[2] < z));
        for spec in specs {
            let (sin, cos) = spec.rotation_y.sin_cos();
            let mut max = f64::NEG_INFINITY;
            for ix in -3..=3 {
                for iz in -3..=3 {
                    let u = f64::from(ix) * spec.width / 6.0;
                    let v = f64::from(iz) * spec.depth / 6.0;
                    let sample = sample_at(
                        spec.center[0] + u * cos + v * sin,
                        spec.center[2] - u * sin + v * cos,
                        &survey,
                    );
                    assert!(sample.water_surface.is_none());
                    assert!(sample.elevation >= sample.flood_elevation + FLOOD_CLEARANCE);
                    assert!(spec.center[1] - FOUNDATION_DEPTH < sample.elevation);
                    max = max.max(sample.elevation);
                }
            }
            assert!((spec.center[1] - max - PAD_LIFT).abs() < 0.01);
        }
    }

    #[test]
    fn crossing_uses_each_roads_actual_width_and_keeps_lots_separate() {
        let survey = Survey::new(Seed::world(42));
        let seat = survey.county(0, 0).seat;
        let [x, z] = [seat.x, seat.z];
        let along_x = Alignment::from_plan(&[[x - 84.0, z], [x + 84.0, z]], 18.0).unwrap();
        let along_z = Alignment::from_plan(&[[x, z - 70.0], [x, z + 70.0]], 18.0).unwrap();
        let roads = [
            FrontageRoad {
                alignment: &along_x,
                half_width: 5.8,
            },
            FrontageRoad {
                alignment: &along_z,
                half_width: 2.8,
            },
        ];
        let specs = plan_town_with_widths(42, &survey, &roads);
        let mut footprints = Vec::new();
        let mut saw_each = [false; 2];
        for spec in specs {
            let (sin, cos) = spec.rotation_y.sin_cos();
            let on_x = sin.abs() < 1e-12;
            let (own, cross) = if on_x { (0, 1) } else { (1, 0) };
            let offsets = [spec.center[2] - z, spec.center[0] - x];
            let setback =
                offsets[own].abs() - spec.depth * 0.5 - roads[own].half_width - SIDEWALK_W;
            assert!((1.25..=2.75).contains(&setback));
            assert!(
                offsets[cross].abs() - spec.width * 0.5 >= roads[cross].half_width + SIDEWALK_W
            );
            let footprint = Footprint {
                center: [spec.center[0], spec.center[2]],
                axes: [[cos, -sin], [sin, cos]],
                half: [spec.width * 0.5, spec.depth * 0.5],
            };
            assert!(footprints.iter().all(|other| !footprint.conflicts(other)));
            footprints.push(footprint);
            saw_each[own] = true;
        }
        assert_eq!(saw_each, [true, true]);
    }
}
