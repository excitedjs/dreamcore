//! Grounded, flat-roofed building shells for planned frontage lots.

use dc_geo::Mesh;
use dc_math::Vec3;

use crate::zoning::{BuildingSpec, BuildingStyle, FOUNDATION_DEPTH};

/// Build a mesh in the coordinate space of `specs` (survey metres for the
/// output of `plan_town`). The body extends below the pad to meet the terrain.
pub fn build_town_mesh(specs: &[BuildingSpec]) -> Mesh {
    let mut mesh = Mesh::with_capacity(specs.len() * 48, specs.len() * 72);
    for spec in specs {
        let (slab_height, roof_factor) = match spec.style {
            BuildingStyle::PlasterResidential => (0.20, 0.83),
            BuildingStyle::BrickResidential => (0.22, 0.76),
            BuildingStyle::ConcreteCommercial => (0.26, 1.08),
        };
        let roof_bottom = spec.height - slab_height;
        let rotation = spec.rotation_y.sin_cos();
        let roof_tone = spec.tone.map(|channel| (channel * roof_factor).min(1.0));
        append_box(
            &mut mesh,
            spec,
            rotation,
            [-FOUNDATION_DEPTH, roof_bottom],
            spec.tone,
        );
        append_box(
            &mut mesh,
            spec,
            rotation,
            [roof_bottom, spec.height],
            roof_tone,
        );
    }
    mesh
}

fn append_box(
    mesh: &mut Mesh,
    spec: &BuildingSpec,
    rotation: (f64, f64),
    [bottom, top]: [f64; 2],
    tone: [f32; 3],
) {
    let first = mesh.vertex_count();
    mesh.add_box(Vec3::ZERO, Vec3::ONE, tone);
    for vertex in &mut mesh.vertices[first..] {
        let [x, y, z] = vertex.pos.map(f64::from);
        let [x, z] = rotate_y(x * spec.width * 0.5, z * spec.depth * 0.5, rotation);
        vertex.pos = [
            (spec.center[0] + x) as f32,
            (spec.center[1] + if y < 0.0 { bottom } else { top }) as f32,
            (spec.center[2] + z) as f32,
        ];
        let [nx, ny, nz] = vertex.normal;
        let [nx, nz] = rotate_y(f64::from(nx), f64::from(nz), rotation);
        vertex.normal = [nx as f32, ny, nz as f32];
    }
}

fn rotate_y(x: f64, z: f64, (sin, cos): (f64, f64)) -> [f64; 2] {
    [x * cos + z * sin, z * cos - x * sin]
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::frame::Frame;
    use std::f64::consts::{FRAC_PI_2, FRAC_PI_4};

    fn spec(rotation_y: f64) -> BuildingSpec {
        BuildingSpec {
            center: [24.0, 8.0, -33.0],
            rotation_y,
            width: 6.0,
            depth: 10.0,
            height: 9.0,
            floors: 3,
            style: BuildingStyle::BrickResidential,
            tone: [0.61, 0.40, 0.31],
        }
    }

    #[test]
    fn mesh_is_deterministic_grounded_and_has_valid_indices() {
        let specs = [spec(0.0), spec(FRAC_PI_4)];
        let mesh = build_town_mesh(&specs);
        let repeat = build_town_mesh(&specs);
        assert_eq!(mesh.vertices, repeat.vertices);
        assert_eq!(mesh.indices, repeat.indices);
        assert_eq!(mesh.vertex_count(), 96);
        assert_eq!(mesh.index_count(), 144);
        assert!(mesh
            .indices
            .iter()
            .all(|&index| (index as usize) < mesh.vertex_count()));
        for tri in mesh.indices.chunks_exact(3) {
            let a = &mesh.vertices[tri[0] as usize];
            let b = &mesh.vertices[tri[1] as usize];
            let c = &mesh.vertices[tri[2] as usize];
            let ab = Vec3::from_array(b.pos) - Vec3::from_array(a.pos);
            let ac = Vec3::from_array(c.pos) - Vec3::from_array(a.pos);
            assert!(ab.cross(ac).dot(Vec3::from_array(a.normal)) > 0.0);
        }
        assert!(mesh.vertices.iter().any(|vertex| vertex.pos[1] < 7.0));
        let top = mesh
            .vertices
            .iter()
            .find(|vertex| vertex.pos[1] == 17.0)
            .unwrap();
        assert_ne!(top.color, specs[0].tone);
    }

    #[test]
    fn rotation_applies_to_corners_and_normals_and_matches_the_frame() {
        let spec = spec(FRAC_PI_4);
        let mesh = build_town_mesh(&[spec]);
        let s = std::f32::consts::FRAC_1_SQRT_2;
        let front_normal = Vec3::new(s, 0.0, s);
        let front_corner = Vec3::new(
            24.0 + 8.0 * s,
            (8.0 - FOUNDATION_DEPTH) as f32,
            -33.0 + 2.0 * s,
        );
        assert!(mesh.vertices.iter().any(|vertex| {
            Vec3::from_array(vertex.normal).distance(front_normal) < 1e-6
                && Vec3::from_array(vertex.pos).distance(front_corner) < 1e-5
        }));
        for turn in 0..4 {
            let frame = Frame::from_ticks(1024, -1024, turn);
            let (x, z) = frame.vec_to_display(0, 1);
            let [dx, dz] = rotate_y(0.0, 1.0, (f64::from(turn) * FRAC_PI_2).sin_cos());
            assert!((dx - x as f64).abs() < 1e-12 && (dz - z as f64).abs() < 1e-12);
        }
    }
}
