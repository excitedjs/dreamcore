//! Shopfronts owned by building tiles, with a few props on the fitted paving.

use std::f32::consts::TAU;

use dc_geo::{Mesh, Vertex};
use dc_math::Vec3;
use dc_render::SIGN_TEXTURE_COUNT;
use dc_world::alignment::GradeLimit;
use dc_world::county::CountyPlan;
use dc_world::roads::{CURB_W, SIDEWALK_W};
use dc_world::zoning::BuildingSpec;

use crate::content::building_to_global;
use crate::town::county_point;

const SHOPS_PER_SIDE: usize = 2;
const BOARD_CENTER: f32 = 2.88;
const BOARD_FACE: f32 = 0.20;
const RED: [f32; 3] = [0.62, 0.13, 0.09];
const CREAM: [f32; 3] = [0.91, 0.83, 0.66];
const GREEN: [f32; 3] = [0.17, 0.34, 0.26];
const STEEL: [f32; 3] = [0.55, 0.58, 0.56];
const DARK: [f32; 3] = [0.11, 0.15, 0.14];

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Shop {
    pub(crate) building: BuildingSpec,
    front: Vec3,
    right: Vec3,
    outward: Vec3,
    sidewalk: Vec3,
    width: f32,
    rank: usize,
}

pub(crate) fn plan_shops(plan: &CountyPlan) -> Vec<Shop> {
    let specs: Vec<_> = plan
        .specs
        .iter()
        .map(|&spec| building_to_global(&plan.frame, spec))
        .collect();
    let to_global = |[x, _, z]: [f64; 3]| {
        let (x, z) = county_point(&plan.frame, x, z);
        Vec3::new(x as f32, 0.0, z as f32)
    };
    let seat = Vec3::new(plan.seat.x as f32, 0.0, plan.seat.z as f32);
    let mut shops = Vec::new();
    for road in &plan.roads {
        if road.grade_limit != GradeLimit::Trunk {
            continue;
        }
        let (Some(start), Some(end)) = (
            road.alignment.pose_at(0.0),
            road.alignment.pose_at(road.alignment.length()),
        ) else {
            continue;
        };
        let start = to_global(start.position);
        let end = to_global(end.position);
        let line = end - start;
        let mut sides = [Vec::new(), Vec::new()];
        for &building in &specs {
            if let Some(shop) = frontage(building, start, line, road.half_width as f32) {
                let side = usize::from(line.cross(shop.outward).y > 0.0);
                let distance = (shop.sidewalk - seat).length_squared();
                sides[side].push((distance, shop));
            }
        }
        for side in &mut sides {
            side.sort_by(|a, b| a.0.total_cmp(&b.0));
            shops.extend(side.iter().take(SHOPS_PER_SIDE).copied());
        }
    }
    shops.sort_by(|a, b| a.0.total_cmp(&b.0));
    shops
        .into_iter()
        .enumerate()
        .map(|(rank, (_, mut shop))| {
            shop.rank = rank;
            shop
        })
        .collect()
}

fn frontage(building: BuildingSpec, start: Vec3, line: Vec3, half_width: f32) -> Option<Shop> {
    let (sin, cos) = (building.rotation_y as f32).sin_cos();
    let outward = Vec3::new(sin, 0.0, cos);
    let right = Vec3::new(cos, 0.0, -sin);
    let front = Vec3::from_array(building.center.map(|c| c as f32))
        + outward * (building.depth as f32 * 0.5);
    let flat_front = Vec3::new(front.x, 0.0, front.z);
    let ratio = (flat_front - start).dot(line) / line.length_squared();
    if !(0.0..=1.0).contains(&ratio) {
        return None;
    }
    let road_point = start + line * ratio;
    let to_road = road_point - flat_front;
    let reach = to_road.length();
    // Lots face their road along local +Z. The setback check keeps a parallel
    // lane's building from being classified as frontage on a trunk.
    if to_road.dot(outward) < 0.98 * reach
        || !(half_width + SIDEWALK_W as f32..=half_width + SIDEWALK_W as f32 + 3.0).contains(&reach)
    {
        return None;
    }
    let sidewalk = road_point - outward * (half_width + (CURB_W + SIDEWALK_W * 0.70) as f32);
    Some(Shop {
        building,
        front,
        right,
        outward,
        sidewalk,
        width: (building.width as f32 * 0.52).clamp(3.35, 4.8),
        rank: 0,
    })
}

