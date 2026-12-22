use wasm_bindgen::JsValue;
use web_sys::{WebGl2RenderingContext as Gl, WebGlFramebuffer, WebGlTexture};

#[derive(Clone, Copy)]
enum Layout {
    Scene,
    Shadow,
    Occlusion,
    Reflection,
}

/// Offscreen attachments stored in sampleable textures.
pub(crate) struct RenderTarget {
    gl: Gl,
    framebuffer: WebGlFramebuffer,
    layout: Layout,
    color: Option<Attachment>,
    ambient: Option<Attachment>,
    depth: Option<Attachment>,
    size: (u32, u32),
}

impl RenderTarget {
    pub(crate) fn new(gl: &Gl, width: u32, height: u32) -> Result<Self, JsValue> {
        Self::create(gl, (width, height), Layout::Scene)
    }

    pub(crate) fn depth_only(gl: &Gl, width: u32, height: u32) -> Result<Self, JsValue> {
        Self::create(gl, (width, height), Layout::Shadow)
    }

    pub(crate) fn occlusion(gl: &Gl, size: (u32, u32)) -> Result<Self, JsValue> {
        Self::create(gl, size, Layout::Occlusion)
    }

    pub(crate) fn reflection(gl: &Gl, size: (u32, u32)) -> Result<Self, JsValue> {
        Self::create(gl, size, Layout::Reflection)
    }

    fn create(gl: &Gl, (width, height): (u32, u32), layout: Layout) -> Result<Self, JsValue> {
        // Color attachments contain linear radiance. Floating-point storage maintains
        // precision in shaded materials and headroom for the filmic shoulder.
        let radiance_format = if matches!(layout, Layout::Scene | Layout::Reflection)
            && gl.get_extension("EXT_color_buffer_float")?.is_some()
        {
            Gl::RGBA16F
        } else {
            Gl::RGBA8
        };
        let (label, color_format, write_ambient, write_depth) = match layout {
            Layout::Scene => ("scene target", Some(radiance_format), true, true),
            Layout::Shadow => ("sun shadow target", None, false, true),
            Layout::Occlusion => ("AO target", Some(Gl::R8), false, false),
            Layout::Reflection => ("reflection target", Some(radiance_format), false, false),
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
        let color = color_format
            .map(|format| Attachment::new(gl, label, "color", format, width, height))
            .transpose()?;
        let ambient = write_ambient
            .then(|| Attachment::new(gl, label, "ambient", radiance_format, width, height))
            .transpose()?;
        let depth = write_depth
            .then(|| Attachment::new(gl, label, "depth", Gl::DEPTH_COMPONENT24, width, height))
            .transpose()?;
        if let (Layout::Shadow, Some(depth)) = (layout, depth.as_ref()) {
            gl.bind_texture(Gl::TEXTURE_2D, Some(&depth.texture));
            gl.tex_parameteri(
                Gl::TEXTURE_2D,
                Gl::TEXTURE_COMPARE_MODE,
                Gl::COMPARE_REF_TO_TEXTURE as i32,
            );
            gl.tex_parameteri(Gl::TEXTURE_2D, Gl::TEXTURE_COMPARE_FUNC, Gl::LEQUAL as i32);
            gl.tex_parameteri(Gl::TEXTURE_2D, Gl::TEXTURE_MIN_FILTER, Gl::LINEAR as i32);
            gl.tex_parameteri(Gl::TEXTURE_2D, Gl::TEXTURE_MAG_FILTER, Gl::LINEAR as i32);
            gl.bind_texture(Gl::TEXTURE_2D, None);
        }
        let target = Self {
            gl: gl.clone(),
            framebuffer: gl.create_framebuffer().ok_or_else(|| {
                JsValue::from_str(&format!("{label}: could not create framebuffer"))
            })?,
            layout,
            color,
            ambient,
            depth,
            size: (width, height),
        };

        gl.bind_framebuffer(Gl::FRAMEBUFFER, Some(&target.framebuffer));
        for (point, texture) in [
            (Gl::COLOR_ATTACHMENT0, target.color()),
            (Gl::COLOR_ATTACHMENT1, target.ambient()),
            (Gl::DEPTH_ATTACHMENT, target.depth()),
        ] {
            if let Some(texture) = texture {
                gl.framebuffer_texture_2d(Gl::FRAMEBUFFER, point, Gl::TEXTURE_2D, Some(texture), 0);
            }
        }
        match layout {
            Layout::Scene => gl.draw_buffers(&js_sys::Array::of2(
                &JsValue::from(Gl::COLOR_ATTACHMENT0),
                &JsValue::from(Gl::COLOR_ATTACHMENT1),
            )),
            Layout::Shadow => {
                gl.draw_buffers(&js_sys::Array::of1(&JsValue::from(Gl::NONE)));
                gl.read_buffer(Gl::NONE);
            }
            Layout::Occlusion | Layout::Reflection => {}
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
    pub(crate) fn resize(&mut self, size: (u32, u32)) -> Result<(), JsValue> {
        if size != self.size {
            *self = Self::create(&self.gl, size, self.layout)?;
        }
        Ok(())
    }

    pub(crate) fn bind_for_draw(&self) {
        self.gl
            .bind_framebuffer(Gl::DRAW_FRAMEBUFFER, Some(&self.framebuffer));
        self.gl
            .viewport(0, 0, self.size.0 as i32, self.size.1 as i32);
    }

    pub(crate) fn size(&self) -> (u32, u32) {
        self.size
    }

    pub(crate) fn color(&self) -> Option<&WebGlTexture> {
        self.color.as_ref().map(|attachment| &attachment.texture)
    }

    pub(crate) fn ambient(&self) -> Option<&WebGlTexture> {
        self.ambient.as_ref().map(|attachment| &attachment.texture)
    }

    pub(crate) fn depth(&self) -> Option<&WebGlTexture> {
        self.depth.as_ref().map(|attachment| &attachment.texture)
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
