//! dc-geo: data-oriented CPU geometry construction.
//!
//! Meshes are stored as an interleaved, `#[repr(C)]` vertex stream plus a
//! u32 index buffer. The layout is directly uploadable to WebGL2 and can be
//! viewed as bytes for zero-copy transfer into WASM memory.

use bytemuck::{Pod, Zeroable};
use dc_math::Vec3;
use serde::{Deserialize, Serialize};

/// Interleaved vertex: position(3) + normal(3) + color(3) = 36 bytes.
/// Colors are nonnegative. The sign bit of red tags water in the GPU stream.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable, Serialize, Deserialize)]
pub struct Vertex {
    pub pos: [f32; 3],
    pub normal: [f32; 3],
    pub color: [f32; 3],
}

impl Vertex {
    pub const STRIDE: usize = std::mem::size_of::<Vertex>();

    pub fn new(pos: Vec3, normal: Vec3, color: [f32; 3]) -> Self {
        Self { pos: pos.to_array(), normal: normal.to_array(), color }
    }

    pub fn with_water(mut self) -> Self {
        self.color[0] = -self.color[0].abs();
        self
    }

    pub fn is_water(&self) -> bool {
        self.color[0].is_sign_negative()
    }
}

/// A built triangle mesh ready for GPU upload.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct Mesh {
    pub vertices: Vec<Vertex>,
    pub indices: Vec<u32>,
}

impl Mesh {
    pub fn new() -> Self {
        Self { vertices: Vec::new(), indices: Vec::new() }
    }

    pub fn with_capacity(v: usize, i: usize) -> Self {
        Self { vertices: Vec::with_capacity(v), indices: Vec::with_capacity(i) }
    }

    #[inline]
    pub fn vertex_count(&self) -> usize {
        self.vertices.len()
    }

    #[inline]
    pub fn index_count(&self) -> usize {
        self.indices.len()
    }

    /// Vertex bytes for `bufferData`.
    #[inline]
    pub fn vertex_bytes(&self) -> &[u8] {
        bytemuck::cast_slice(&self.vertices)
    }

    /// Index bytes for `bufferData`.
    #[inline]
    pub fn index_bytes(&self) -> &[u8] {
        bytemuck::cast_slice(&self.indices)
    }

    #[allow(dead_code)]
    fn push(&mut self, v: Vertex) -> u32 {
        let id = self.vertices.len() as u32;
        self.vertices.push(v);
        id
    }

    /// Append an axis-aligned box with flat face normals.
    /// `center` is the box centre, `half` the half extents.
    pub fn add_box(&mut self, center: Vec3, half: Vec3, color: [f32; 3]) {
        let (cx, cy, cz) = (center.x, center.y, center.z);
        let (hx, hy, hz) = (half.x, half.y, half.z);

        // Each face: 4 corners (counter-clockwise when viewed from outside),
        // normal, and two triangles.
        let faces: [([[f32; 3]; 4], [f32; 3]); 6] = [
            // +X
            ([[cx + hx, cy - hy, cz - hz], [cx + hx, cy + hy, cz - hz],
              [cx + hx, cy + hy, cz + hz], [cx + hx, cy - hy, cz + hz]], [1.0, 0.0, 0.0]),
            // -X
            ([[cx - hx, cy - hy, cz + hz], [cx - hx, cy + hy, cz + hz],
              [cx - hx, cy + hy, cz - hz], [cx - hx, cy - hy, cz - hz]], [-1.0, 0.0, 0.0]),
            // +Y (top)
            ([[cx - hx, cy + hy, cz + hz], [cx + hx, cy + hy, cz + hz],
              [cx + hx, cy + hy, cz - hz], [cx - hx, cy + hy, cz - hz]], [0.0, 1.0, 0.0]),
            // -Y (bottom)
            ([[cx - hx, cy - hy, cz - hz], [cx + hx, cy - hy, cz - hz],
              [cx + hx, cy - hy, cz + hz], [cx - hx, cy - hy, cz + hz]], [0.0, -1.0, 0.0]),
            // +Z
            ([[cx - hx, cy - hy, cz + hz], [cx + hx, cy - hy, cz + hz],
              [cx + hx, cy + hy, cz + hz], [cx - hx, cy + hy, cz + hz]], [0.0, 0.0, 1.0]),
            // -Z
            ([[cx + hx, cy - hy, cz - hz], [cx - hx, cy - hy, cz - hz],
              [cx - hx, cy + hy, cz - hz], [cx + hx, cy + hy, cz - hz]], [0.0, 0.0, -1.0]),
        ];

        for (corners, normal) in faces {
            let base = self.vertices.len() as u32;
            for p in corners {
                self.vertices.push(Vertex { pos: p, normal, color });
            }
            self.indices.extend_from_slice(&[base, base + 1, base + 2, base, base + 2, base + 3]);
        }
    }

