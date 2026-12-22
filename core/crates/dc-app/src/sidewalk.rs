use std::ops::Range;

use dc_geo::{Mesh, Vertex};
use dc_math::{Vec2, Vec3};
use dc_world::county::PlannedRoad;
use dc_world::frame::Frame;
use dc_world::roads::{RoadRibbon, CURB_LIFT, CURB_W, ROAD_LIFT, SIDEWALK_W, WALK_LIFT};

use crate::content::ROAD_SPACING;
use crate::town::county_point;

const CONCRETE: [f32; 3] = [0.73, 0.72, 0.69];
// The green sign bit selects m2 in the surface shader. Red stays nonnegative.
const PAVERS: [f32; 3] = [0.57, -0.55, 0.51];

/// Upward sidewalk or curb face, used as ground by the existing step-up logic.
pub(crate) struct WalkSurface {
    corners: [Vec3; 4],
    min: Vec2,
    max: Vec2,
}

impl WalkSurface {
    fn new(corners: [Vec3; 4]) -> Self {
        let first = xz(corners[0]);
        let (min, max) = corners
            .iter()
            .skip(1)
            .fold((first, first), |(min, max), &p| {
                (min.min(xz(p)), max.max(xz(p)))
            });
        Self { corners, min, max }
    }

    pub(crate) fn height_at(&self, position: Vec3) -> Option<f32> {
        let p = xz(position);
        if p.cmplt(self.min).any() || p.cmpgt(self.max).any() {
            return None;
        }
        let [a, b, c, d] = self.corners;
        triangle_height(p, a, b, c).or_else(|| triangle_height(p, a, c, d))
    }
}

fn xz(p: Vec3) -> Vec2 {
    Vec2::new(p.x, p.z)
}

fn triangle_height(p: Vec2, a: Vec3, b: Vec3, c: Vec3) -> Option<f32> {
    let ab = xz(b - a);
    let ac = xz(c - a);
    let ap = p - xz(a);
    let area = ab.perp_dot(ac);
    if area.abs() <= f32::EPSILON {
        return None;
    }
    let u = ap.perp_dot(ac) / area;
    let v = ab.perp_dot(ap) / area;
    (u >= -1e-5 && v >= -1e-5 && u + v <= 1.0 + 1e-5)
        .then_some(a.y + u * (b.y - a.y) + v * (c.y - a.y))
}

/// Use the fitted asphalt edge heights and station samples for both sidewalks.
pub(crate) fn append_sidewalks(
    mesh: &mut Mesh,
    support: &mut Vec<WalkSurface>,
    ribbon: &RoadRibbon,
    road: &PlannedRoad,
    roads: &[PlannedRoad],
    frame: &Frame,
) {
    let Ok(samples) = road.alignment.sample(ROAD_SPACING) else {
        return;
    };
    let curb_spans = sidewalk_spans(road, roads, 0.0);
    let paver_spans = sidewalk_spans(road, roads, CURB_W);
    for (sections, pair) in ribbon
        .vertices
        .windows(6)
        .step_by(3)
        .zip(samples.windows(2))
    {
        let [a, b] = [pair[0], pair[1]];
        for (edge, side) in [(0, -1.0), (2, 1.0)] {
            let start = profile(sections[edge], a.normal, side, frame, road.extra_lift);
            let end = profile(sections[edge + 3], b.normal, side, frame, road.extra_lift);
            for (band, spans) in [&curb_spans, &curb_spans, &curb_spans, &paver_spans]
                .into_iter()
                .enumerate()
            {
                for span in spans {
                    let lo = a.station.max(span.start);
                    let hi = b.station.min(span.end);
                    if lo >= hi {
                        continue;
                    }
                    let run = b.station - a.station;
                    let from = ((lo - a.station) / run) as f32;
                    let to = ((hi - a.station) / run) as f32;
                    let next = band + 1;
                    let mut corners = [
                        start[band].lerp(end[band], from),
                        start[band].lerp(end[band], to),
                        start[next].lerp(end[next], to),
                        start[next].lerp(end[next], from),
                    ];
                    if side > 0.0 {
                        corners.swap(1, 3);
                    }
                    append_band(mesh, support, corners, band);
                }
            }
        }
    }
}

fn profile(
    edge: [f64; 3],
    normal: [f64; 2],
    side: f64,
    frame: &Frame,
    extra_lift: f32,
) -> [Vec3; 5] {
    [
        (0.0, ROAD_LIFT),
        (0.0, CURB_LIFT),
        (CURB_W, CURB_LIFT),
        (CURB_W, WALK_LIFT),
        (CURB_W + SIDEWALK_W, WALK_LIFT),
    ]
    .map(|(offset, lift)| {
        let x = edge[0] + normal[0] * side * offset;
        let z = edge[2] + normal[1] * side * offset;
        let (x, z) = county_point(frame, x, z);
        Vec3::new(
            x as f32,
            (edge[1] + (lift - ROAD_LIFT)) as f32 + extra_lift,
            z as f32,
        )
    })
}

fn append_band(mesh: &mut Mesh, support: &mut Vec<WalkSurface>, corners: [Vec3; 4], band: usize) {
    let [a, b, _, d] = corners;
    let Some(normal) = (b - a).cross(d - a).try_normalize() else {
        return;
    };
    let color = if band == 3 { PAVERS } else { CONCRETE };
    let base = mesh.vertex_count() as u32;
    mesh.vertices
        .extend(corners.map(|p| Vertex::new(p, normal, color)));
    mesh.indices
        .extend_from_slice(&[base, base + 1, base + 2, base, base + 2, base + 3]);
    if band == 1 || band == 3 {
        support.push(WalkSurface::new(corners));
    }
}

