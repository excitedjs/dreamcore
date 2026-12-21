use dc_math::Rng;
use dc_world::roads::SIDEWALK_W;
use dc_world::survey::Survey;
use dc_world::terrain::{height_at, sample_at};

use crate::{Species, TreeSpec};

const SPACING: f64 = 7.5;
const END_CLEARANCE: f64 = 4.0;
const MIN_TREE_DISTANCE: f64 = 4.0;
const MAX_GRADE: f64 = 0.18;
const STREET_SPECIES: [Species; 8] = [
    Species::Plane,
    Species::Plane,
    Species::Plane,
    Species::Pagoda,
    Species::Pagoda,
    Species::Camphor,
    Species::Poplar,
    Species::Willow,
];

/// An asphalt centerline and half-width in survey metres. Points are [x, z].
#[derive(Clone, Copy, Debug)]
pub struct RoadCenterline<'a> {
    pub points: &'a [[f64; 2]],
    pub half_width: f64,
}

/// Plan staggered rows beyond both sidewalks with seeded station jitter.
/// Earlier roads claim space first. Sampled road geometry keeps trees clear of
/// crossings, and terrain queries compute the ground height in survey metres.
pub fn plan_street_trees(
    seed: u64,
    survey: &Survey,
    roads: &[RoadCenterline<'_>],
) -> Vec<TreeSpec> {
    let roads: Vec<_> = roads.iter().filter_map(Road::new).collect();
    let mut trees: Vec<TreeSpec> = Vec::new();
    let mut rng = Rng::new(seed);
    for road in &roads {
        let mut road_rng = Rng::new(rng.next_u64());
        let avenue_species = pick_species(&mut road_rng);
        let phase = SPACING * road_rng.next_f64();
        for (side, shift) in [(-1.0, 0.0), (1.0, SPACING * 0.5)] {
            let mut row_rng = Rng::new(road_rng.next_u64());
            let mut station = END_CLEARANCE + (phase + shift).rem_euclid(SPACING);
            while station < road.length() - END_CLEARANCE {
                let mut plant_rng = Rng::new(row_rng.next_u64());
                let jitter = 1.4 * plant_rng.next_f64() - 0.7;
                let at = (station + jitter).clamp(END_CLEARANCE, road.length() - END_CLEARANCE);
                let offset = road.walk_edge + 0.8 + 0.7 * plant_rng.next_f64();
                let [x, z] = road.offset_point(at, side * offset);
                station += SPACING;

                if roads.iter().any(|r| r.blocks([x, z]))
                    || trees
                        .iter()
                        .any(|t| distance_squared([x, z], [t.x, t.z]) < MIN_TREE_DISTANCE.powi(2))
                {
                    continue;
                }
                let Some(y) = planting_elevation(x, z, survey) else {
                    continue;
                };
                let species = if plant_rng.next_f64() < 0.18 {
                    pick_species(&mut plant_rng)
                } else {
                    avenue_species
                };
                let [low, high] = species.height_range();
                let height = low + (high - low) * plant_rng.next_f64();
                trees.push(TreeSpec {
                    x,
                    y,
                    z,
                    seed: plant_rng.next_u64(),
                    species,
                    height,
                });
            }
        }
    }
    trees
}

fn pick_species(rng: &mut Rng) -> Species {
    STREET_SPECIES[(rng.next_u64() & 7) as usize]
}

fn planting_elevation(x: f64, z: f64, survey: &Survey) -> Option<f64> {
    let center = sample_at(x, z, survey);
    if center.water_surface.is_some() {
        return None;
    }
    // The center elevation is the same value returned by height_at. Check
    // rise from there to each one-metre probe to catch sharp banks and slopes.
    let y = center.elevation;
    let rise = |x, z| (height_at(x, z, survey) - y).abs();
    let dx = rise(x - 1.0, z).max(rise(x + 1.0, z));
    let dz = rise(x, z - 1.0).max(rise(x, z + 1.0));
    (dx * dx + dz * dz <= MAX_GRADE * MAX_GRADE).then_some(y)
}

struct Segment {
    origin: [f64; 2],
    tangent: [f64; 2],
    length: f64,
    end_station: f64,
}

impl Segment {
    fn point_at(&self, along: f64, offset: f64) -> [f64; 2] {
        let [x, z] = self.origin;
        let [tx, tz] = self.tangent;
        [x + along * tx - offset * tz, z + along * tz + offset * tx]
    }

    fn distance_squared(&self, [x, z]: [f64; 2]) -> f64 {
        let [tx, tz] = self.tangent;
        let along = (x - self.origin[0]) * tx + (z - self.origin[1]) * tz;
        distance_squared([x, z], self.point_at(along.clamp(0.0, self.length), 0.0))
    }
}

struct Road {
    segments: Vec<Segment>,
    walk_edge: f64,
}

impl Road {
    fn new(road: &RoadCenterline<'_>) -> Option<Self> {
        if !road.half_width.is_finite()
            || road.half_width <= 0.0
            || road.points.iter().flatten().any(|v| !v.is_finite())
        {
            return None;
        }
        let mut segments = Vec::new();
        let mut end_station = 0.0;
        for pair in road.points.windows(2) {
            let dx = pair[1][0] - pair[0][0];
            let dz = pair[1][1] - pair[0][1];
            let length = dx.hypot(dz);
            if end_station + length == end_station {
                continue;
            }
            end_station += length;
            if !end_station.is_finite() {
                return None;
            }
            segments.push(Segment {
                origin: pair[0],
                tangent: [dx / length, dz / length],
                length,
                end_station,
            });
        }
        (!segments.is_empty()).then_some(Self {
            segments,
            walk_edge: road.half_width + SIDEWALK_W,
        })
    }

    fn length(&self) -> f64 {
        self.segments[self.segments.len() - 1].end_station
    }

    fn offset_point(&self, station: f64, offset: f64) -> [f64; 2] {
        let index = self.segments.partition_point(|s| s.end_station <= station);
        let segment = &self.segments[index];
        segment.point_at(station - (segment.end_station - segment.length), offset)
    }

    fn blocks(&self, point: [f64; 2]) -> bool {
        let clearance = self.walk_edge + 0.55;
        self.segments
            .iter()
            .any(|s| s.distance_squared(point) < clearance * clearance)
    }
}

fn distance_squared([ax, az]: [f64; 2], [bx, bz]: [f64; 2]) -> f64 {
    (ax - bx).powi(2) + (az - bz).powi(2)
}

#[cfg(test)]
mod tests {
    use dc_world::seed::Seed;

    use super::*;

    #[test]
    fn planting_rejects_dry_but_steep_ground() {
        let survey = Survey::new(Seed::world(42));
        let seat = survey.county(0, 0).seat;
        let z = (100..800)
            .map(|n| seat.z + f64::from(n))
            .find(|&z| {
                let s = sample_at(seat.x, z, &survey);
                s.water_surface.is_none()
                    && (s.elevation - height_at(seat.x, z + 1.0, &survey)).abs() > 0.25
            })
            .expect("steep dry valley shoulder");
        assert_eq!(planting_elevation(seat.x, z, &survey), None);
        assert_eq!(
            planting_elevation(seat.x, seat.z, &survey),
            Some(height_at(seat.x, seat.z, &survey))
        );
    }
}