    /// Append a heightfield grid. `heights` is row-major `(nx+1)*(nz+1)`
    /// indexed `iz*(nx+1)+ix`. `color_fn(x,z,h)` colours each vertex.
    pub fn add_heightfield<F>(
        &mut self,
        origin: Vec3,
        size_x: f32,
        size_z: f32,
        nx: u32,
        nz: u32,
        heights: &[f32],
        mut color_fn: F,
    ) where
        F: FnMut(f32, f32, f32) -> [f32; 3],
    {
        let row = nx + 1;
        assert_eq!(heights.len(), (row * (nz + 1)) as usize);

        let at = |ix: u32, iz: u32| heights[(iz * row + ix) as usize];
        let step_x = size_x / nx as f32;
        let step_z = size_z / nz as f32;

        let base = self.vertices.len() as u32;
        for iz in 0..=nz {
            for ix in 0..=nx {
                let x = origin.x + ix as f32 * step_x;
                let z = origin.z + iz as f32 * step_z;
                let h = at(ix, iz) + origin.y;

                // Central-difference normal from the height field.
                let h_l = at(ix.saturating_sub(1), iz);
                let h_r = at((ix + 1).min(nx), iz);
                let h_d = at(ix, iz.saturating_sub(1));
                let h_u = at(ix, (iz + 1).min(nz));
                let dhdx = (h_r - h_l) / (2.0 * step_x);
                let dhdz = (h_u - h_d) / (2.0 * step_z);
                let n = Vec3::new(-dhdx, 1.0, -dhdz).normalize();

                let color = color_fn(x, z, h);
                self.vertices.push(Vertex::new(Vec3::new(x, h, z), n, color));
            }
        }

        for iz in 0..nz {
            for ix in 0..nx {
                let a = base + iz * row + ix;
                let b = a + 1;
                let c = a + row;
                let d = c + 1;
                // Winding chosen for +Y facing.
                self.indices.extend_from_slice(&[a, c, b, b, c, d]);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn water_tag_preserves_color_magnitudes_and_vertex_stride() {
        let vertex = Vertex::new(Vec3::ZERO, Vec3::Y, [0.0, 0.34, 0.50]);
        let water = vertex.with_water();
        assert!(!vertex.is_water());
        assert!(water.is_water());
        assert_eq!(water.color.map(f32::abs), vertex.color);
        assert_eq!(Vertex::STRIDE, 36);
    }

    #[test]
    fn box_has_24_verts_36_indices() {
        let mut m = Mesh::new();
        m.add_box(Vec3::ZERO, Vec3::ONE, [1.0, 0.0, 0.0]);
        assert_eq!(m.vertex_count(), 24);
        assert_eq!(m.index_count(), 36);
    }

    #[test]
    fn heightfield_indices() {
        let mut m = Mesh::new();
        let h = vec![0.0; 4];
        m.add_heightfield(Vec3::ZERO, 2.0, 2.0, 1, 1, &h, |_, _, _| [0.2; 3]);
        assert_eq!(m.vertex_count(), 4);
        assert_eq!(m.index_count(), 6);
    }
}