impl Shop {
    pub(crate) fn append(&self, mesh: &mut Mesh, sidewalk_height: impl Fn(Vec3) -> Option<f32>) {
        let mut storefront = Mesh::new();
        let half = self.width * 0.5;
        let board_height = self.width * 0.25;
        let lower = BOARD_CENTER - board_height * 0.5;
        storefront.add_box(
            Vec3::new(0.0, lower * 0.48, 0.063),
            Vec3::new(half + 0.04, lower * 0.53, 0.058),
            GREEN,
        );
        let pane_half = half * 0.41;
        for side in [-1.0, 1.0] {
            storefront.add_box(
                Vec3::new(half * 0.5 * side, 1.18, 0.126),
                Vec3::new(pane_half, 1.00, 0.016),
                DARK,
            );
        }
        // Frame the panel around its perimeter so the backing never competes
        // with the textured face in the depth buffer.
        let border = 0.04;
        for sign in [-1.0, 1.0] {
            storefront.add_box(
                Vec3::new(sign * (half + border * 0.5), BOARD_CENTER, BOARD_FACE * 0.5),
                Vec3::new(border * 0.5, board_height * 0.5, BOARD_FACE * 0.5),
                RED,
            );
            storefront.add_box(
                Vec3::new(
                    0.0,
                    BOARD_CENTER + sign * (board_height + border) * 0.5,
                    BOARD_FACE * 0.5,
                ),
                Vec3::new(half + border, border * 0.5, BOARD_FACE * 0.5),
                RED,
            );
        }
        let tag = -((self.rank % usize::from(SIGN_TEXTURE_COUNT) + 1) as f32);
        let top = lower + board_height;
        let corners = [
            (Vec3::new(-half, lower, BOARD_FACE), [0.0, 1.0, tag]),
            (Vec3::new(half, lower, BOARD_FACE), [1.0, 1.0, tag]),
            (Vec3::new(half, top, BOARD_FACE), [1.0, 0.0, tag]),
            (Vec3::new(-half, top, BOARD_FACE), [0.0, 0.0, tag]),
        ];
        append_quad(&mut storefront, corners, Vec3::Z);
        self.append_local(mesh, storefront, self.front);

        // Dress the two shopfronts closest to the main crossing.
        for (rank, offset, prop) in [
            (0, 0.2, stall as fn(&mut Mesh)),
            (0, 2.1, bicycle),
            (1, -1.25, barber_pole),
        ] {
            if self.rank != rank {
                continue;
            }
            let mut base = self.sidewalk + self.right * offset;
            if let Some(height) = sidewalk_height(base) {
                base.y = height;
                let mut model = Mesh::new();
                prop(&mut model);
                self.append_local(mesh, model, base);
            }
        }
    }

    fn append_local(&self, mesh: &mut Mesh, local: Mesh, origin: Vec3) {
        let rotate = |[x, y, z]: [f32; 3]| self.right * x + Vec3::Y * y + self.outward * z;
        let base = mesh.vertex_count() as u32;
        mesh.vertices.extend(
            local
                .vertices
                .into_iter()
                .map(|v| Vertex::new(origin + rotate(v.pos), rotate(v.normal), v.color)),
        );
        mesh.indices
            .extend(local.indices.into_iter().map(|i| base + i));
    }
}

fn append_quad(mesh: &mut Mesh, corners: [(Vec3, [f32; 3]); 4], normal: Vec3) {
    let base = mesh.vertex_count() as u32;
    mesh.vertices
        .extend(corners.map(|(p, color)| Vertex::new(p, normal, color)));
    mesh.indices
        .extend_from_slice(&[base, base + 1, base + 2, base, base + 2, base + 3]);
}

fn face(mesh: &mut Mesh, corners: [Vec3; 4], color: [f32; 3]) {
    let [a, b, _, d] = corners;
    if let Some(normal) = (b - a).cross(d - a).try_normalize() {
        append_quad(mesh, corners.map(|p| (p, color)), normal);
    }
}

