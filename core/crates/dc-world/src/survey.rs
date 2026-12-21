//! Seeded survey coordinates and macro planning anchors.

use crate::frame::Frame;
use crate::geology::Geology;
use crate::limits::{from_q, to_q, BASIN_PITCH, COUNTY_PITCH, REGION_PITCH, TILE_SIZE};
use crate::seed::{Atom, Seed};
use crate::terrain::{sample_at, TerrainSample};
use crate::watershed::{Basin, Drainage, Pass};

/// A horizontal point in survey metres, with x eastward and z southward.
/// Display coordinates are related by the survey's quarter-turn frame.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct SurveyPoint {
    pub x: f64,
    pub z: f64,
}

/// A regional grid cell, addressed at the canonical region pitch.
#[derive(Clone, Debug)]
pub struct Region {
    pub column: i64,
    pub row: i64,
    /// The cell's lower-x, lower-z corner in survey metres.
    pub origin: SurveyPoint,
    pub seed: Seed,
}

/// A county's terrain survey, anchored to a dry shelf next to its river.
#[derive(Clone, Debug)]
pub struct County {
    pub column: i64,
    pub row: i64,
    pub seed: Seed,
    /// The town seat in survey metres, aligned to fixed-point world ticks.
    pub seat: SurveyPoint,
    pub seat_elevation: f64,
    pub frame: Frame,
    pub basin: Basin,
    /// Shared pass to the county in the smaller-z row.
    pub north_pass: Pass,
    /// Shared pass to the county in the larger-z row.
    pub south_pass: Pass,
}

/// A seed and its immutable continuous terrain and drainage fields.
#[derive(Clone, Debug)]
pub struct Survey {
    root: Seed,
    pub(crate) geology: Geology,
    pub(crate) drainage: Drainage,
    pub(crate) soil_seed: u64,
}

impl Survey {
    /// Prepare deterministic fields for one world seed.
    pub fn new(seed: Seed) -> Self {
        Self {
            geology: Geology::new(seed.draw_u64("geology", &[])),
            drainage: Drainage::new(seed.draw_u64("watershed", &[])),
            soil_seed: seed.draw_u64("soil", &[]),
            root: seed,
        }
    }

    /// Retrieve a regional grid cell by its integer column and row.
    pub fn region(&self, column: i64, row: i64) -> Region {
        Region {
            column,
            row,
            origin: SurveyPoint {
                x: column as f64 * REGION_PITCH,
                z: row as f64 * REGION_PITCH,
            },
            seed: self
                .root
                .child("region", &[Atom::Int(column), Atom::Int(row)]),
        }
    }

    /// Retrieve a drainage basin by its longitudinal column and valley row.
    pub fn basin(&self, column: i64, row: i64) -> Basin {
        self.drainage.basin(column, row)
    }

    /// Survey a county at its column and valley row. The seat favours level
    /// ground with flood clearance across a two-tile-wide town center.
    pub fn county(&self, column: i64, row: i64) -> County {
        let counties_per_region = (REGION_PITCH / COUNTY_PITCH) as i64;
        let region = self.region(
            column.div_euclid(counties_per_region),
            row.div_euclid(counties_per_region),
        );
        let address = [Atom::Int(column), Atom::Int(row)];
        let seed = region.seed.child("basin", &address).child("county", &[]);
        let mut rng = seed.rng("townSeat", &[]);
        let base_x = column as f64 * COUNTY_PITCH + 96.0 + 60.0 * rng.next_f64();
        let turn = (seed.draw_u64("frameTurn", &[]) & 3) as u32;

        let seat_at = |x| {
            let x = from_q(to_q(x));
            let z = from_q(to_q(self.drainage.valley_axis(row, x) + 120.0));
            SurveyPoint { x, z }
        };
        let mut seat = seat_at(base_x);
        let mut sample = sample_at(seat.x, seat.z, self);
        let mut best_score = seat_score(seat, sample, self);
        for offset in [-24.0, 24.0, -48.0, 48.0] {
            let candidate = seat_at(base_x + offset);
            let candidate_sample = sample_at(candidate.x, candidate.z, self);
            let score = seat_score(candidate, candidate_sample, self) + offset.abs() * 0.00002;
            if score < best_score {
                seat = candidate;
                sample = candidate_sample;
                best_score = score;
            }
        }

        County {
            column,
            row,
            seed,
            seat,
            seat_elevation: sample.elevation,
            frame: Frame::new(seat.x, seat.z, turn),
            basin: self.basin(column, row),
            north_pass: self.pass(column, row - 1),
            south_pass: self.pass(column, row),
        }
    }

    /// The survey-to-display frame anchored at the seat of county (0, 0).
    pub fn home_frame(&self) -> Frame {
        self.county(0, 0).frame
    }

    /// Retrieve the shared pass between valley rows lower_row and lower_row + 1.
    pub fn pass(&self, column: i64, lower_row: i64) -> Pass {
        let (x, elevation) = self.drainage.pass_station(column, lower_row);
        let lower = self.drainage.valley_axis(lower_row, x);
        let upper = self.drainage.valley_axis(lower_row + 1, x);
        Pass {
            position: SurveyPoint {
                x,
                z: (lower + upper) * 0.5,
            },
            elevation,
        }
    }

    /// The watershed column containing a survey x coordinate.
    pub(crate) fn basin_column(x: f64) -> i64 {
        (x / BASIN_PITCH).floor() as i64
    }
}

fn seat_score(seat: SurveyPoint, center: TerrainSample, survey: &Survey) -> f64 {
    let clearance = |sample: TerrainSample| sample.elevation - sample.flood_elevation;
    if clearance(center) < 0.65 {
        return f64::INFINITY;
    }

    let mut steepest_grade = 0.0_f64;
    let distance = TILE_SIZE * 2.0_f64.sqrt();
    for (dx, dz) in [
        (-TILE_SIZE, -TILE_SIZE),
        (TILE_SIZE, -TILE_SIZE),
        (-TILE_SIZE, TILE_SIZE),
        (TILE_SIZE, TILE_SIZE),
    ] {
        let corner = sample_at(seat.x + dx, seat.z + dz, survey);
        if clearance(corner) < 0.4 {
            return f64::INFINITY;
        }
        steepest_grade = steepest_grade.max((corner.elevation - center.elevation).abs() / distance);
    }
    steepest_grade
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn county_seats_are_dry_and_frames_are_anchored_in_survey_space() {
        for seed in [0, 7, 42, 20261221, u32::MAX] {
            let survey = Survey::new(Seed::world(seed));
            let repeat = Survey::new(Seed::world(seed));
            assert_eq!(survey.home_frame(), survey.county(0, 0).frame);
            for column in -4..=4 {
                for row in -4..=4 {
                    let county = survey.county(column, row);
                    assert_eq!(county.seat, repeat.county(column, row).seat);
                    assert_eq!(county.basin.address(), (column, row));
                    assert_eq!(county.north_pass, survey.county(column, row - 1).south_pass);
                    assert_eq!(
                        county
                            .frame
                            .point_to_display(to_q(county.seat.x), to_q(county.seat.z)),
                        (0, 0)
                    );
                    assert_eq!(from_q(county.frame.u0_q), county.seat.x);
                    assert_eq!(from_q(county.frame.v0_q), county.seat.z);
                    let sample = sample_at(county.seat.x, county.seat.z, &survey);
                    assert_eq!(county.seat_elevation, sample.elevation);
                    assert!(seat_score(county.seat, sample, &survey) < 0.06);
                    assert!(county.seat.x < county.basin.lake().center.x);
                }
            }
        }
    }
}
