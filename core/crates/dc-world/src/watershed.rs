//! Endorheic drainage with shared basin divides and continuous channel profiles.

use crate::geology::{lattice_unit, lerp, smooth};
use crate::limits::BASIN_PITCH;
use crate::survey::SurveyPoint;

/// The receiving lake or narrow pool of a drainage basin, in survey metres.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct LakeBasin {
    pub center: SurveyPoint,
    pub surface_elevation: f64,
    /// Distance along the survey x axis from the center to the flat-stage limit.
    pub half_length: f64,
    /// Channel half-width at the center, measured along the survey z axis.
    pub half_width: f64,
}

/// A drainage divide between adjacent rows that can serve as a road saddle.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Pass {
    pub position: SurveyPoint,
    pub elevation: f64,
}

/// Cross section of the channel at a station, in survey metres.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct ChannelSample {
    pub center: SurveyPoint,
    pub surface_elevation: f64,
    /// Distance from the center to each bank along the survey z axis.
    pub half_width: f64,
    /// Depth at the center, below the water surface.
    pub depth: f64,
}

impl ChannelSample {
    /// Terrain elevation at the channel center.
    pub fn bed_elevation(self) -> f64 {
        self.surface_elevation - self.depth
    }
}

/// A longitudinal reach draining into one lake from two shared divides.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Basin {
    drainage: Drainage,
    column: i64,
    row: i64,
    lake_x: f64,
    lake_stage: f64,
    lake_radius: f64,
    lake_widening: f64,
    bend: f64,
}

impl Basin {
    /// Global basin address as (column, row).
    pub fn address(&self) -> (i64, i64) {
        (self.column, self.row)
    }

    /// Survey x coordinates of the western and eastern divides.
    pub fn x_bounds(&self) -> (f64, f64) {
        (
            self.column as f64 * BASIN_PITCH,
            (self.column + 1) as f64 * BASIN_PITCH,
        )
    }

    /// The receiving lake or narrow pool of this basin.
    pub fn lake(&self) -> LakeBasin {
        let center = self.channel_at(self.lake_x);
        LakeBasin {
            center: center.center,
            surface_elevation: self.lake_stage,
            half_length: self.lake_radius,
            half_width: center.half_width,
        }
    }

    /// Sample the channel at a survey x station, clamped to this basin's divides.
    pub fn channel_at(&self, x: f64) -> ChannelSample {
        let (west, east) = self.x_bounds();
        let x = x.clamp(west, east);
        self.profile_at(x, self.drainage.valley_axis(self.row, x))
    }

    /// Sample both arms from their respective divides to the shared lake center.
    ///
    /// Returns the western arm first. The station spacing along x is at most
    /// 24 metres. Water stage decreases toward the lake and stays flat inside it.
    pub fn river_arms(&self) -> [Vec<ChannelSample>; 2] {
        let (west, east) = self.x_bounds();
        [west, east].map(|start| {
            let segments = ((self.lake_x - start).abs() / 24.0).ceil() as u32;
            (0..=segments)
                .map(|i| {
                    self.channel_at(lerp(start, self.lake_x, f64::from(i) / f64::from(segments)))
                })
                .collect()
        })
    }

