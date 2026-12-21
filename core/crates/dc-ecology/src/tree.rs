use dc_geo::{Mesh, Vertex};
use dc_math::{Rng, Vec3};

use crate::TreeSpec;

const WHITEWASH: [f32; 3] = [0.78, 0.76, 0.69];
const SIN_60: f32 = 0.866_025_4;
const HEXAGON: [[f32; 2]; 6] = [
    [1.0, 0.0],
    [0.5, SIN_60],
    [-0.5, SIN_60],
    [-1.0, 0.0],
    [-0.5, -SIN_60],
    [0.5, -SIN_60],
];

/// Build a whitewashed street tree in the coordinate frame of `spec`.
/// Prefer a local origin before building at large survey coordinates.
pub fn build_tree(spec: TreeSpec) -> Mesh {
    let mut mesh = Mesh::new();
    append_tree(&mut mesh, spec);
    mesh
}

/// Build all trees into one mesh with indices relative to the combined buffer.
pub fn build_forest(specs: &[TreeSpec]) -> Mesh {
    let mut mesh = Mesh::new();
    for &spec in specs {
        append_tree(&mut mesh, spec);
    }
    mesh
}

fn append_tree(mesh: &mut Mesh, spec: TreeSpec) {
    let h = spec.height as f32;
    if !h.is_finite() || h <= 0.0 || ![spec.x, spec.y, spec.z].iter().all(|p| p.is_finite()) {
        return;
    }
    let first_vertex = mesh.vertices.len();
    let form = spec.species.form();
    let mut rng = Rng::new(spec.seed);
    let r = h * form.trunk_radius * rng.range_f32(0.88, 1.12);
    let lean = heading(&mut rng) * (h * form.lean * rng.range_f32(0.62, 1.31));
    let trunk = |t: f32| Vec3::Y * (t * h) + lean * (t.max(0.0) * t.max(0.0));
    let bark = tint(form.bark, rng.range_f32(0.89, 1.09));
    let lime = tint(WHITEWASH, rng.range_f32(0.92, 1.05));
    let lime_top = (rng.range_f32(0.88, 1.15) / h).min(0.25);
    let crown_top = 1.0 - form.lobe.y;
    let rings = [
        Ring::new(trunk(-(0.14 / h).min(0.05)), 1.35 * r),
        Ring::new(trunk((0.16 / h).min(0.07)), 1.05 * r),
        Ring::new(trunk(lime_top), 0.92 * r),
        Ring::new(trunk(0.48), 0.65 * r),
        Ring::new(trunk(crown_top), 0.10 * r),
    ];
    for (i, pair) in rings.windows(2).enumerate() {
        wood_segment(
            mesh,
            pair[0],
            pair[1],
            Vec3::Y,
            if i < 2 { lime } else { bark },
        );
    }

    let mut direction = heading(&mut rng);
    for i in 0..form.branches {
        let rank = i as f32 / (form.branches - 1) as f32;
        let side = Vec3::Y.cross(direction);
        let outward = (direction + side * rng.range_f32(-0.16, 0.16)).normalize();
        let joint = trunk(lerp(form.branch_joints, rank));
        let tip_t = lerp(form.branch_tips, rank) + rng.range_f32(-0.025, 0.025);
        let reach = h * lerp(form.reach, rank) * rng.range_f32(0.88, 1.12);
        let tip = trunk(tip_t) + outward * reach;
        let elbow = joint.lerp(tip, 0.52) + outward * (reach * 0.09);
        let branch_r = r * (0.52 - 0.20 * rank);
        let axis = (tip - joint).normalize();
        let bend = Ring::new(elbow, 0.45 * branch_r);
        wood_segment(mesh, Ring::new(joint, branch_r), bend, axis, bark);
        wood_segment(mesh, bend, Ring::new(tip, 0.10 * branch_r), axis, bark);

        let lobe = form.lobe * (h * rng.range_f32(0.9, 1.08));
        let center = tip + Vec3::Y * (0.16 * lobe.y);
        leaf_blob(
            mesh,
            below_top(center, lobe.y, h),
            lobe,
            outward,
            form.greens,
            &mut rng,
        );

        let satellite = center + outward * (0.66 * lobe.x) + side * (0.50 * lobe.z)
            - Vec3::Y * (form.droop * h);
        let small_lobe = lobe * Vec3::new(0.78, 0.88, 0.74);
        leaf_blob(
            mesh,
            below_top(satellite, small_lobe.y, h),
            small_lobe,
            outward,
            form.greens,
            &mut rng,
        );

        // The golden angle keeps successive branches out of one another's light.
        direction = direction * -0.737_368_9 + side * 0.675_490_3;
    }

    let leader_heading = heading(&mut rng);
    leaf_blob(
        mesh,
        trunk(crown_top),
        form.lobe * h,
        leader_heading,
        form.greens,
        &mut rng,
    );

    // Keep the geometry local through normal calculation and round to the mesh
    // representation only after adding the origin.
    for vertex in &mut mesh.vertices[first_vertex..] {
        let [x, y, z] = vertex.pos;
        vertex.pos = [
            (spec.x + f64::from(x)) as f32,
            (spec.y + f64::from(y)) as f32,
            (spec.z + f64::from(z)) as f32,
        ];
    }
}