fn perpendicular_dot(a: [f64; 2], b: [f64; 2]) -> f64 {
    a[0] * b[1] - a[1] * b[0]
}

fn sidewalk_spans(
    road: &PlannedRoad,
    roads: &[PlannedRoad],
    crossing_offset: f64,
) -> Vec<Range<f64>> {
    // The county grid uses straight centerlines. Split at the exact asphalt
    // edges of transverse streets. Keep the pavers behind the crossing curb
    // so a higher paver top cannot cover the curb cap at the corner.
    let length = road.alignment.length();
    let Some(start) = road.alignment.pose_at(0.0) else {
        return Vec::new();
    };
    let mut gaps = Vec::new();
    for other in roads {
        let Some(crossing) = other.alignment.pose_at(0.0) else {
            continue;
        };
        let sine = perpendicular_dot(start.tangent, crossing.tangent);
        if sine.abs() < 1e-6 {
            continue;
        }
        let delta = [
            crossing.position[0] - start.position[0],
            crossing.position[2] - start.position[2],
        ];
        let station = perpendicular_dot(delta, crossing.tangent) / sine;
        let cross_station = perpendicular_dot(delta, start.tangent) / sine;
        if !(0.0..=length).contains(&station)
            || !(0.0..=other.alignment.length()).contains(&cross_station)
        {
            continue;
        }
        let reach = (other.half_width + crossing_offset) / sine.abs();
        gaps.push((station - reach).max(0.0)..(station + reach).min(length));
    }
    gaps.sort_by(|a, b| a.start.total_cmp(&b.start));

    let mut spans = Vec::with_capacity(gaps.len() + 1);
    let mut start = 0.0_f64;
    for gap in gaps {
        if gap.start > start {
            spans.push(start..gap.start);
        }
        start = start.max(gap.end);
    }
    if start < length {
        spans.push(start..length);
    }
    spans
}

#[cfg(test)]
mod tests {
    use super::*;
    use dc_world::alignment::{Alignment, GradeLimit};
    use dc_world::roads::RibbonOptions;

    fn road(points: [[f64; 2]; 2], half_width: f64) -> PlannedRoad {
        PlannedRoad {
            alignment: Alignment::from_plan(&points, 18.0).unwrap(),
            half_width,
            grade_limit: GradeLimit::Trunk,
            extra_lift: 0.03,
        }
    }

    #[test]
    fn sidewalk_width_height_winding_and_floor_match_the_fitted_edges() {
        let road = road([[0.0, 0.0], [10.0, 0.0]], 3.1);
        let options = RibbonOptions {
            half_width: road.half_width,
            spacing: ROAD_SPACING,
            crossfall: 0.02,
            grade_limit: road.grade_limit,
        };
        let ribbon =
            RoadRibbon::from_terrain(&road.alignment, options, |x, _| 5.0 + x * 0.03).unwrap();
        let mut mesh = Mesh::new();
        let mut support = Vec::new();
        append_sidewalks(
            &mut mesh,
            &mut support,
            &ribbon,
            &road,
            &[],
            &Frame::new(0.0, 0.0, 0),
        );
        let pavers: Vec<_> = mesh
            .vertices
            .iter()
            .filter(|v| v.color[1].is_sign_negative())
            .collect();
        assert_eq!(pavers.len(), 32);
        for side in [-1.0_f32, 1.0] {
            let find = |z: f32| {
                pavers.iter().any(|v| {
                    let [x, y, actual_z] = v.pos;
                    x == 0.0
                        && (actual_z - z * side).abs() < 0.001
                        && (y - (5.0 + WALK_LIFT as f32 + road.extra_lift)).abs() < 1e-6
                        && v.normal[1] > 0.99
                        && !v.is_water()
                })
            };
            assert!(find((road.half_width + CURB_W) as f32));
            assert!(find((road.half_width + CURB_W + SIDEWALK_W) as f32));
            let at = |offset| {
                support.iter().find_map(|surface| {
                    surface.height_at(Vec3::new(
                        1.25,
                        0.0,
                        side * (road.half_width as f32 + offset),
                    ))
                })
            };
            assert!(
                (at(0.5).unwrap() - (5.0 + 1.25 * 0.03 + WALK_LIFT as f32 + road.extra_lift)).abs()
                    < 1e-5
            );
            assert!(
                (at(0.05).unwrap() - (5.0 + 1.25 * 0.03 + CURB_LIFT as f32 + road.extra_lift))
                    .abs()
                    < 1e-5
            );
            assert_eq!(at(-0.1), None);
        }
    }

    #[test]
    fn curbs_stop_at_crossing_asphalt_and_pavers_stop_behind_crossing_curbs() {
        let lane = road([[-12.0, 0.0], [12.0, 0.0]], 3.1);
        let trunk = road([[0.0, -12.0], [0.0, 12.0]], 4.6);
        let crossings = [trunk];
        assert_eq!(
            sidewalk_spans(&lane, &crossings, 0.0),
            [0.0..7.4, 16.6..24.0]
        );
        let pavers = sidewalk_spans(&lane, &crossings, CURB_W);
        assert!((pavers[0].end - 7.26).abs() < 1e-10);
        assert!((pavers[1].start - 16.74).abs() < 1e-10);
    }
}
