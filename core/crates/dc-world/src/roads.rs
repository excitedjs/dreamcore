//! Survey-space asphalt ribbons with shared sections and a symmetric crown.

use crate::alignment::{check_grade, Alignment, AlignmentError, GradeLimit, GradeViolation};
use crate::limits::CROSSFALL_MAX;

/// Asphalt edge height above the roadbed, in metres.
pub const ROAD_LIFT: f64 = 0.055;
/// Sidewalk height above the same roadbed, in metres.
pub const WALK_LIFT: f64 = ROAD_LIFT + 0.06;
/// Paved sidewalk width beyond the curb, in metres.
pub const SIDEWALK_W: f64 = 1.25;
/// Concrete curb width between the asphalt and the paved sidewalk.
pub const CURB_W: f64 = 0.14;
/// Curb cap height above the same roadbed, in metres.
pub const CURB_LIFT: f64 = 0.135;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct RibbonOptions {
    pub half_width: f64,
    /// Maximum sample spacing in horizontal station metres.
    pub spacing: f64,
    /// Rise from either edge to the crown, divided by half-width. Finite
    /// nonnegative values above the world limit are clamped.
    pub crossfall: f64,
    pub grade_limit: GradeLimit,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum RibbonError {
    Alignment(AlignmentError),
    InvalidHalfWidth,
    InvalidCrossfall,
    CurveTooTight { radius: f64, half_width: f64 },
    NonFiniteHeight { station: f64 },
    DegenerateStrip { start_station: f64 },
    TooManyVertices,
    GradeExceeded(GradeViolation),
}

/// Indexed asphalt surface. Each three-vertex section stores the negative
/// offset edge, the crown and the positive offset edge, in that order.
#[derive(Clone, Debug, PartialEq)]
pub struct RoadRibbon {
    /// XYZ positions in survey metres.
    pub vertices: Vec<[f64; 3]>,
    /// Upward-facing triangles, four per pair of successive sections.
    pub indices: Vec<u32>,
}

impl RoadRibbon {
    /// Use the alignment elevations as the roadbed. Check the grade on each
    /// centre and edge chord of the emitted ribbon.
    pub fn from_alignment(
        alignment: &Alignment,
        options: RibbonOptions,
    ) -> Result<Self, RibbonError> {
        alignment
            .validate_grade(options.grade_limit)
            .map_err(RibbonError::GradeExceeded)?;
        Self::build(alignment, options, None::<fn(f64, f64) -> f64>)
    }

    /// Use natural ground at each centreline sample as the target roadbed.
    /// Fit a bounded profile with two envelopes over the shortest rail chord
    /// per step. Each result is midway between the lower and upper envelope.
    pub fn from_terrain(
        alignment: &Alignment,
        options: RibbonOptions,
        height_at: impl Fn(f64, f64) -> f64,
    ) -> Result<Self, RibbonError> {
        Self::build(alignment, options, Some(height_at))
    }

    /// Build from the survey's natural terrain using the same fitting path.
    pub fn from_survey(
        alignment: &Alignment,
        options: RibbonOptions,
        survey: &crate::survey::Survey,
    ) -> Result<Self, RibbonError> {
        Self::from_terrain(alignment, options, |x, z| {
            crate::terrain::height_at(x, z, survey)
        })
    }

    fn build(
        alignment: &Alignment,
        options: RibbonOptions,
        height_at: Option<impl Fn(f64, f64) -> f64>,
    ) -> Result<Self, RibbonError> {
        let RibbonOptions {
            half_width,
            spacing,
            crossfall,
            grade_limit,
        } = options;
        if !half_width.is_finite() || half_width <= 0.0 {
            return Err(RibbonError::InvalidHalfWidth);
        }
        if !crossfall.is_finite() || crossfall < 0.0 {
            return Err(RibbonError::InvalidCrossfall);
        }
        let radius = alignment.minimum_radius();
        if half_width >= radius {
            return Err(RibbonError::CurveTooTight { radius, half_width });
        }
        let samples = alignment.sample(spacing).map_err(RibbonError::Alignment)?;
        let vertex_count = samples
            .len()
            .checked_mul(3)
            .and_then(|n| u32::try_from(n).ok())
            .ok_or(RibbonError::TooManyVertices)?;
        let index_count = (samples.len() - 1)
            .checked_mul(12)
            .ok_or(RibbonError::TooManyVertices)?;
        let mut vertices = Vec::new();
        let mut indices = Vec::new();
        vertices
            .try_reserve_exact(vertex_count as usize)
            .map_err(|_| RibbonError::TooManyVertices)?;
        indices
            .try_reserve_exact(index_count)
            .map_err(|_| RibbonError::TooManyVertices)?;

        let mut roadbed = Vec::with_capacity(samples.len());
        let mut min_half_width = half_width;
        for sample in &samples {
            let [x, y, z] = sample.position;
            let [nx, nz] = sample.normal;
            let target = height_at.as_ref().map_or(y, |height_at| height_at(x, z));
            if !target.is_finite() {
                return Err(RibbonError::NonFiniteHeight {
                    station: sample.station,
                });
            }
            roadbed.push(target);
            let section = [
                [x - nx * half_width, 0.0, z - nz * half_width],
                [x, 0.0, z],
                [x + nx * half_width, 0.0, z + nz * half_width],
            ];
            min_half_width = min_half_width
                .min(horizontal_distance(section[0], section[1]))
                .min(horizontal_distance(section[1], section[2]));
            vertices.extend(section);
        }

        let mut max_rises = Vec::with_capacity(samples.len() - 1);
        for (section, pair) in samples.windows(2).enumerate() {
            let base = section * 3;
            let mut run = f64::INFINITY;
            for rail in 0..3 {
                let i = base + rail;
                run = run.min(horizontal_distance(vertices[i], vertices[i + 3]));
            }
            max_rises.push(grade_limit.max_grade() * run);
            for offset in 0..2 {
                let a = (base + offset) as u32;
                let triangles = [[a, a + 1, a + 3], [a + 1, a + 4, a + 3]];
                for triangle in triangles {
                    let [a, b, c] = triangle.map(|i| vertices[i as usize]);
                    let area = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
                    if !area.is_finite() || area <= 0.0 {
                        return Err(RibbonError::DegenerateStrip {
                            start_station: pair[0].station,
                        });
                    }
                }
                indices.extend(triangles.into_iter().flatten());
            }
        }

        if height_at.is_some() {
            fit_roadbed(&mut roadbed, &max_rises);
        }
        // Keep the crown offset constant along the route while allowing for
        // shorter represented offsets far from the survey origin.
        let crown_rise = min_half_width * crossfall.min(f64::from(CROSSFALL_MAX));
        for ((section, sample), elevation) in
            vertices.chunks_exact_mut(3).zip(&samples).zip(roadbed)
        {
            let edge = elevation + ROAD_LIFT;
            let crown = edge + crown_rise;
            if !crown.is_finite() {
                return Err(RibbonError::NonFiniteHeight {
                    station: sample.station,
                });
            }
            section[0][1] = edge;
            section[1][1] = crown;
            section[2][1] = edge;
        }
        for (section, pair) in samples.windows(2).enumerate() {
            for rail in 0..3 {
                let i = section * 3 + rail;
                let [a, b] = [vertices[i], vertices[i + 3]];
                let grade = (b[1] - a[1]) / horizontal_distance(a, b);
                check_grade(pair[0].station, pair[1].station, grade, grade_limit)
                    .map_err(RibbonError::GradeExceeded)?;
            }
        }
        Ok(Self { vertices, indices })
    }
}

fn horizontal_distance(a: [f64; 3], b: [f64; 3]) -> f64 {
    (b[0] - a[0]).hypot(b[2] - a[2])
}

fn fit_roadbed(roadbed: &mut [f64], max_rises: &[f64]) {
    let mut lower = roadbed.to_vec();
    let mut upper = roadbed.to_vec();
    for (i, &rise) in max_rises.iter().enumerate() {
        lower[i + 1] = lower[i + 1].min(lower[i] + rise);
        upper[i + 1] = upper[i + 1].max(upper[i] - rise);
    }
    for (i, &rise) in max_rises.iter().enumerate().rev() {
        lower[i] = lower[i].min(lower[i + 1] + rise);
        upper[i] = upper[i].max(upper[i + 1] - rise);
    }
    for ((height, low), high) in roadbed.iter_mut().zip(lower).zip(upper) {
        *height = 0.5 * low + 0.5 * high;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const OPTIONS: RibbonOptions = RibbonOptions {
        half_width: 3.0,
        spacing: 5.0,
        crossfall: 0.015,
        grade_limit: GradeLimit::Trunk,
    };

    #[test]
    fn flat_ribbon_shares_sections_and_faces_upward() {
        let alignment = Alignment::from_plan(&[[0.0, 0.0], [10.0, 0.0]], 0.0).unwrap();
        let ribbon = RoadRibbon::from_terrain(&alignment, OPTIONS, |_, _| 0.0).unwrap();
        assert_eq!(ribbon.vertices.len(), 9);
        assert_eq!(ribbon.indices.len(), 24);
        assert_eq!(&ribbon.indices[..12], [0, 1, 3, 1, 4, 3, 1, 2, 4, 2, 5, 4]);
        assert_eq!(ribbon.vertices[0], [0.0, ROAD_LIFT, -OPTIONS.half_width]);
        assert_eq!(ribbon.vertices[2], [0.0, ROAD_LIFT, OPTIONS.half_width]);
        assert_eq!(
            ribbon.vertices[1][1],
            ROAD_LIFT + OPTIONS.crossfall * OPTIONS.half_width
        );
    }

    #[test]
    fn crown_drains_to_both_edges_with_bounded_crossfall() {
        let alignment =
            Alignment::from_plan(&[[0.0, 0.0], [20.0, 0.0], [20.0, -20.0]], 5.0).unwrap();
        let options = RibbonOptions {
            crossfall: 0.2,
            ..OPTIONS
        };
        let ribbon =
            RoadRibbon::from_terrain(&alignment, options, |x, z| 3.0 + x * 0.01 + z * 0.02)
                .unwrap();
        assert!(ribbon.vertices.iter().flatten().all(|v| v.is_finite()));
        assert!(ribbon
            .indices
            .iter()
            .all(|&i| (i as usize) < ribbon.vertices.len()));
        for section in ribbon.vertices.chunks_exact(3) {
            for edge in [section[0], section[2]] {
                let run = horizontal_distance(section[1], edge);
                let slope = (section[1][1] - edge[1]) / run;
                assert!((run - options.half_width).abs() < 1e-12);
                assert!(slope > 0.0);
                assert!((slope - f64::from(CROSSFALL_MAX)).abs() < 1e-12);
            }
        }
    }

    #[test]
    fn terrain_fit_bounds_grades_even_on_curve_inner_edge() {
        let alignment =
            Alignment::from_plan(&[[0.0, 0.0], [20.0, 0.0], [20.0, 20.0]], 4.0).unwrap();
        let steep_ground = |x, z| 2.0 * (x - z);
        let ribbon = RoadRibbon::from_terrain(&alignment, OPTIONS, steep_ground).unwrap();
        assert_eq!(
            ribbon,
            RoadRibbon::from_terrain(&alignment, OPTIONS, steep_ground).unwrap()
        );
        for i in 0..ribbon.vertices.len() - 3 {
            let [a, b] = [ribbon.vertices[i], ribbon.vertices[i + 3]];
            let grade = (b[1] - a[1]).abs() / horizontal_distance(a, b);
            assert!(grade <= OPTIONS.grade_limit.max_grade() + 1e-12);
        }
    }

    #[test]
    fn crossfall_uses_the_represented_width_at_distant_survey_coordinates() {
        let x = 2.0_f64.powi(42);
        let alignment = Alignment::from_plan(&[[x, x], [x + 10.0, x]], 0.0).unwrap();
        let options = RibbonOptions {
            half_width: 3.0003,
            crossfall: 0.2,
            ..OPTIONS
        };
        let ribbon = RoadRibbon::from_alignment(&alignment, options).unwrap();
        for [edge, crown] in [
            [ribbon.vertices[0], ribbon.vertices[1]],
            [ribbon.vertices[2], ribbon.vertices[1]],
        ] {
            let slope = (crown[1] - edge[1]) / horizontal_distance(crown, edge);
            assert!(slope <= f64::from(CROSSFALL_MAX) + 1e-12);
        }
    }

    #[test]
    fn survey_adapter_samples_natural_height_in_survey_coordinates() {
        let survey = crate::survey::Survey::new(crate::seed::Seed::world(123));
        let alignment = Alignment::from_plan(&[[500.0, 75.0], [510.0, 75.0]], 0.0).unwrap();
        let ribbon = RoadRibbon::from_survey(&alignment, OPTIONS, &survey).unwrap();
        let sampled = RoadRibbon::from_terrain(&alignment, OPTIONS, |x, z| {
            crate::terrain::height_at(x, z, &survey)
        })
        .unwrap();
        assert_eq!(ribbon, sampled);
    }

    #[test]
    fn designed_profile_preserves_height_and_checks_edge_grades() {
        let alignment = Alignment::from_control_points(
            &[[0.0, 0.0, 0.0], [20.0, 0.8, 0.0], [20.0, 1.6, 20.0]],
            4.0,
        )
        .unwrap();
        assert!(alignment.validate_grade(GradeLimit::Trunk).is_ok());
        assert!(matches!(
            RoadRibbon::from_alignment(&alignment, OPTIONS),
            Err(RibbonError::GradeExceeded(_))
        ));
        let narrow = RibbonOptions {
            half_width: 0.1,
            ..OPTIONS
        };
        let ribbon = RoadRibbon::from_alignment(&alignment, narrow).unwrap();
        for (sample, section) in alignment
            .sample(OPTIONS.spacing)
            .unwrap()
            .iter()
            .zip(ribbon.vertices.chunks_exact(3))
        {
            assert_eq!(section[0][1], sample.position[1] + ROAD_LIFT);
        }
    }

    #[test]
    fn invalid_heights_and_collapsed_inner_edge_are_rejected() {
        let alignment =
            Alignment::from_plan(&[[0.0, 0.0], [10.0, 0.0], [10.0, 10.0]], 3.0).unwrap();
        assert_eq!(
            RoadRibbon::from_terrain(&alignment, OPTIONS, |_, _| 0.0),
            Err(RibbonError::CurveTooTight {
                radius: 3.0,
                half_width: 3.0
            })
        );
        let narrow = RibbonOptions {
            half_width: 2.0,
            ..OPTIONS
        };
        assert_eq!(
            RoadRibbon::from_terrain(&alignment, narrow, |_, _| f64::NAN),
            Err(RibbonError::NonFiniteHeight { station: 0.0 })
        );
    }
}
