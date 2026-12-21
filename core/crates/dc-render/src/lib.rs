//! dc-render: a Rust-owned WebGL2 renderer driven through `web-sys`.
//!
//! This is the new rendering core. The first milestone uses a small lit shader
//! to validate the full pipeline; the production GLSL passes (PBR, shadows,
//! reflections, SAO, post chain) are ported into this crate next.

use dc_geo::Mesh;
use dc_math::Mat4;
use wasm_bindgen::prelude::*;
use wasm_bindgen::JsCast;
use web_sys::{
    HtmlCanvasElement, WebGl2RenderingContext as Gl, WebGlProgram, WebGlShader,
    WebGlUniformLocation, WebGlVertexArrayObject,
};

const VERT: &str = r#"#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aColor;
uniform mat4 uVP;
out vec3 vNormal;
out vec3 vColor;
out vec3 vWorld;
void main() {
  vWorld = aPos;
  vNormal = aNormal;
  vColor = aColor;
  gl_Position = uVP * vec4(aPos, 1.0);
}
"#;

const FRAG: &str = r#"#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vColor;
in vec3 vWorld;
uniform vec3 uLightDir;
out vec4 outColor;
void main() {
  vec3 n = normalize(vNormal);
  float d = max(dot(n, normalize(uLightDir)), 0.0);
  float sky = 0.5 + 0.5 * n.y;
  vec3 lit = vColor * (0.30 + 0.58 * d + 0.16 * sky);
  float dist = length(vWorld.xz);
  float fog = smoothstep(75.0, 165.0, dist);
  lit = mix(lit, vec3(0.60, 0.69, 0.80), fog);
  outColor = vec4(lit, 1.0);
}
"#;

/// A GPU-resident mesh with its own VAO.
pub struct MeshGpu {
    vao: WebGlVertexArrayObject,
    index_count: i32,
}

pub struct Renderer {
    gl: Gl,
    program: WebGlProgram,
    vp_loc: WebGlUniformLocation,
    light_loc: WebGlUniformLocation,
    width: u32,
    height: u32,
}

fn compile_shader(gl: &Gl, kind: u32, src: &str) -> Result<WebGlShader, JsValue> {
    let shader = gl
        .create_shader(kind)
        .ok_or_else(|| JsValue::from_str("failed to create shader"))?;
    gl.shader_source(&shader, src);
    gl.compile_shader(&shader);
    let ok = gl
        .get_shader_parameter(&shader, Gl::COMPILE_STATUS)
        .as_bool()
        .unwrap_or(false);
    if !ok {
        let log = gl.get_shader_info_log(&shader).unwrap_or_default();
        return Err(JsValue::from_str(&format!("shader compile error: {log}")));
    }
    Ok(shader)
}

fn link_program(gl: &Gl, vs: &WebGlShader, fs: &WebGlShader) -> Result<WebGlProgram, JsValue> {
    let program = gl
        .create_program()
        .ok_or_else(|| JsValue::from_str("failed to create program"))?;
    gl.attach_shader(&program, vs);
    gl.attach_shader(&program, fs);
    gl.link_program(&program);
    let ok = gl
        .get_program_parameter(&program, Gl::LINK_STATUS)
        .as_bool()
        .unwrap_or(false);
    if !ok {
        let log = gl.get_program_info_log(&program).unwrap_or_default();
        return Err(JsValue::from_str(&format!("program link error: {log}")));
    }
    Ok(program)
}

