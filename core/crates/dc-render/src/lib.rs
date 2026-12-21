//! Rust-owned WebGL2 renderer for Dreamcore.

mod mesh;
mod pipeline;
mod program;
mod sao;
pub mod shaders;
mod shadow;
mod target;

pub use mesh::MeshGpu;

use dc_geo::Mesh;
use dc_math::{Mat4, Vec3};
use pipeline::Pipeline;
use wasm_bindgen::{JsCast, JsValue};
use web_sys::{HtmlCanvasElement, WebGl2RenderingContext as Gl};

pub struct Renderer {
    gl: Gl,
    pipeline: Pipeline,
    size: (u32, u32),
}

impl Renderer {
    pub fn new(canvas: &HtmlCanvasElement) -> Result<Renderer, JsValue> {
        let gl = canvas
            .get_context("webgl2")?
            .ok_or_else(|| JsValue::from_str("WebGL2 is not available in this browser"))?
            .dyn_into::<Gl>()?;
        let size = (canvas.width(), canvas.height());
        let pipeline = Pipeline::new(&gl, size.0.max(1), size.1.max(1))?;
        Ok(Renderer { gl, pipeline, size })
    }

    /// Resize the render target and viewport. The caller sizes the canvas.
    pub fn resize(&mut self, width: u32, height: u32) {
        if width == 0 || height == 0 {
            return;
        }
        if let Err(error) = self.pipeline.resize(width, height) {
            web_sys::console::warn_1(&error);
            return;
        }
        self.size = (width, height);
        self.gl.viewport(0, 0, width as i32, height as i32);
    }

    pub fn size(&self) -> (u32, u32) {
        self.size
    }

    pub fn upload_mesh(&self, mesh: &Mesh) -> Result<MeshGpu, JsValue> {
        MeshGpu::upload(&self.gl, mesh)
    }

    pub fn draw(&self, mesh: &MeshGpu, vp: &Mat4, eye: Vec3) {
        if self.size.0 != 0 && self.size.1 != 0 {
            self.pipeline.draw(mesh, vp, eye, self.size);
        }
    }
}
