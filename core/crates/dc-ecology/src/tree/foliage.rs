use dc_geo::{Mesh, Vertex};
use dc_math::{Rng, Vec3};

use crate::species::Form;

use super::{heading, horizontal_turn, CROWN_SCALE};

// Unit icosahedron. Displacing the vertices gives each tuft a different edge
// profile while keeping a small, closed core that reads from the overview.
const P: f32 = 0.525_731_1;
const Q: f32 = 0.850_650_8;
const DIRECTIONS: [[f32; 3]; 12] = [
    [-P, Q, 0.0],
    [P, Q, 0.0],
    [-P, -Q, 0.0],
    [P, -Q, 0.0],
    [0.0, -P, Q],
    [0.0, P, Q],
    [0.0, -P, -Q],
    [0.0, P, -Q],
    [Q, 0.0, -P],
    [Q, 0.0, P],
    [-Q, 0.0, -P],
    [-Q, 0.0, P],
];
const FACES: [[usize; 3]; 20] = [
    [0, 11, 5],
    [0, 5, 1],
    [0, 1, 7],
    [0, 7, 10],
    [0, 10, 11],
    [1, 5, 9],
    [5, 11, 4],
    [11, 10, 2],
    [10, 7, 6],
    [7, 1, 8],
    [3, 9, 4],
    [3, 4, 2],
    [3, 2, 6],
    [3, 6, 8],
    [3, 8, 9],
    [4, 9, 5],
    [2, 4, 11],
    [6, 2, 10],
    [8, 6, 7],
    [9, 8, 1],
];

pub(super) struct Crown<'a> {
    pub form: &'a Form,
    pub height: f32,
}