impl Renderer {
    pub fn new(canvas: &HtmlCanvasElement) -> Result<Renderer, JsValue> {
        let gl = canvas
            .get_context("webgl2")?
            .ok_or_else(|| JsValue::from_str("WebGL2 is not available in this browser"))?
            .dyn_into::<Gl>()?;

        let vs = compile_shader(&gl, Gl::VERTEX_SHADER, VERT)?;
        let fs = compile_shader(&gl, Gl::FRAGMENT_SHADER, FRAG)?;
        let program = link_program(&gl, &vs, &fs)?;
        gl.delete_shader(Some(&vs));
        gl.delete_shader(Some(&fs));

        let vp_loc = gl
            .get_uniform_location(&program, "uVP")
            .ok_or_else(|| JsValue::from_str("missing uVP uniform"))?;
        let light_loc = gl
            .get_uniform_location(&program, "uLightDir")
            .ok_or_else(|| JsValue::from_str("missing uLightDir uniform"))?;

        gl.enable(Gl::DEPTH_TEST);
        gl.depth_func(Gl::LEQUAL);
        gl.clear_color(0.55, 0.66, 0.78, 1.0);

        Ok(Renderer {
            gl,
            program,
            vp_loc,
            light_loc,
            width: canvas.width(),
            height: canvas.height(),
        })
    }

    pub fn resize(&mut self, width: u32, height: u32) {
        if width == 0 || height == 0 {
            return;
        }
        self.width = width;
        self.height = height;
        self.gl.viewport(0, 0, width as i32, height as i32);
    }

    pub fn size(&self) -> (u32, u32) {
        (self.width, self.height)
    }

    pub fn upload_mesh(&self, mesh: &Mesh) -> Result<MeshGpu, JsValue> {
        let gl = &self.gl;
        let vao = gl
            .create_vertex_array()
            .ok_or_else(|| JsValue::from_str("failed to create VAO"))?;
        gl.bind_vertex_array(Some(&vao));

        let vbo = gl
            .create_buffer()
            .ok_or_else(|| JsValue::from_str("failed to create VBO"))?;
        gl.bind_buffer(Gl::ARRAY_BUFFER, Some(&vbo));
        gl.buffer_data_with_u8_array(Gl::ARRAY_BUFFER, mesh.vertex_bytes(), Gl::STATIC_DRAW);

        // pos(3) @0, normal(3) @12, color(3) @24; stride 36.
        let stride = dc_geo::Vertex::STRIDE as i32;
        gl.enable_vertex_attrib_array(0);
        gl.vertex_attrib_pointer_with_i32(0, 3, Gl::FLOAT, false, stride, 0);
        gl.enable_vertex_attrib_array(1);
        gl.vertex_attrib_pointer_with_i32(1, 3, Gl::FLOAT, false, stride, 12);
        gl.enable_vertex_attrib_array(2);
        gl.vertex_attrib_pointer_with_i32(2, 3, Gl::FLOAT, false, stride, 24);

        let ibo = gl
            .create_buffer()
            .ok_or_else(|| JsValue::from_str("failed to create IBO"))?;
        gl.bind_buffer(Gl::ELEMENT_ARRAY_BUFFER, Some(&ibo));
        gl.buffer_data_with_u8_array(Gl::ELEMENT_ARRAY_BUFFER, mesh.index_bytes(), Gl::STATIC_DRAW);

        gl.bind_vertex_array(None);
        Ok(MeshGpu { vao, index_count: mesh.index_count() as i32 })
    }

    pub fn draw(&self, mesh: &MeshGpu, vp: &Mat4) {
        let gl = &self.gl;
        gl.viewport(0, 0, self.width as i32, self.height as i32);
        gl.clear(Gl::COLOR_BUFFER_BIT | Gl::DEPTH_BUFFER_BIT);
        gl.use_program(Some(&self.program));

        gl.uniform_matrix4fv_with_f32_array(Some(&self.vp_loc), false, &vp.to_cols_array());
        gl.uniform3f(Some(&self.light_loc), 0.45, 0.82, 0.36);

        gl.bind_vertex_array(Some(&mesh.vao));
        gl.draw_elements_with_i32(Gl::TRIANGLES, mesh.index_count, Gl::UNSIGNED_INT, 0);
        gl.bind_vertex_array(None);
    }
}
