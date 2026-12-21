//! Continuous terrain in survey metres, upstream of settlement and road placement.

use crate::geology::{lerp, signed_noise, smooth};
use crate::survey::Survey;

/// Elevation and local water data at a survey point.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct TerrainSample {
    /// Ground or channel bed elevation in metres.
    pub elevation: f64,
    /// Water surface elevation in metres when the point is in the channel or lake.
    pub water_surface: Option<f64>,
    /// Nominal flood stage for the local valley, in metres.
    pub flood_elevation: f64,
}

/// Ground elevation in metres at finite survey coordinates (within about
/// 2^43 metres of the origin, where f64 retains sub-centimetre precision).
pub fn height_at(x: f64, z: f64, survey: &Survey) -> f64 {
    sample_at(x, z, survey).elevation
}

/// Ground elevation and hydrology at a point in survey metres.
///
/// Uses the immutable geology and drainage fields. County placement, roads
/// and grading can all sample this same surface independently.
pub fn sample_at(x: f64, z: f64, survey: &Survey) -> TerrainSample {
    let drainage = survey.drainage;
    let band = drainage.band_at(x, z);
    let divide_z = (band.lower_axis + band.upper_axis) * 0.5;
    let half_gap = (band.upper_axis - band.lower_axis) * 0.5;
    let in_lower_valley = z <= divide_z;
    let (row, axis) = if in_lower_valley {
        (band.lower_row, band.lower_axis)
    } else {
        (band.lower_row + 1, band.upper_axis)
    };
    let column = Survey::basin_column(x);
    let channel = drainage.basin(column, row).profile_at(x, axis);
    let channel_distance = (z - channel.center.z).abs();
    let bank_distance = channel_distance - channel.half_width;
    let stage = channel.surface_elevation;
    let flood_elevation = stage + 0.65;
    if bank_distance <= 0.0 {
        return TerrainSample {
            elevation: stage
                - channel.depth * (1.0 - smooth(channel_distance / channel.half_width)),
            water_surface: Some(stage),
            flood_elevation,
        };
    }

    let noise = |salt, pitch| signed_noise(survey.soil_seed ^ salt, x / pitch, z / pitch);
    let soil = 0.14 * noise(0x51e8, 120.0) + 0.07 * noise(0x76d3, 72.0);
    let distance = (z - axis).abs();
    let floor = stage + 1.8 + 0.006 * ((distance * distance + 16.0).sqrt() - 4.0) + soil;
    let valley = lerp(stage, floor, smooth(bank_distance / 24.0));

    // The bench on the south side is wider. On the north side keep room for
    // meandering channels and the bank transition before adding any uplift.
    let shelf_noise = signed_noise(survey.soil_seed ^ 0x82fa, x / 570.0, axis / 470.0);
    let shelf = if in_lower_valley {
        238.0 + 25.0 * shelf_noise
    } else {
        (154.0 + 25.0 * shelf_noise).max(axis - channel.center.z + channel.half_width + 32.0)
    };
    let shelf = shelf.min(half_gap - 64.0);
    let uplift_weight = smooth((distance - shelf) / (half_gap - shelf - 12.0));
    if uplift_weight == 0.0 {
        return TerrainSample {
            elevation: valley,
            water_surface: None,
            flood_elevation,
        };
    }

    // Both valley shoulders converge to the same bedrock before the divide.
    let across = (z - divide_z) / half_gap;
    let crest = 1.0 - across * across;
    let (bedrock_floor, relief) = survey.geology.bedrock(x, z);
    let range = bedrock_floor + relief * crest * crest + soil;

    // A shared low saddle has a shallow longitudinal minimum and falls toward
    // both valleys. Its influence ends before the next basin.
    let (pass_x, pass_y) = drainage.pass_station(column, band.lower_row);
    let along = x - pass_x;
    let pass_weight = 1.0 - smooth((along.abs() - 22.0) / 130.0);
    let saddle = pass_y + 4.0 * (along / 85.0).powi(2) - 10.0 * across * across;
    let rock = lerp(range, saddle, pass_weight);
    TerrainSample {
        elevation: lerp(valley, rock, uplift_weight),
        water_surface: None,
        flood_elevation,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::limits::{BASIN_PITCH, REGION_PITCH};
    use crate::seed::Seed;

    #[test]
    fn heights_are_deterministic_finite_and_bounded() {
        let survey = Survey::new(Seed::world(42));
        let repeat = Survey::new(Seed::world(42));
        let other = Survey::new(Seed::world(43));
        let mut steepest_range = 0.0_f64;
        for ix in -64..=64 {
            for iz in -48..=48 {
                let x = f64::from(ix) * 79.0 + 0.25;
                let z = f64::from(iz) * 97.0 - 0.125;
                let h = height_at(x, z, &survey);
                assert_eq!(h, height_at(x, z, &repeat));
                assert!(
                    h.is_finite() && (-2.0..=260.0).contains(&h),
                    "{x}, {z}: {h}"
                );
                steepest_range = steepest_range.max(h);
            }
        }
        assert!(steepest_range > 70.0);
        assert_ne!(
            height_at(0.25, -750.125, &survey),
            height_at(0.25, -750.125, &other)
        );

        for (x, z) in [
            (2.0_f64.powi(40), -259.0),
            (-2.0_f64.powi(41), -2.0_f64.powi(40)),
        ] {
            let h = height_at(x, z, &survey);
            assert!(h.is_finite() && (-2.0..=260.0).contains(&h));
            assert!((h - height_at(x + 0.125, z, &survey)).abs() < 1.0);
        }
    }

    #[test]
    fn terrain_has_no_steps_at_basin_region_or_valley_divides() {
        let survey = Survey::new(Seed::world(72));
        for x in [-REGION_PITCH, -BASIN_PITCH, 0.0, BASIN_PITCH, REGION_PITCH] {
            for i in -30..=30 {
                let z = f64::from(i) * 193.0;
                let a = height_at(x - 0.001, z, &survey);
                let b = height_at(x + 0.001, z, &survey);
                assert!((a - b).abs() < 0.01, "{x}, {z}: {a}, {b}");
            }
        }
        for row in -2..=2 {
            for i in -18..=18 {
                let x = f64::from(i) * 133.0;
                let divide = (survey.drainage.valley_axis(row, x)
                    + survey.drainage.valley_axis(row + 1, x))
                    * 0.5;
                for z in [survey.drainage.valley_axis(row, x), divide] {
                    let a = height_at(x, z - 0.001, &survey);
                    let b = height_at(x, z + 0.001, &survey);
                    assert!((a - b).abs() < 0.01, "{x}, {z}: {a}, {b}");
                }
            }
        }
    }

    #[test]
    fn surveyed_pass_is_a_saddle_on_the_shared_divide() {
        let survey = Survey::new(Seed::world(308));
        for row in -3..=3 {
            for column in -3..=3 {
                let pass = survey.pass(column, row);
                let (x, z) = (pass.position.x, pass.position.z);
                assert_eq!(height_at(x, z, &survey), pass.elevation);
                for delta in [-18.0, 18.0] {
                    assert!(height_at(x + delta, z, &survey) > pass.elevation);
                    assert!(height_at(x, z + delta, &survey) < pass.elevation);
                }
            }
        }
    }
}
