mod foliage;
mod wood;

use dc_geo::Mesh;
use dc_math::{Rng, Vec3};

use crate::TreeSpec;
use foliage::Crown;
use wood::{wood_tube, Ring, DECAGON, HEXAGON, PENTAGON};

const WHITEWASH: [f32; 3] = [0.76, 0.74, 0.66];
// Compact street crowns around the stem, including inclined leaf clusters.
const CROWN_REACH: f32 = 0.80;
const CROWN_SCALE: Vec3 = Vec3::new(CROWN_REACH, 1.0, CROWN_REACH);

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
    let first_vertex = mesh.vertex_count();
    let form = spec.species.form();
    let mut rng = Rng::new(spec.seed);
    // dc-app's trunk collider uses this first draw and the root-flare ratio.
    let radius = h * form.trunk_radius * rng.range_f32(0.88, 1.12);
    let lean = heading(&mut rng) * (h * form.lean * rng.range_f32(0.67, 1.25));
    let crook = heading(&mut rng) * (h * form.lean * rng.range_f32(0.85, 1.5));
    let trunk = |t: f32| {
        let progress = t.max(0.0);
        Vec3::Y * (t * h)
            + lean * progress.powi(2)
            + crook * (2.3 * progress.powi(2) * (0.78 - progress))
    };
    let bark = tint(form.bark, rng.range_f32(0.88, 1.10));
    let lime = tint(WHITEWASH, rng.range_f32(0.91, 1.07));
    let lime_top = (rng.range_f32(0.88, 1.15) / h).min(0.25);
    let leader = 1.0 - 0.69 * form.cluster.y;
    let paint_edge = Ring {
        center: trunk(lime_top),
        radius: 0.89 * radius,
        tone: 0.99,
        rim_wave: (h * 0.009).min(0.055),
    };
    let washed = [
        Ring {
            tone: 0.81,
            ..Ring::new(trunk(-(0.14 / h).min(0.05)), 1.35 * radius)
        },
        Ring {
            tone: 0.93,
            ..Ring::new(trunk((0.055 / h).min(0.02)), 1.23 * radius)
        },
        Ring::new(trunk((0.25 / h).min(0.07)), 1.04 * radius),
        paint_edge,
    ];
    let bole = [
        paint_edge,
        Ring {
            tone: 0.91,
            ..Ring::new(trunk(lime_top + (0.39 - lime_top) * 0.60), 0.82 * radius)
        },
        Ring {
            tone: 1.04,
            ..Ring::new(trunk(0.45), 0.68 * radius)
        },
        Ring::new(trunk(0.65), 0.38 * radius),
        Ring::new(trunk(leader), 0.079 * radius),
    ];
    wood_tube(mesh, &washed, &DECAGON, Vec3::Y, lime);
    wood_tube(mesh, &bole, &DECAGON, Vec3::Y, bark);

    let crown = Crown {
        form: &form,
        height: h,
    };
    let mut direction = heading(&mut rng);
    for i in 0..form.branches {
        let rank = i as f32 / (form.branches - 1) as f32;
        let side = Vec3::Y.cross(direction);
        let outward = (direction + side * rng.range_f32(-0.28, 0.28)).normalize();
        let joint = trunk(lerp(form.branch_joints, rank) + rng.range_f32(-0.016, 0.016));
        let tip_t = lerp(form.branch_tips, rank) + rng.range_f32(-0.037, 0.038);
        let reach = h * CROWN_REACH * lerp(form.reach, rank) * rng.range_f32(0.83, 1.15);
        let tip = trunk(tip_t) + outward * reach;
        let branch_r = radius * (0.54 - 0.24 * rank);
        let rings = scaffold(joint, tip, outward * reach, branch_r, h, &mut rng);
        wood_tube(mesh, &rings, &HEXAGON, (tip - joint).normalize(), bark);

        let shoulder = rings[1].center;
        let elbow = rings[2].center;
        let flip = if rng.next_u64() & 1 == 0 { 1.0 } else { -1.0 };
        let side = Vec3::Y.cross(outward) * flip;
        for (sign, fork_root) in [(-1.0, shoulder.lerp(elbow, 0.6)), (1.0, elbow)] {
            let fan = sign * h * CROWN_REACH * form.fork_spread * rng.range_f32(0.75, 1.23);
            let dip = form.droop * rng.range_f32(0.67, 1.08);
            let fork_tip = fork_root.lerp(tip, rng.range_f32(0.38, 0.59))
                + side * fan
                + outward * (rng.range_f32(-0.029, 0.031) * h * CROWN_REACH)
                + Vec3::Y * h * (rng.range_f32(0.012, 0.051) - dip);
            twig(
                mesh,
                fork_root,
                fork_tip,
                branch_r * 0.35,
                form.droop * h * 0.30,
                bark,
            );
            crown.tuft(mesh, fork_tip, rng.range_f32(0.72, 1.10), false, &mut rng);
        }
        crown.tuft(mesh, tip, rng.range_f32(0.84, 1.13), false, &mut rng);
        let inner = elbow.lerp(tip, 0.42)
            + (side * (rng.range_f32(-0.047, 0.047) * CROWN_REACH) + Vec3::Y * 0.038) * h;
        crown.tuft(mesh, inner, 0.74, false, &mut rng);
        direction = horizontal_turn(direction);
    }

    // Two smaller sprays off the leader bridge the side branches and the apex.
    let mut aim = heading(&mut rng);
    for t in [0.73, 0.78] {
        let start = trunk(t - 0.056);
        let end = trunk(t + rng.range_f32(0.044, 0.084))
            + aim * (h * CROWN_REACH * form.fork_spread * rng.range_f32(0.65, 1.02));
        twig(mesh, start, end, radius * 0.20, 0.03 * h, bark);
        crown.tuft(mesh, end, 0.89, false, &mut rng);
        aim = horizontal_turn(aim);
    }
    crown.tuft(mesh, trunk(leader), 1.02, true, &mut rng);

    // Keep the normal calculation local and add the world origin at the mesh boundary.
    for vertex in &mut mesh.vertices[first_vertex..] {
        let [x, y, z] = vertex.pos;
        vertex.pos = [
            (spec.x + f64::from(x)) as f32,
            (spec.y + f64::from(y)) as f32,
            (spec.z + f64::from(z)) as f32,
        ];
    }
}