fn tube(mesh: &mut Mesh, a: Vec3, b: Vec3, radius: f32, color: [f32; 3], sides: usize) {
    let axis = (b - a).normalize();
    let across = if axis.y.abs() < 0.9 { Vec3::Y } else { Vec3::X };
    let u = axis.cross(across).normalize() * radius;
    let v = axis.cross(u);
    let direction = |side: usize| {
        let (sin, cos) = (TAU * side as f32 / sides as f32).sin_cos();
        u * cos + v * sin
    };
    for i in 0..sides {
        let [p, q] = [direction(i), direction(i + 1)];
        face(mesh, [a + p, a + q, b + q, b + p], color);
    }
}

fn stall(mesh: &mut Mesh) {
    mesh.add_box(
        Vec3::new(0.0, 0.44, 0.0),
        Vec3::new(0.61, 0.44, 0.25),
        [0.47, 0.53, 0.49],
    );
    mesh.add_box(
        Vec3::new(0.0, 0.89, 0.0),
        Vec3::new(0.65, 0.045, 0.28),
        STEEL,
    );
    for x in [-0.57, 0.57] {
        mesh.add_box(
            Vec3::new(x, 1.46, -0.20),
            Vec3::new(0.022, 0.55, 0.022),
            DARK,
        );
    }
    mesh.add_box(
        Vec3::new(-0.28, 0.98, 0.015),
        Vec3::new(0.18, 0.05, 0.15),
        CREAM,
    );
    mesh.add_box(
        Vec3::new(0.18, 0.99, 0.03),
        Vec3::new(0.16, 0.065, 0.16),
        [0.42, 0.31, 0.18],
    );
    for panel in 0..7 {
        let a = -0.75 + panel as f32 * (1.5 / 7.0);
        let b = a + 1.5 / 7.0;
        let color = if panel % 2 == 0 { GREEN } else { CREAM };
        let [left, right] = [Vec3::new(a, 1.92, 0.34), Vec3::new(b, 1.92, 0.34)];
        face(
            mesh,
            [
                left,
                right,
                Vec3::new(b, 2.05, -0.34),
                Vec3::new(a, 2.05, -0.34),
            ],
            color,
        );
        face(
            mesh,
            [left - 0.12 * Vec3::Y, right - 0.12 * Vec3::Y, right, left],
            color,
        );
    }
}

fn bicycle(mesh: &mut Mesh) {
    let rear = Vec3::new(-0.51, 0.345, 0.0);
    let front = Vec3::new(0.51, 0.345, 0.0);
    let crank = Vec3::new(-0.05, 0.37, 0.0);
    let saddle = Vec3::new(-0.20, 0.79, 0.0);
    let headset = Vec3::new(0.32, 0.77, 0.0);
    let bar = Vec3::new(0.29, 0.93, 0.0);
    let paint = [0.26, 0.39, 0.50];
    for center in [rear, front] {
        let point = |section: usize, ring: usize| {
            let (sn, cs) = (TAU * section as f32 / 16.0).sin_cos();
            let (s, c) = (TAU * ring as f32 / 6.0).sin_cos();
            center + Vec3::new(cs, sn, 0.0) * (0.32 + 0.025 * c) + Vec3::Z * (0.025 * s)
        };
        for i in 0..16 {
            for j in 0..6 {
                face(
                    mesh,
                    [
                        point(i, j),
                        point(i + 1, j),
                        point(i + 1, j + 1),
                        point(i, j + 1),
                    ],
                    [0.055, 0.065, 0.064],
                );
            }
        }
        for axis in [
            Vec3::X,
            Vec3::Y,
            Vec3::new(1.0, 1.0, 0.0).normalize(),
            Vec3::new(-1.0, 1.0, 0.0).normalize(),
        ] {
            tube(
                mesh,
                center - axis * 0.31,
                center + axis * 0.31,
                0.005,
                STEEL,
                4,
            );
        }
    }
    for (a, b) in [
        (rear, crank),
        (rear, saddle),
        (crank, saddle),
        (saddle, headset),
        (crank, headset),
        (front, headset),
        (headset, bar),
    ] {
        tube(mesh, a, b, 0.021, paint, 6);
    }
    tube(
        mesh,
        bar - Vec3::Z * 0.20,
        bar + Vec3::Z * 0.20,
        0.017,
        STEEL,
        6,
    );
    mesh.add_box(
        saddle + Vec3::Y * 0.024,
        Vec3::new(0.11, 0.025, 0.069),
        DARK,
    );
}

