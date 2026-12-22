use js_sys::Float32Array;
use wasm_bindgen::JsValue;
use web_sys::{WebGl2RenderingContext as Gl, WebGlTexture};

use crate::raytree::PackedTree;

pub(crate) const RAY_SCENE_UNIT: i32 = 5;

pub(crate) struct RayScene {
    gl: Gl,
    pub(crate) texture: WebGlTexture,
    pub(crate) nodes: i32,
}

impl RayScene {
    pub(crate) fn upload(gl: &Gl, tree: PackedTree) -> Result<Self, JsValue> {
        let texture = gl
            .create_texture()
            .ok_or_else(|| JsValue::from_str("ray scene: could not create texture"))?;
        let scene = Self {
            gl: gl.clone(),
            texture,
            nodes: tree.nodes,
        };

        gl.active_texture(Gl::TEXTURE0 + RAY_SCENE_UNIT as u32);
        gl.bind_texture(Gl::TEXTURE_2D, Some(&scene.texture));
        gl.tex_parameteri(Gl::TEXTURE_2D, Gl::TEXTURE_MIN_FILTER, Gl::NEAREST as i32);
        gl.tex_parameteri(Gl::TEXTURE_2D, Gl::TEXTURE_MAG_FILTER, Gl::NEAREST as i32);
        gl.tex_storage_2d(Gl::TEXTURE_2D, 1, Gl::RGBA32F, tree.width, tree.height);
        let pixels = Float32Array::from(tree.rgba.as_slice());
        let upload = gl
            .tex_sub_image_2d_with_i32_and_i32_and_u32_and_type_and_opt_array_buffer_view(
                Gl::TEXTURE_2D,
                0,
                0,
                0,
                tree.width,
                tree.height,
                Gl::RGBA,
                Gl::FLOAT,
                Some(&pixels),
            );
        gl.bind_texture(Gl::TEXTURE_2D, None);
        gl.active_texture(Gl::TEXTURE0);
        let error = gl.get_error();
        upload?;
        if error != Gl::NO_ERROR {
            return Err(JsValue::from_str(&format!(
                "ray scene: texture upload failed (WebGL 0x{error:04x})"
            )));
        }
        Ok(scene)
    }
}

impl Drop for RayScene {
    fn drop(&mut self) {
        self.gl.delete_texture(Some(&self.texture));
    }
}