    pub(crate) fn profile_at(&self, x: f64, valley_z: f64) -> ChannelSample {
        let (west, east) = self.x_bounds();
        let distance = (x - self.lake_x).abs();
        let (span, divide) = if x <= self.lake_x {
            (self.lake_x - west, self.column)
        } else {
            (east - self.lake_x, self.column + 1)
        };
        let divide_stage = 2.1 + 0.4 * self.drainage.draw(0x3063, divide, self.row);
        let surface_elevation = lerp(
            self.lake_stage,
            divide_stage,
            smooth((distance - self.lake_radius) / (span - self.lake_radius)),
        );

        let pool = smooth(1.0 - distance / self.lake_radius);
        let wander = (2.0 * self.drainage.line(0x4713, self.row, x, 142.0) - 1.0) * 6.0;
        let bend = self.bend
            * smooth((x - west - 300.0) / (self.lake_x - west - 300.0))
            * smooth((east - x) / (east - self.lake_x));
        let half_width =
            5.0 + 4.0 * self.drainage.line(0x7641, self.row, x, 36.0) + self.lake_widening * pool;
        let depth = 0.7 + 1.2 * self.drainage.line(0x375a, self.row, x, 288.0) + 0.45 * pool;
        ChannelSample {
            center: SurveyPoint {
                x,
                z: valley_z + wander - bend,
            },
            surface_elevation,
            half_width,
            depth,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Drainage(u64);

pub(crate) struct ValleyBand {
    pub(crate) lower_row: i64,
    pub(crate) lower_axis: f64,
    pub(crate) upper_axis: f64,
}

impl Drainage {
    pub(crate) fn new(seed: u64) -> Self {
        Self(seed)
    }

    fn draw(self, salt: u64, column: i64, row: i64) -> f64 {
        lattice_unit(self.0 ^ salt, column, row)
    }

    fn line(self, salt: u64, row: i64, x: f64, pitch: f64) -> f64 {
        let station = x / pitch;
        let knot = station.floor() as i64;
        lerp(
            self.draw(salt, knot, row),
            self.draw(salt, knot + 1, row),
            smooth(station - knot as f64),
        )
    }

    pub(crate) fn valley_axis(self, row: i64, x: f64) -> f64 {
        let fault = 210.0 * (2.0 * self.line(0x7f21, row, x, 2.0 * BASIN_PITCH) - 1.0);
        let fan = 40.0 * (2.0 * self.line(0x2ac4, row, x, BASIN_PITCH) - 1.0);
        row as f64 * BASIN_PITCH + fault + fan
    }

    pub(crate) fn band_at(self, x: f64, z: f64) -> ValleyBand {
        // The axis shift is less than half the pitch. The rounded nominal row and
        // its neighbour on the query side therefore bracket the query.
        let row = (z / BASIN_PITCH).round() as i64;
        let axis = self.valley_axis(row, x);
        if z >= axis {
            ValleyBand {
                lower_row: row,
                lower_axis: axis,
                upper_axis: self.valley_axis(row + 1, x),
            }
        } else {
            ValleyBand {
                lower_row: row - 1,
                lower_axis: self.valley_axis(row - 1, x),
                upper_axis: axis,
            }
        }
    }

    pub(crate) fn basin(self, column: i64, row: i64) -> Basin {
        let draw = |salt| self.draw(salt, column, row);
        let pool = draw(0x56e7);
        let lake_widening = if column == 0 && row == 0 {
            24.0 + 11.0 * pool
        } else if pool >= 0.48 {
            8.0 + 26.0 * (pool - 0.48) / 0.52
        } else {
            0.0
        };
        Basin {
            drainage: self,
            column,
            row,
            lake_x: column as f64 * BASIN_PITCH + 510.0 + 190.0 * draw(0x26d9),
            lake_stage: 0.8 + 0.5 * draw(0xcf32),
            lake_radius: 55.0 + 36.0 * draw(0x885a),
            lake_widening,
            bend: 26.0 + 79.0 * draw(0x8196),
        }
    }

    pub(crate) fn pass_station(self, column: i64, lower_row: i64) -> (f64, f64) {
        let x = column as f64 * BASIN_PITCH + 204.0 + 140.0 * self.draw(0x17c6, column, lower_row);
        let elevation = 14.0 + 6.0 * self.draw(0x540a, column, lower_row);
        (x, elevation)
    }
}

#[cfg(test)]
mod tests {
    use crate::seed::Seed;
    use crate::survey::Survey;
    use crate::terrain::height_at;

    #[test]
    fn river_arms_join_adjacent_basins_and_descend_to_the_lake() {
        for seed in [0, 42, u32::MAX] {
            let survey = Survey::new(Seed::world(seed));
            let repeat = Survey::new(Seed::world(seed));
            for column in -2..=2 {
                for row in -2..=2 {
                    let basin = survey.basin(column, row);
                    let lake = basin.lake();
                    let arms = basin.river_arms();
                    assert_eq!(arms, repeat.basin(column, row).river_arms());
                    assert_eq!(arms[0].last(), arms[1].last());
                    assert_eq!(arms[0].last().unwrap().center, lake.center);

                    let east = survey.basin(column + 1, row);
                    assert_eq!(arms[1][0], east.channel_at(east.x_bounds().0));

                    for arm in &arms {
                        for pair in arm.windows(2) {
                            let a = pair[0];
                            let b = pair[1];
                            assert!(a.surface_elevation >= b.surface_elevation);
                            if (a.center.x - lake.center.x).abs() > lake.half_length {
                                assert!(a.surface_elevation > b.surface_elevation);
                            }
                            assert!((a.center.x - b.center.x).abs() <= 24.0 + 1e-10);
                        }
                        for sample in arm {
                            assert!((5.0..=44.0).contains(&sample.half_width));
                            assert!((0.7..=2.35).contains(&sample.depth));
                            assert_eq!(
                                height_at(sample.center.x, sample.center.z, &survey),
                                sample.bed_elevation()
                            );
                        }
                    }
                }
            }
        }
        assert_ne!(
            Survey::new(Seed::world(41)).basin(0, 0).river_arms(),
            Survey::new(Seed::world(42)).basin(0, 0).river_arms()
        );
    }
}
