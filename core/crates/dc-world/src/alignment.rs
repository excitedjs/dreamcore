//! Road alignments in survey metres. Stations measure horizontal distance.

use crate::limits::{LANE_MAX_GRADE, TRUNK_MAX_GRADE};

/// Longitudinal grade limits for the supported road classes.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum GradeLimit {
    Trunk,
    Lane,
}

impl GradeLimit {
    pub fn max_grade(self) -> f64 {
        match self {
            Self::Trunk => f64::from(TRUNK_MAX_GRADE),
            Self::Lane => f64::from(LANE_MAX_GRADE),
        }
    }
}

/// Signed rise per metre of horizontal run over a station interval.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct GradeViolation {
    pub start_station: f64,
    pub end_station: f64,
    pub grade: f64,
    pub max_grade: f64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AlignmentError {
    TooFewPoints,
    NonFinitePoint { index: usize },
    InvalidRadius,
    InvalidLeg { index: usize },
    Reversal { index: usize },
    FilletsDoNotFit { leg: usize },
    UnrepresentableSegment,
    InvalidSpacing,
    TooManySamples,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Pose {
    pub station: f64,
    pub position: [f64; 3],
    /// Horizontal unit tangent, in XZ order.
    pub tangent: [f64; 2],
    /// Horizontal unit side normal `[-tz, tx]`, in XZ order.
    pub normal: [f64; 2],
    /// Signed rise per metre of station. At a join this is the outgoing grade.
    pub grade: f64,
}

#[derive(Clone, Copy, Debug)]
struct Leg {
    length: f64,
    tangent: [f64; 2],
}

#[derive(Clone, Copy, Debug)]
struct Arc {
    radius: f64,
    turn: f64,
    exit_tangent: [f64; 2],
}

#[derive(Clone, Copy, Debug)]
struct Segment {
    start: [f64; 3],
    end: [f64; 3],
    tangent: [f64; 2],
    arc: Option<Arc>,
    start_station: f64,
    end_station: f64,
}

impl Segment {
    fn length(self) -> f64 {
        self.end_station - self.start_station
    }

    fn grade(self) -> f64 {
        (self.end[1] - self.start[1]) / self.length()
    }

    fn pose(self, station: f64) -> Pose {
        let fraction = (station - self.start_station) / self.length();
        let (position, tangent) = match self.arc {
            Some(arc) if fraction == 1.0 => (self.end, arc.exit_tangent),
            Some(arc) if fraction > 0.0 => {
                let angle = arc.turn * fraction;
                let (sin, cos) = angle.sin_cos();
                let [tx, tz] = self.tangent;
                let advance = arc.radius * sin.abs();
                let half_sin = (angle * 0.5).sin();
                let lateral = arc.radius * (2.0 * half_sin * half_sin) * angle.signum();
                let x = self.start[0] + advance * tx - lateral * tz;
                let z = self.start[2] + advance * tz + lateral * tx;
                (
                    [x, lerp(self.start[1], self.end[1], fraction), z],
                    [tx * cos - tz * sin, tx * sin + tz * cos],
                )
            }
            _ => (interpolate(self.start, self.end, fraction), self.tangent),
        };
        Pose {
            station,
            position,
            tangent,
            normal: [-tangent[1], tangent[0]],
            grade: self.grade(),
        }
    }
}

/// Tangent-connected straight segments and circular fillets in plan, with a
/// continuous piecewise-linear elevation profile in station.
#[derive(Clone, Debug)]
pub struct Alignment {
    segments: Vec<Segment>,
    length: f64,
}

impl Alignment {
    /// Build a level alignment from survey XZ control points.
    pub fn from_plan(points: &[[f64; 2]], radius: f64) -> Result<Self, AlignmentError> {
        let points: Vec<_> = points.iter().map(|&[x, z]| [x, 0.0, z]).collect();
        Self::from_control_points(&points, radius)
    }

    /// Build from survey XYZ controls with the requested radius at each bend.
    /// The trim points inherit elevations from their control legs. Each arc
    /// interpolates elevation between those points over its actual arc length.
    /// A zero radius is valid for collinear controls. Reversals and overlapping
    /// trims are rejected.
    pub fn from_control_points(points: &[[f64; 3]], radius: f64) -> Result<Self, AlignmentError> {
        if points.len() < 2 {
            return Err(AlignmentError::TooFewPoints);
        }
        if !radius.is_finite() || radius < 0.0 {
            return Err(AlignmentError::InvalidRadius);
        }
        for (index, point) in points.iter().enumerate() {
            if point.iter().any(|value| !value.is_finite()) {
                return Err(AlignmentError::NonFinitePoint { index });
            }
        }
        let legs = points
            .windows(2)
            .enumerate()
            .map(|(index, pair)| {
                let dx = pair[1][0] - pair[0][0];
                let dz = pair[1][2] - pair[0][2];
                let length = dx.hypot(dz);
                if !length.is_finite() || length == 0.0 {
                    return Err(AlignmentError::InvalidLeg { index });
                }
                Ok(Leg {
                    length,
                    tangent: [dx / length, dz / length],
                })
            })
            .collect::<Result<Vec<_>, _>>()?;

        let mut alignment = Self {
            segments: Vec::new(),
            length: 0.0,
        };
        let mut start = points[0];
        let mut previous_trim = 0.0;
        for (index, pair) in legs.windows(2).enumerate() {
            let [incoming, outgoing] = [pair[0], pair[1]];
            let [ix, iz] = incoming.tangent;
            let [ox, oz] = outgoing.tangent;
            let cross = ix * oz - iz * ox;
            let dot = ix * ox + iz * oz;
            let corner = points[index + 1];
            if cross.abs() <= 16.0 * f64::EPSILON {
                if dot < 0.0 {
                    return Err(AlignmentError::Reversal { index: index + 1 });
                }
                alignment.push(
                    start,
                    corner,
                    incoming.tangent,
                    incoming.length - previous_trim,
                    None,
                )?;
                start = corner;
                previous_trim = 0.0;
                continue;
            }
            if radius == 0.0 {
                return Err(AlignmentError::InvalidRadius);
            }

            let turn = cross.atan2(dot);
            // Two equivalent half-angle formulas avoid cancellation near a U-turn.
            let half_angle_tan = if dot < 0.0 {
                (1.0 - dot) / cross.abs()
            } else {
                cross.abs() / (1.0 + dot)
            };
            let trim = radius * half_angle_tan;
            let run = incoming.length - previous_trim - trim;
            if run < 0.0 || !run.is_finite() {
                return Err(AlignmentError::FilletsDoNotFit { leg: index });
            }
            if trim > outgoing.length {
                return Err(AlignmentError::FilletsDoNotFit { leg: index + 1 });
            }
            let entry = if run == 0.0 {
                start
            } else {
                let entry = interpolate(corner, points[index], trim / incoming.length);
                alignment.push(start, entry, incoming.tangent, run, None)?;
                entry
            };
            let exit = interpolate(corner, points[index + 2], trim / outgoing.length);
            alignment.push(
                entry,
                exit,
                incoming.tangent,
                radius * turn.abs(),
                Some(Arc {
                    radius,
                    turn,
                    exit_tangent: outgoing.tangent,
                }),
            )?;
            start = exit;
            previous_trim = trim;
        }
        let last = legs[legs.len() - 1];
        alignment.push(
            start,
            points[points.len() - 1],
            last.tangent,
            last.length - previous_trim,
            None,
        )?;
        Ok(alignment)
    }

    fn push(
        &mut self,
        start: [f64; 3],
        end: [f64; 3],
        tangent: [f64; 2],
        length: f64,
        arc: Option<Arc>,
    ) -> Result<(), AlignmentError> {
        if arc.is_none() && length == 0.0 && start == end {
            return Ok(());
        }
        let end_station = self.length + length;
        let segment = Segment {
            start,
            end,
            tangent,
            arc,
            start_station: self.length,
            end_station,
        };
        if end_station <= self.length || !end_station.is_finite() || !segment.grade().is_finite() {
            return Err(AlignmentError::UnrepresentableSegment);
        }
        self.segments.push(segment);
        self.length = end_station;
        Ok(())
    }

    /// Horizontal centreline length including the true lengths of the arcs.
    pub fn length(&self) -> f64 {
        self.length
    }

    /// Evaluate an in-range station. Both endpoints are included.
    pub fn pose_at(&self, station: f64) -> Option<Pose> {
        if !(0.0..=self.length).contains(&station) {
            return None;
        }
        let index = self
            .segments
            .partition_point(|part| part.end_station <= station);
        Some(self.segments[index.min(self.segments.len() - 1)].pose(station))
    }

    /// Sample each segment at even intervals no longer than `spacing`. Include
    /// both endpoints and each segment join once. Arcs also limit the change in
    /// tangent per step to 45 degrees for use in swept ribbons.
    pub fn sample(&self, spacing: f64) -> Result<Vec<Pose>, AlignmentError> {
        if !spacing.is_finite() || spacing <= 0.0 {
            return Err(AlignmentError::InvalidSpacing);
        }
        let mut samples: Vec<Pose> = Vec::new();
        for &segment in &self.segments {
            let by_distance = (segment.length() / spacing).ceil();
            let by_turn = segment.arc.map_or(1.0, |arc| {
                (arc.turn.abs() / std::f64::consts::FRAC_PI_4).ceil()
            });
            let divisions = by_distance.max(by_turn);
            if divisions >= usize::MAX as f64 {
                return Err(AlignmentError::TooManySamples);
            }
            let divisions = divisions as usize;
            samples
                .try_reserve(divisions + 1)
                .map_err(|_| AlignmentError::TooManySamples)?;
            for index in 0..divisions {
                let fraction = index as f64 / divisions as f64;
                let station = segment.start_station + segment.length() * fraction;
                if station >= segment.end_station
                    || samples.last().is_some_and(|p| p.station >= station)
                {
                    return Err(AlignmentError::TooManySamples);
                }
                samples.push(segment.pose(station));
            }
        }
        let last = self.segments[self.segments.len() - 1];
        samples.push(last.pose(self.length));
        Ok(samples)
    }

    /// Check every vertical profile segment, including arcs that sampling
    /// alone could miss. Return the first out-of-limit grade in station order.
    pub fn validate_grade(&self, limit: GradeLimit) -> Result<(), GradeViolation> {
        for segment in &self.segments {
            check_grade(
                segment.start_station,
                segment.end_station,
                segment.grade(),
                limit,
            )?;
        }
        Ok(())
    }

    pub(crate) fn minimum_radius(&self) -> f64 {
        self.segments
            .iter()
            .filter_map(|segment| segment.arc.map(|arc| arc.radius))
            .fold(f64::INFINITY, f64::min)
    }
}

pub(crate) fn check_grade(
    start_station: f64,
    end_station: f64,
    grade: f64,
    limit: GradeLimit,
) -> Result<(), GradeViolation> {
    let max_grade = limit.max_grade();
    if !grade.is_finite() || grade.abs() > max_grade + 1e-12 {
        return Err(GradeViolation {
            start_station,
            end_station,
            grade,
            max_grade,
        });
    }
    Ok(())
}

fn lerp(a: f64, b: f64, fraction: f64) -> f64 {
    a * (1.0 - fraction) + b * fraction
}

fn interpolate(a: [f64; 3], b: [f64; 3], fraction: f64) -> [f64; 3] {
    std::array::from_fn(|i| lerp(a[i], b[i], fraction))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::f64::consts::{FRAC_PI_2, FRAC_PI_4};

    fn near(a: f64, b: f64) {
        assert!((a - b).abs() < 1e-9, "{a} != {b}");
    }

    #[test]
    fn straight_length_stations_and_pose() {
        let alignment =
            Alignment::from_control_points(&[[0.0, 2.0, 0.0], [6.0, 2.5, 8.0]], 0.0).unwrap();
        assert_eq!(alignment.length(), 10.0);
        let midpoint = alignment.pose_at(5.0).unwrap();
        assert_eq!(midpoint.position, [3.0, 2.25, 4.0]);
        assert_eq!(midpoint.tangent, [0.6, 0.8]);
        assert_eq!(midpoint.normal, [-0.8, 0.6]);
        assert_eq!(midpoint.grade, 0.05);
        let samples = alignment.sample(3.0).unwrap();
        assert_eq!(
            samples.iter().map(|p| p.station).collect::<Vec<_>>(),
            [0.0, 2.5, 5.0, 7.5, 10.0]
        );
        assert!(alignment.pose_at(-1.0).is_none());
        assert!(alignment.pose_at(f64::NAN).is_none());
    }

    #[test]
    fn circular_fillets_match_the_tangent_at_each_join() {
        for side in [1.0, -1.0] {
            let alignment =
                Alignment::from_plan(&[[0.0, 0.0], [10.0, 0.0], [10.0, side * 10.0]], 2.0).unwrap();
            let exit_station = 8.0 + 2.0 * FRAC_PI_2;
            near(alignment.length(), exit_station + 8.0);
            let middle = alignment.pose_at(8.0 + 2.0 * FRAC_PI_4).unwrap();
            near(middle.position[0], 8.0 + 2.0 * FRAC_PI_4.sin());
            near(middle.position[2], side * 2.0 * (1.0 - FRAC_PI_4.cos()));
            let arc = alignment.segments[1];
            for (station, point, direction) in [
                (8.0, [8.0, 0.0, 0.0], [1.0, 0.0]),
                (exit_station, [10.0, 0.0, side * 2.0], [0.0, side]),
            ] {
                let pose = arc.pose(station);
                assert_eq!(pose.position, point);
                assert_eq!(pose.tangent, direction);
                let sampled = alignment.pose_at(station).unwrap();
                assert_eq!(sampled.position, pose.position);
                assert_eq!(sampled.tangent, pose.tangent);
                let samples = alignment.sample(100.0).unwrap();
                assert_eq!(samples.iter().filter(|p| p.station == station).count(), 1);
            }
        }
    }

    #[test]
    fn grade_validation_includes_shortened_arc_and_descents() {
        let alignment = Alignment::from_control_points(
            &[[0.0, 0.55, 0.0], [10.0, 0.0, 0.0], [10.0, -0.55, 10.0]],
            2.0,
        )
        .unwrap();
        let violation = alignment.validate_grade(GradeLimit::Trunk).unwrap_err();
        assert_eq!(violation.start_station, 8.0);
        near(violation.grade, -0.22 / std::f64::consts::PI);
        assert!(alignment.validate_grade(GradeLimit::Lane).is_ok());
        assert!(check_grade(0.0, 10.0, GradeLimit::Trunk.max_grade(), GradeLimit::Trunk).is_ok());
    }

    #[test]
    fn touching_fillets_share_a_pose_and_overlapping_fillets_fail() {
        let points = [[0.0, 0.0], [10.0, 0.0], [10.0, 4.0], [20.0, 4.0]];
        let alignment = Alignment::from_plan(&points, 2.0).unwrap();
        let a = alignment.segments[1];
        let b = alignment.segments[2];
        assert_eq!(a.pose(a.end_station), b.pose(b.start_station));
        assert_eq!(
            Alignment::from_plan(&points, 2.01).unwrap_err(),
            AlignmentError::FilletsDoNotFit { leg: 1 }
        );
    }
}
