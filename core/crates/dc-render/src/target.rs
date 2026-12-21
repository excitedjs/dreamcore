use wasm_bindgen::JsValue;
use web_sys::{WebGl2RenderingContext as Gl, WebGlFramebuffer, WebGlTexture};

/// Offscreen color and sampleable depth for the camera and screen-space passes.
pub(crate) struct RenderTarget {
    gl: Gl,
    framebuffer: WebGlFramebuffer,
    color: Attachment,
    depth: Attachment,
    width: u32,
    height: u32,
}

impl RenderTarget {
    pub(crate) fn new(gl: &Gl, width: u32, height: u32) -> Result<Self, JsValue> {
        let limit = gl
            .get_parameter(Gl::MAX_TEXTURE_SIZE)?
            .as_f64()
            .unwrap_or(0.0) as u32;
        if width == 0 || height == 0 || width > limit || height > limit {
            return Err(JsValue::from_str(&format!(
                "scene target: invalid size {width}x{height} (MAX_TEXTURE_SIZE={limit})"
            )));
        }

        gl.active_texture(Gl::TEXTURE0);
        let color = Attachment::new(gl, "color", Gl::RGBA8, width, height)?;
        let depth = Attachment::new(gl, "depth", Gl::DEPTH_COMPONENT24, width, height)?;
        let target = Self {
            gl: gl.clone(),
            framebuffer: gl
                .create_framebuffer()
                .ok_or_else(|| JsValue::from_str("scene target: could not create framebuffer"))?,
            color,
            depth,
            width,
            height,
        };

        gl.bind_framebuffer(Gl::DRAW_FRAMEBUFFER, Some(&target.framebuffer));
        for (point, attachment) in [
            (Gl::COLOR_ATTACHMENT0, &target.color),
            (Gl::DEPTH_ATTACHMENT, &target.depth),
        ] {
            gl.framebuffer_texture_2d(
                Gl::DRAW_FRAMEBUFFER,
                point,
                Gl::TEXTURE_2D,
                Some(&attachment.texture),
                0,
            );
        }
        let status = gl.check_framebuffer_status(Gl::DRAW_FRAMEBUFFER);
        gl.bind_framebuffer(Gl::DRAW_FRAMEBUFFER, None);
        if status != Gl::FRAMEBUFFER_COMPLETE {
            return Err(JsValue::from_str(&format!(
                "scene target: framebuffer {width}x{height} incomplete (status 0x{status:04x})"
            )));
        }
        Ok(target)
    }

    /// Keep the previous complete framebuffer if an allocation fails.
    pub(crate) fn resize(&mut self, width: u32, height: u32) -> Result<(), JsValue> {
        if (width, height) != (self.width, self.height) {
            *self = Self::new(&self.gl, width, height)?;
        }
        Ok(())
    }

    pub(crate) fn bind_for_draw(&self) {
        self.gl
            .bind_framebuffer(Gl::DRAW_FRAMEBUFFER, Some(&self.framebuffer));
        self.gl
            .viewport(0, 0, self.width as i32, self.height as i32);
    }

    pub(crate) fn color(&self) -> &WebGlTexture {
        &self.color.texture
    }
}

impl Drop for RenderTarget {
    fn drop(&mut self) {
        self.gl.delete_framebuffer(Some(&self.framebuffer));
    }
}

struct Attachment {
    gl: Gl,
    texture: WebGlTexture,
}

impl Attachment {
    fn new(gl: &Gl, label: &str, format: u32, width: u32, height: u32) -> Result<Self, JsValue> {
        let texture = gl.create_texture().ok_or_else(|| {
            JsValue::from_str(&format!("scene target: could not create {label} texture"))
        })?;
        gl.bind_texture(Gl::TEXTURE_2D, Some(&texture));
        gl.tex_storage_2d(Gl::TEXTURE_2D, 1, format, width as i32, height as i32);
        gl.tex_parameteri(Gl::TEXTURE_2D, Gl::TEXTURE_MIN_FILTER, Gl::NEAREST as i32);
        gl.tex_parameteri(Gl::TEXTURE_2D, Gl::TEXTURE_MAG_FILTER, Gl::NEAREST as i32);
        gl.tex_parameteri(Gl::TEXTURE_2D, Gl::TEXTURE_WRAP_S, Gl::CLAMP_TO_EDGE as i32);
        gl.tex_parameteri(Gl::TEXTURE_2D, Gl::TEXTURE_WRAP_T, Gl::CLAMP_TO_EDGE as i32);
        gl.bind_texture(Gl::TEXTURE_2D, None);
        Ok(Self {
            gl: gl.clone(),
            texture,
        })
    }
}

impl Drop for Attachment {
    fn drop(&mut self) {
        self.gl.delete_texture(Some(&self.texture));
    }
}
