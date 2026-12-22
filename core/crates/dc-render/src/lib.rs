//! Rust-owned WebGL2 renderer for Dreamcore.

mod atmosphere;
mod material;
mod mesh;
mod pipeline;
mod program;
pub mod raytree;
mod sao;
mod scene_ray;
pub mod shaders;
mod shadow;
mod ssr;
mod target;

pub use material::{
    material_texture_indices, MATERIAL_TEXTURE_SIZES, SIGN_TEXTURE_COUNT, SIGN_TEXTURE_SIZE,
};
pub use mesh::MeshGpu;
pub use raytree::RayBox;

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

    /// Set the per-frame shadow-casting light direction (toward the light) and
    /// direct intensity, e.g. from the simulated sun/moon.
    pub fn set_sun(&self, dir: [f32; 3], intensity: f32) {
        self.pipeline.set_sun(dir, intensity);
    }

    /// Set daylight, cloud cover, rain intensity, mist density and ground wetness.
    /// All five inputs use the 0..=1 range. Defaults are a clear, dry day.
    pub fn set_atmosphere(&self, day: f32, cloud: f32, rain: f32, mist: f32, wet: f32) {
        self.pipeline.set_atmosphere(day, cloud, rain, mist, wet);
    }

    /// Set elapsed animation time in seconds before drawing. Defaults to zero.
    pub fn set_time(&self, seconds: f32) {
        self.pipeline.set_time(seconds);
    }

    /// Replace the reflection proxies in mesh world space. Pass an empty slice
    /// to clear them. Failed validation or upload keeps the current scene.
    pub fn set_ray_scene(&self, boxes: &[RayBox]) -> Result<(), JsValue> {
        self.pipeline.set_ray_scene(boxes)
    }

    /// Upload one original material by asset index. Both slices are tightly
    /// packed RGBA in top-first row order, with square dimensions given by
    /// `MATERIAL_TEXTURE_SIZES`. Surface channels are normal X/Y, roughness
    /// and height. The calibration is the corresponding materials.json entry.
    pub fn upload_material(
        &self,
        index: u8,
        albedo: &[u8],
        surface: &[u8],
        legacy_gain: [f32; 3],
    ) -> Result<(), JsValue> {
        self.pipeline
            .upload_material(index, albedo, surface, legacy_gain)
    }

    pub fn upload_mesh(&self, mesh: &Mesh) -> Result<MeshGpu, JsValue> {
        MeshGpu::upload(&self.gl, mesh)
    }

    /// Set one shop sign's tightly packed, top-first RGBA pixels.
    pub fn upload_sign(&self, id: u8, rgba: &[u8], width: u32, height: u32) -> Result<(), JsValue> {
        self.pipeline.upload_sign(id, rgba, [width, height])
    }

    pub fn draw(&self, mesh: &MeshGpu, vp: &Mat4, eye: Vec3) {
        self.draw_world(&[mesh], vp, eye, Vec3::ZERO);
    }

    /// Render the given meshes in one frame, with the sun shadow region centered
    /// horizontally on `focus` in the meshes' coordinate space.
    pub fn draw_world(&self, meshes: &[&MeshGpu], vp: &Mat4, eye: Vec3, focus: Vec3) {
        if self.size.0 != 0 && self.size.1 != 0 {
            self.pipeline.draw(meshes, vp, eye, focus, self.size);
        }
    }
}
