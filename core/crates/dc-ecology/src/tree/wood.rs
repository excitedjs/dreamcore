use dc_geo::{Mesh, Vertex};
use dc_math::Vec3;

pub(super) const PENTAGON: [[f32; 2]; 5] = [
    [1.0, 0.0],
    [0.309_017, 0.951_056_54],
    [-0.809_017, 0.587_785_24],
    [-0.809_017, -0.587_785_24],
    [0.309_017, -0.951_056_54],
];
pub(super) const HEXAGON: [[f32; 2]; 6] = [
    [1.0, 0.0],
    [0.5, 0.866_025_4],
    [-0.5, 0.866_025_4],
    [-1.0, 0.0],
    [-0.5, -0.866_025_4],
    [0.5, -0.866_025_4],
];
pub(super) const DECAGON: [[f32; 2]; 10] = [
    [1.0, 0.0],
    [0.809_017, 0.587_785_24],
    [0.309_017, 0.951_056_54],
    [-0.309_017, 0.951_056_54],
    [-0.809_017, 0.587_785_24],
    [-1.0, 0.0],
    [-0.809_017, -0.587_785_24],
    [-0.309_017, -0.951_056_54],
    [0.309_017, -0.951_056_54],
    [0.809_017, -0.587_785_24],
];

#[derive(Clone, Copy)]
pub(super) struct Ring {
    pub center: Vec3,
    pub radius: f32,
    pub tone: f32,
    pub rim_wave: f32,
}

impl Ring {
    pub fn new(center: Vec3, radius: f32) -> Self {
        Self {
            center,
            radius,
            tone: 1.0,
            rim_wave: 0.0,
        }
    }

    fn point(self, [u, v]: [f32; 2], u_axis: Vec3, v_axis: Vec3) -> Vec3 {
        // Narrow flutes along the wood and a slightly irregular paint edge.
        // The ring's nominal radius still bounds the footprint.
        let radius = self.radius * (0.96 + 0.026 * (4.0 * u * u - 3.0) * u + 0.014 * v);
        let y = self.rim_wave * ((4.0 * u * u - 3.0) * u + 0.48 * u * v);
        self.center + (u_axis * u + v_axis * v) * radius + Vec3::Y * y
    }
}

/// Tapered tube with shared rings along its bends, and normals from the local
/// around- and along-tube tangents. Both ends terminate inside wood or foliage.
pub(super) fn wood_tube<const N: usize>(
    mesh: &mut Mesh,
    rings: &[Ring],
    profile: &[[f32; 2]; N],
    axis: Vec3,
    color: [f32; 3],
) {
    let reference = if axis.x.abs() < 0.95 {
        Vec3::X
    } else {
        Vec3::Z
    };
    let u_axis = axis.cross(reference).normalize();
    let v_axis = axis.cross(u_axis);
    let point = |ring: Ring, i| ring.point(profile[i], u_axis, v_axis);
    let base = mesh.vertex_count() as u32;
    for (j, &ring) in rings.iter().enumerate() {
        let prev_ring = rings[j.saturating_sub(1)];
        let next_ring = rings[(j + 1).min(rings.len() - 1)];
        for (i, &[u, v]) in profile.iter().enumerate() {
            let next = (i + 1) % N;
            let prev = (i + N - 1) % N;
            let around = point(ring, next) - point(ring, prev);
            let along = point(next_ring, i) - point(prev_ring, i);
            let normal = around.cross(along).normalize();
            let grain = 0.99 + 0.075 * (4.0 * u * u - 3.0) * u - 0.046 * v;
            mesh.vertices.push(Vertex::new(
                point(ring, i),
                normal,
                color.map(|c| c * grain * ring.tone),
            ));
            if j > 0 {
                let a = base + ((j - 1) * N + i) as u32;
                let b = base + ((j - 1) * N + next) as u32;
                let n = N as u32;
                mesh.indices
                    .extend_from_slice(&[a, b, a + n, b, b + n, a + n]);
            }
        }
    }
}