fn scaffold(joint: Vec3, tip: Vec3, reach: Vec3, radius: f32, h: f32, rng: &mut Rng) -> [Ring; 4] {
    let sweep = Vec3::Y.cross(reach) * rng.range_f32(-0.16, 0.16);
    let shoulder = joint.lerp(tip, 0.33) + reach * 0.078 + sweep * 0.85 - Vec3::Y * (0.020 * h);
    let elbow = joint.lerp(tip, 0.66) + reach * 0.072 + sweep - Vec3::Y * (0.018 * h);
    [
        Ring::new(joint, radius),
        Ring::new(shoulder, 0.78 * radius),
        Ring::new(elbow, 0.45 * radius),
        Ring::new(tip, 0.065 * radius),
    ]
}

fn twig(mesh: &mut Mesh, start: Vec3, end: Vec3, radius: f32, arch: f32, bark: [f32; 3]) {
    let delta = end - start;
    let axis = delta.normalize();
    let lift = Vec3::Y - axis * axis.y;
    let bend = start.lerp(end, 0.53) + lift * arch.min(0.32 * delta.length());
    let rings = [
        Ring::new(start, radius),
        Ring::new(bend, 0.54 * radius),
        Ring::new(end, 0.056 * radius),
    ];
    wood_tube(mesh, &rings, &PENTAGON, axis, bark);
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

fn horizontal_turn(direction: Vec3) -> Vec3 {
    // The golden angle separates successive branches around the trunk.
    direction * -0.737_368_9 + Vec3::Y.cross(direction) * 0.675_490_3
}

fn lerp([start, end]: [f32; 2], t: f32) -> f32 {
    start + (end - start) * t
}

fn tint(color: [f32; 3], factor: f32) -> [f32; 3] {
    color.map(|channel| channel * factor)
}