impl Crown<'_> {
    pub fn tuft(&self, mesh: &mut Mesh, center: Vec3, scale: f32, apex: bool, rng: &mut Rng) {
        let first = mesh.vertex_count();
        let rx = heading(rng);
        let rz = rx.cross(Vec3::Y);
        let tilt = rng.range_f32(-0.52, 0.52);
        let up = (Vec3::Y + rz * tilt).normalize();
        let rz = rx.cross(up);
        let orient = |p: Vec3| rx * p.x + up * p.y + rz * p.z;
        let radii = self.form.cluster * (self.height * scale * rng.range_f32(0.72, 1.18));
        let shade = rng.range_f32(0.89, 1.09);
        let tint = rng.range_f32(-0.09, 0.09);

        // Each tuft has a fuller core and two smaller masses. Keeping their
        // thickness and spacing unequal exposes gaps along the crown edge.
        self.mass(
            mesh,
            center,
            radii * Vec3::new(0.69, 0.73, 0.68),
            orient,
            true,
            rng,
        );
        for side in [-1.0, 1.0] {
            let shift = Vec3::new(
                side * rng.range_f32(0.40, 0.69),
                rng.range_f32(-0.52, 0.38),
                rng.range_f32(-0.48, 0.48),
            );
            let size = rng.range_f32(0.36, 0.60);
            self.mass(
                mesh,
                center + orient(radii * shift) * CROWN_SCALE,
                radii * size,
                orient,
                false,
                rng,
            );
        }

        // Two folded, double-sided sprays extend beyond the solid core.
        // Their silhouette and midrib are geometry with room for light between them.
        let mut direction = heading(rng);
        for _ in 0..2 {
            let offset = rng.range_f32(-0.49, 0.43);
            let length = self.height * rng.range_f32(0.023, 0.042);
            let root = center + direction * radii.x.min(radii.z) * 0.47 + up * radii.y * offset;
            let rise = rng.range_f32(-0.79, 0.34) - self.form.droop * 2.0;
            let reach = (direction + Vec3::Y * rise).normalize() * length;
            let wing = Vec3::Y.cross(direction) * (length * self.form.leaf_aspect);
            let roll = rng.range_f32(-0.75, 0.75);
            let wing = wing + Vec3::Y * (roll * wing.length());
            let fold = reach.cross(wing).normalize() * (wing.length() * 0.34);
            let joint = root + reach * 0.48 - fold;
            let points = [root, joint + wing, root + reach, joint - wing]
                .map(|p| center + (p - center) * CROWN_SCALE);
            self.folded_leaf(mesh, points, tint, shade);
            direction = horizontal_turn(direction);
        }

        // Fit the complete tuft, including the folded leaves, below the planned
        // height. The terminal tuft defines the highest point of the tree.
        let vertices = &mut mesh.vertices[first..];
        let peak = vertices
            .iter()
            .map(|v| v.pos[1])
            .fold(f32::NEG_INFINITY, f32::max);
        let raise = self.height - peak;
        if apex || raise < 0.0 {
            for v in vertices {
                v.pos[1] += raise;
            }
        }
    }

    fn mass(
        &self,
        mesh: &mut Mesh,
        center: Vec3,
        radii: Vec3,
        orient: impl Fn(Vec3) -> Vec3,
        flecked: bool,
        rng: &mut Rng,
    ) {
        let base = mesh.vertex_count() as u32;
        let directions = DIRECTIONS.map(Vec3::from_array);
        let positions =
            directions.map(|p| orient(p * radii) * CROWN_SCALE * rng.range_f32(0.78, 1.18));
        let face_normals = FACES.map(|face| {
            let [a, b, c] = face.map(|i| positions[i]);
            (b - a).cross(c - a).normalize()
        });
        let mut vertex_normals = [Vec3::ZERO; DIRECTIONS.len()];
        for (face, normal) in FACES.into_iter().zip(face_normals) {
            for i in face {
                vertex_normals[i] += normal;
            }
        }
        let shade = rng.range_f32(0.83, 1.13);
        let hue = rng.range_f32(-0.12, 0.11);
        for (offset, normal) in positions.into_iter().zip(vertex_normals) {
            let normal = normal.normalize();
            let fleck = rng.range_f32(0.88, 1.10);
            mesh.vertices.push(Vertex::new(
                center + offset,
                normal,
                self.leaf_color(normal.y, hue, shade * fleck),
            ));
        }

        for (face, normal) in FACES.into_iter().zip(face_normals) {
            let [a, b, c] = face.map(|i| base + i as u32);
            if flecked {
                let [p0, p1, p2] = face.map(|i| positions[i]);
                let bump = radii.min_element() * rng.range_f32(-0.01, 0.11);
                let position = center + (p0 + p1 + p2) / 3.0 + normal * bump;
                let mid = mesh.vertex_count() as u32;
                let fleck = rng.range_f32(0.85, 1.15);
                mesh.vertices.push(Vertex::new(
                    position,
                    normal,
                    self.leaf_color(normal.y, hue, shade * fleck),
                ));
                mesh.indices
                    .extend_from_slice(&[a, b, mid, b, c, mid, c, a, mid]);
            } else {
                mesh.indices.extend_from_slice(&[a, b, c]);
            }
        }
    }

    fn leaf_color(&self, up: f32, hue: f32, shade: f32) -> [f32; 3] {
        let [dark, light] = self.form.greens.map(Vec3::from_array);
        let blend = (0.48 + 0.34 * up + hue).clamp(0.0, 1.0);
        (dark.lerp(light, blend) * shade).to_array()
    }

    fn folded_leaf(
        &self,
        mesh: &mut Mesh,
        [base, left, tip, right]: [Vec3; 4],
        hue: f32,
        shade: f32,
    ) {
        let n0 = (left - base).cross(tip - base).normalize();
        let n1 = (tip - base).cross(right - base).normalize();
        let ridge = (n0 + n1).normalize();
        // The renderer draws both windings. Separate the two skins by a few
        // millimetres so depth selects the side facing the camera.
        let skin = ridge * ((tip - base).length() * 0.009);
        for flip in [1.0, -1.0] {
            let start = mesh.vertex_count() as u32;
            for (p, normal, stripe) in [
                (base, ridge, 0.89),
                (left, n0, 1.04),
                (tip, ridge, 1.08),
                (right, n1, 0.98),
            ] {
                let normal = normal * flip;
                mesh.vertices.push(Vertex::new(
                    p + skin * flip,
                    normal,
                    self.leaf_color(normal.y, hue, shade * stripe),
                ));
            }
            let [a, b, c, d] = [start, start + 1, start + 2, start + 3];
            let triangles = if flip > 0.0 {
                [a, b, c, a, c, d]
            } else {
                [a, c, b, a, d, c]
            };
            mesh.indices.extend_from_slice(&triangles);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::Species;

    #[test]
    fn tuft_normals_face_out_and_undersides_are_darker() {
        let form = Species::Willow.form();
        let crown = Crown {
            form: &form,
            height: 10.0,
        };
        let center = Vec3::new(2.0, 6.0, 4.0);
        for seed in 0..20 {
            let mut mesh = Mesh::new();
            crown.mass(
                &mut mesh,
                center,
                Vec3::new(0.4, 0.8, 0.38),
                |p| p,
                true,
                &mut Rng::new(seed),
            );
            let mut upper = (0.0, 0);
            let mut lower = (0.0, 0);
            for v in &mesh.vertices {
                let normal = Vec3::from_array(v.normal);
                assert!((Vec3::from_array(v.pos) - center).dot(normal) > 0.0);
                if normal.y > 0.5 {
                    upper.0 += v.color[1];
                    upper.1 += 1;
                } else if normal.y < -0.5 {
                    lower.0 += v.color[1];
                    lower.1 += 1;
                }
            }
            assert!(upper.0 / upper.1 as f32 > lower.0 / lower.1 as f32);
        }
    }
}
