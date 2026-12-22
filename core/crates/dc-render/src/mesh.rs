use dc_geo::{Mesh, Vertex};
use dc_math::Vec3;
use wasm_bindgen::JsValue;
use web_sys::{WebGl2RenderingContext as Gl, WebGlBuffer, WebGlVertexArrayObject};

/// A GPU-resident indexed mesh for the WebGL context that uploaded it.
pub struct MeshGpu {
    gl: Gl,
    vao: WebGlVertexArrayObject,
    vbo: WebGlBuffer,
    ibo: WebGlBuffer,
    index_count: i32,
    bounds: (Vec3, Vec3),
}

impl MeshGpu {
    pub(crate) fn upload(gl: &Gl, mesh: &Mesh) -> Result<Self, JsValue> {
        let (index_count, bounds) = mesh_metadata(mesh)?;
        let vao = gl
            .create_vertex_array()
            .ok_or_else(|| JsValue::from_str("mesh upload: could not create vertex array"))?;
        let Some(vbo) = gl.create_buffer() else {
            gl.delete_vertex_array(Some(&vao));
            return Err(JsValue::from_str(
                "mesh upload: could not create vertex buffer",
            ));
        };
        let Some(ibo) = gl.create_buffer() else {
            gl.delete_buffer(Some(&vbo));
            gl.delete_vertex_array(Some(&vao));
            return Err(JsValue::from_str(
                "mesh upload: could not create index buffer",
            ));
        };

        gl.bind_vertex_array(Some(&vao));
        gl.bind_buffer(Gl::ARRAY_BUFFER, Some(&vbo));
        gl.buffer_data_with_u8_array(Gl::ARRAY_BUFFER, mesh.vertex_bytes(), Gl::STATIC_DRAW);

        let stride = Vertex::STRIDE as i32;
        let attributes = [
            (0, std::mem::offset_of!(Vertex, pos)),
            (1, std::mem::offset_of!(Vertex, normal)),
            (2, std::mem::offset_of!(Vertex, color)),
        ];
        for (index, offset) in attributes {
            gl.enable_vertex_attrib_array(index);
            gl.vertex_attrib_pointer_with_i32(index, 3, Gl::FLOAT, false, stride, offset as i32);
        }

        gl.bind_buffer(Gl::ELEMENT_ARRAY_BUFFER, Some(&ibo));
        gl.buffer_data_with_u8_array(
            Gl::ELEMENT_ARRAY_BUFFER,
            mesh.index_bytes(),
            Gl::STATIC_DRAW,
        );
        gl.bind_vertex_array(None);
        gl.bind_buffer(Gl::ARRAY_BUFFER, None);

        Ok(Self {
            gl: gl.clone(),
            vao,
            vbo,
            ibo,
            index_count,
            bounds,
        })
    }

    /// Upload new contents into this mesh's existing vertex and index buffers.
    pub fn replace(&mut self, mesh: &Mesh) -> Result<(), JsValue> {
        let (index_count, bounds) = mesh_metadata(mesh)?;
        let gl = &self.gl;
        gl.bind_vertex_array(Some(&self.vao));
        gl.bind_buffer(Gl::ARRAY_BUFFER, Some(&self.vbo));
        gl.buffer_data_with_u8_array(Gl::ARRAY_BUFFER, mesh.vertex_bytes(), Gl::DYNAMIC_DRAW);
        gl.bind_buffer(Gl::ELEMENT_ARRAY_BUFFER, Some(&self.ibo));
        gl.buffer_data_with_u8_array(
            Gl::ELEMENT_ARRAY_BUFFER,
            mesh.index_bytes(),
            Gl::DYNAMIC_DRAW,
        );
        gl.bind_vertex_array(None);
        gl.bind_buffer(Gl::ARRAY_BUFFER, None);
        self.index_count = index_count;
        self.bounds = bounds;
        Ok(())
    }

    pub(crate) fn bounds(&self) -> (Vec3, Vec3) {
        self.bounds
    }

    pub(crate) fn draw(&self, gl: &Gl) {
        gl.bind_vertex_array(Some(&self.vao));
        gl.draw_elements_with_i32(Gl::TRIANGLES, self.index_count, Gl::UNSIGNED_INT, 0);
        gl.bind_vertex_array(None);
    }
}

fn mesh_metadata(mesh: &Mesh) -> Result<(i32, (Vec3, Vec3)), JsValue> {
    let index_count = i32::try_from(mesh.index_count())
        .map_err(|_| JsValue::from_str("mesh upload: index count exceeds WebGL draw range"))?;
    let mut points = mesh
        .vertices
        .iter()
        .map(|vertex| Vec3::from_array(vertex.pos));
    let first = points.next().unwrap_or(Vec3::ZERO);
    let bounds = points.fold((first, first), |(min, max), point| {
        (min.min(point), max.max(point))
    });
    Ok((index_count, bounds))
}

impl Drop for MeshGpu {
    fn drop(&mut self) {
        self.gl.delete_vertex_array(Some(&self.vao));
        self.gl.delete_buffer(Some(&self.vbo));
        self.gl.delete_buffer(Some(&self.ibo));
    }
}
