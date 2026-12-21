use wasm_bindgen::JsValue;
use web_sys::{WebGl2RenderingContext as Gl, WebGlFramebuffer, WebGlTexture};

/// Offscreen sampleable depth, with a color attachment for camera passes.
pub(crate) struct RenderTarget {
    gl: Gl,
    framebuffer: WebGlFramebuffer,
    color: Option<Attachment>,
    depth: Attachment,
    width: u32,
    height: u32,
}

impl RenderTarget {
    pub(crate) fn new(gl: &Gl, width: u32, height: u32) -> Result<Self, JsValue> {
        Self::create(gl, width, height, true)
    }

    pub(crate) fn depth_only(gl: &Gl, width: u32, height: u32) -> Result<Self, JsValue> {
        Self::create(gl, width, height, false)
    }

    fn create(gl: &Gl, width: u32, height: u32, with_color: bool) -> Result<Self, JsValue> {
        let label = if with_color {
            "scene target"
        } else {
            "sun shadow target"
        };
        let limit = gl
            .get_parameter(Gl::MAX_TEXTURE_SIZE)?
            .as_f64()
            .unwrap_or(0.0) as u32;
        if width == 0 || height == 0 || width > limit || height > limit {
            return Err(JsValue::from_str(&format!(
                "{label}: invalid size {width}x{height} (MAX_TEXTURE_SIZE={limit})"
            )));
        }

        gl.active_texture(Gl::TEXTURE0);
        let color = with_color
            .then(|| Attachment::new(gl, label, "color", Gl::RGBA8, width, height))
            .transpose()?;
        let depth = Attachment::new(gl, label, "depth", Gl::DEPTH_COMPONENT24, width, height)?;
        let target = Self {
            gl: gl.clone(),
            framebuffer: gl.create_framebuffer().ok_or_else(|| {
                JsValue::from_str(&format!("{label}: could not create framebuffer"))
            })?,
            color,
            depth,
            width,
            height,
        };

        gl.bind_framebuffer(Gl::FRAMEBUFFER, Some(&target.framebuffer));
        gl.framebuffer_texture_2d(
            Gl::FRAMEBUFFER,
            Gl::DEPTH_ATTACHMENT,
            Gl::TEXTURE_2D,
            Some(target.depth()),
            0,
        );
        if let Some(color) = target.color() {
            gl.framebuffer_texture_2d(
                Gl::FRAMEBUFFER,
                Gl::COLOR_ATTACHMENT0,
                Gl::TEXTURE_2D,
                Some(color),
                0,
            );
        } else {
            let buffers = js_sys::Array::of1(&JsValue::from(Gl::NONE));
            gl.draw_buffers(&buffers);
            gl.read_buffer(Gl::NONE);
        }
        let status = gl.check_framebuffer_status(Gl::FRAMEBUFFER);
        gl.bind_framebuffer(Gl::FRAMEBUFFER, None);
        if status != Gl::FRAMEBUFFER_COMPLETE {
            return Err(JsValue::from_str(&format!(
                "{label}: framebuffer {width}x{height} incomplete (status 0x{status:04x})"
            )));
        }
        Ok(target)
    }

    /// Keep the previous complete framebuffer if an allocation fails.
    pub(crate) fn resize(&mut self, width: u32, height: u32) -> Result<(), JsValue> {
        if (width, height) != (self.width, self.height) {
            *self = Self::create(&self.gl, width, height, self.color.is_some())?;
        }
        Ok(())
    }

    pub(crate) fn bind_for_draw(&self) {
        self.gl
            .bind_framebuffer(Gl::DRAW_FRAMEBUFFER, Some(&self.framebuffer));
        self.gl
            .viewport(0, 0, self.width as i32, self.height as i32);
    }

    pub(crate) fn color(&self) -> Option<&WebGlTexture> {
        self.color.as_ref().map(|attachment| &attachment.texture)
    }

    pub(crate) fn depth(&self) -> &WebGlTexture {
        &self.depth.texture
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
    fn new(
        gl: &Gl,
        target: &str,
        label: &str,
        format: u32,
        width: u32,
        height: u32,
    ) -> Result<Self, JsValue> {
        let texture = gl.create_texture().ok_or_else(|| {
            JsValue::from_str(&format!("{target}: could not create {label} texture"))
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