fn barber_pole(mesh: &mut Mesh) {
    mesh.add_box(Vec3::Y * 0.035, Vec3::new(0.12, 0.035, 0.12), STEEL);
    tube(mesh, Vec3::Y * 0.06, Vec3::Y * 0.61, 0.036, STEEL, 8);
    let (bottom, top) = (0.61, 1.53);
    tube(mesh, Vec3::Y * bottom, Vec3::Y * top, 0.077, CREAM, 12);
    for level in -1..4 {
        for (shift, color) in [(0.0, RED), (0.12, [0.16, 0.28, 0.45])] {
            for side in 0..12 {
                let point = |i: usize, offset: f32| {
                    let t = i as f32 / 12.0;
                    let (sin, cos) = (TAU * t).sin_cos();
                    let y =
                        (bottom + 0.24 * (level as f32 + t) + shift + offset).clamp(bottom, top);
                    Vec3::new(cos * 0.080, y, -sin * 0.080)
                };
                face(
                    mesh,
                    [
                        point(side, 0.0),
                        point(side + 1, 0.0),
                        point(side + 1, 0.057),
                        point(side, 0.057),
                    ],
                    color,
                );
            }
        }
    }
    for y in [bottom, top] {
        tube(
            mesh,
            Vec3::Y * (y - 0.033),
            Vec3::Y * (y + 0.032),
            0.087,
            STEEL,
            12,
        );
    }
    tube(mesh, Vec3::Y * 1.56, Vec3::Y * 1.61, 0.06, CREAM, 12);
}

#[cfg(test)]
mod tests {
    use super::*;
    use dc_world::{seed::Seed, survey::Survey};

    #[test]
    fn shop_layout_is_stable_and_occupies_distinct_trunk_frontages() {
        let seed = 20261221;
        let survey = Survey::new(Seed::world(seed));
        for column in [0, 1] {
            let plan = CountyPlan::build(u64::from(seed), &survey, column, 0);
            let shops = plan_shops(&plan);
            assert_eq!(shops, plan_shops(&plan));
            assert_eq!(shops.len(), 8);
            for (i, shop) in shops.iter().enumerate() {
                assert_eq!(shop.rank, i);
                assert!(shops[..i]
                    .iter()
                    .all(|other| other.building != shop.building));
                let to_street = shop.sidewalk - Vec3::new(shop.front.x, 0.0, shop.front.z);
                assert!(to_street.dot(shop.outward) > 0.0);
                assert!(to_street.dot(shop.right).abs() < 0.001);
                assert!(f64::from(shop.width) < shop.building.width);
            }
        }
    }

    #[test]
    fn sign_quad_is_on_rotated_facade_with_top_first_uv_and_outward_winding() {
        let survey = Survey::new(Seed::world(20261221));
        let plan = CountyPlan::build(20261221, &survey, 1, 0);
        let shop = plan_shops(&plan)[0];
        let mut mesh = Mesh::new();
        shop.append(&mut mesh, |_| Some(4.0));
        let mut sign_vertices = mesh.vertices.iter().filter(|v| v.color[2] < 0.0);
        let corners = std::array::from_fn::<_, 4, _>(|_| sign_vertices.next().unwrap());
        assert!(sign_vertices.next().is_none());
        assert_eq!(
            corners.map(|v| v.color),
            [[0., 1., -1.], [1., 1., -1.], [1., 0., -1.], [0., 0., -1.]]
        );
        let [a, b, c, _] = corners.map(|v| Vec3::from_array(v.pos));
        assert!((b - a).cross(c - a).normalize().dot(shop.outward) > 0.999);
        assert!(((a - shop.front).dot(shop.outward) - BOARD_FACE).abs() < 0.001);
        assert!(((a.y + c.y) * 0.5 - shop.front.y - BOARD_CENTER).abs() < 0.001);
        assert!(mesh.vertex_count() < 1800);
        assert!(mesh
            .indices
            .iter()
            .all(|&i| (i as usize) < mesh.vertex_count()));

        let shell = dc_world::programs::build_town_mesh_with_shops(&[shop.building], |_| true);
        let sign_top = BOARD_CENTER + shop.width * 0.125;
        assert!(shell.vertices.iter().all(|v| {
            let relative = Vec3::from_array(v.pos) - shop.front;
            relative.y >= sign_top || relative.dot(shop.outward) < BOARD_FACE
        }));
    }
}