#[derive(Clone, Copy)]
struct Ring {
    center: Vec3,
    radius: f32,
}

impl Ring {
    fn new(center: Vec3, radius: f32) -> Self {
        Self { center, radius }
    }
}

/// Append a tapered tube. Adjacent segments use the same ring plane so their
/// positions meet at bends and at the edge of the paint band.
fn wood_segment(mesh: &mut Mesh, start: Ring, end: Ring, axis: Vec3, color: [f32; 3]) {
    let side = axis.cross(Vec3::X).normalize();
    let across = axis.cross(side);
    let delta = end.center - start.center;
    let taper = end.radius - start.radius;
    let base = mesh.vertex_count() as u32;
    for [u, v] in HEXAGON {
        let radial = side * u + across * v;
        let tangent = across * u - side * v;
        let normal = tangent.cross(delta + radial * taper).normalize();
        let tone = tint(color, 1.0 + 0.066 * u - 0.036 * v);
        mesh.vertices.push(Vertex::new(
            start.center + radial * start.radius,
            normal,
            tone,
        ));
        mesh.vertices
            .push(Vertex::new(end.center + radial * end.radius, normal, tone));
    }
    for i in 0..HEXAGON.len() as u32 {
        let a = base + 2 * i;
        let b = base + 2 * ((i + 1) % HEXAGON.len() as u32);
        mesh.indices
            .extend_from_slice(&[a, b, a + 1, b, b + 1, a + 1]);
    }
}

/// A closed lobe with staggered hexagonal rings and flat triangular facets.
fn leaf_blob(
    mesh: &mut Mesh,
    center: Vec3,
    radii: Vec3,
    outward: Vec3,
    greens: [[f32; 3]; 2],
    rng: &mut Rng,
) {
    let right = outward * radii.x;
    let across = Vec3::Y.cross(outward) * radii.z;
    let vertical = Vec3::Y * radii.y;
    let lower = HEXAGON.map(|[u, v]| {
        center - vertical * 0.43 + (right * u + across * v) * rng.range_f32(0.82, 1.04)
    });
    let upper = HEXAGON.map(|[u, v]| {
        let x = u * SIN_60 - v * 0.5;
        let z = u * 0.5 + v * SIN_60;
        center + vertical * 0.38 + (right * x + across * z) * rng.range_f32(0.88, 1.08)
    });

    for i in 0..HEXAGON.len() {
        let j = (i + 1) % HEXAGON.len();
        for points in [
            [center - vertical, lower[j], lower[i]],
            [lower[i], lower[j], upper[i]],
            [lower[j], upper[j], upper[i]],
            [upper[i], upper[j], center + vertical],
        ] {
            let [a, b, c] = points;
            let normal = (b - a).cross(c - a).normalize();
            let tone = (0.45 + 0.35 * normal.y + rng.range_f32(-0.09, 0.09)).clamp(0.0, 1.0);
            let color = Vec3::from_array(greens[0]).lerp(Vec3::from_array(greens[1]), tone);
            let base = mesh.vertex_count() as u32;
            mesh.vertices
                .extend(points.map(|p| Vertex::new(p, normal, color.to_array())));
            mesh.indices.extend_from_slice(&[base, base + 1, base + 2]);
        }
    }
}

fn below_top(mut center: Vec3, radius_y: f32, height: f32) -> Vec3 {
    center.y = center.y.min(height - radius_y);
    center
}

fn heading(rng: &mut Rng) -> Vec3 {
    let t = rng.range_f32(-1.0, 1.0);
    match rng.next_u64() & 3 {
        0 => Vec3::new(1.0, 0.0, t),
        1 => Vec3::new(t, 0.0, 1.0),
        2 => Vec3::new(-1.0, 0.0, t),
        _ => Vec3::new(t, 0.0, -1.0),
    }
    .normalize()
}

fn lerp([start, end]: [f32; 2], t: f32) -> f32 {
    start + (end - start) * t
}

fn tint(color: [f32; 3], factor: f32) -> [f32; 3] {
    color.map(|channel| channel * factor)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn crown_facet_normals_face_away_from_lobe_center() {
        let mut mesh = Mesh::new();
        let center = Vec3::new(2.0, 6.0, 4.0);
        for seed in 0..20 {
            leaf_blob(
                &mut mesh,
                center,
                Vec3::new(1.3, 0.9, 0.8),
                Vec3::X,
                [[0.19, 0.30, 0.12], [0.42, 0.52, 0.23]],
                &mut Rng::new(seed),
            );
        }
        for v in mesh.vertices {
            assert!((Vec3::from_array(v.pos) - center).dot(Vec3::from_array(v.normal)) > 0.0);
        }
    }
}
