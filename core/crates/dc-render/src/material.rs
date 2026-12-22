use std::cell::{Cell, RefCell};

use wasm_bindgen::JsValue;
use web_sys::{WebGl2RenderingContext as Gl, WebGlTexture, WebGlUniformLocation};

use crate::{atmosphere::srgb_channel_to_linear, program::Program};

pub const MATERIAL_TEXTURE_SIZES: [u32; 2] = [768, 512];
const MATERIAL_ID_COUNT: usize = 15;
const ALBEDO_UNIT: i32 = 6;
const SURFACE_UNIT: i32 = 7;
const ARRAY: u32 = Gl::TEXTURE_2D_ARRAY;

struct Material {
    id: u8,
    repeat: [f32; 2],
    normal_strength: f32,
}

// Repeat lengths in metres, measured from the tile layout in the original maps.
const MATERIALS: [Material; 9] = [
    Material {
        id: 0,
        repeat: [4.8, 4.8],
        normal_strength: 0.68,
    }, // Asphalt
    Material {
        id: 8,
        repeat: [2.6, 2.6],
        normal_strength: 0.42,
    }, // Grass
    Material {
        id: 9,
        repeat: [2.4, 2.4],
        normal_strength: 0.52,
    }, // Dirt
    Material {
        id: 5,
        repeat: [15.0 * 0.235, 48.0 * 0.074],
        normal_strength: 0.58,
    },
    Material {
        id: 6,
        repeat: [5.0 * 0.235, 14.0 * 0.074],
        normal_strength: 0.52,
    },
    Material {
        id: 3,
        repeat: [2.8, 2.8],
        normal_strength: 0.28,
    }, // Concrete / plaster
    Material {
        id: 14,
        repeat: [3.12, 3.2],
        normal_strength: 0.42,
    }, // Striped tile
    Material {
        id: 12,
        repeat: [2.2, 2.2],
        normal_strength: 0.34,
    }, // Peeling plaster
    Material {
        id: 2,
        repeat: [1.8, 1.8],
        normal_strength: 0.60,
    }, // Six 30 cm pavers
];

pub fn material_texture_indices() -> [u8; MATERIALS.len()] {
    MATERIALS.each_ref().map(|material| material.id)
}

pub(crate) struct MaterialLibrary {
    gl: Gl,
    albedo: TextureArray,
    surface: TextureArray,
    params: RefCell<[f32; MATERIAL_ID_COUNT * 4]>,
    dirty: Cell<bool>,
    params_uniform: WebGlUniformLocation,
}

impl MaterialLibrary {
    pub(crate) fn new(gl: &Gl, program: &Program) -> Result<Self, JsValue> {
        let params_uniform = program.uniform("uMaterialParams[0]")?;
        let repeat_uniform = program.uniform("uMaterialRepeat[0]")?;
        let albedo_uniform = program.uniform("uMaterialAlbedo")?;
        let surface_uniform = program.uniform("uMaterialSurface")?;
        let [color_size, surface_size] = MATERIAL_TEXTURE_SIZES;
        let albedo = TextureArray::new(gl, Gl::SRGB8_ALPHA8, color_size)?;
        let surface = TextureArray::new(gl, Gl::RGBA8, surface_size)?;

        let mut repeat = [0.0; MATERIAL_ID_COUNT * 3];
        for material in &MATERIALS {
            let base = usize::from(material.id) * 3;
            repeat[base..base + 3].copy_from_slice(&[
                material.repeat[0].recip(),
                material.repeat[1].recip(),
                material.normal_strength,
            ]);
        }
        program.bind();
        gl.uniform3fv_with_f32_array(Some(&repeat_uniform), &repeat);
        gl.uniform1i(Some(&albedo_uniform), ALBEDO_UNIT);
        gl.uniform1i(Some(&surface_uniform), SURFACE_UNIT);

        Ok(Self {
            gl: gl.clone(),
            albedo,
            surface,
            params: RefCell::new([0.0; MATERIAL_ID_COUNT * 4]),
            dirty: Cell::new(false),
            params_uniform,
        })
    }

    pub(crate) fn upload(
        &self,
        index: u8,
        albedo: &[u8],
        surface: &[u8],
        legacy_gain: [f32; 3],
    ) -> Result<(), JsValue> {
        let (layer, params) = upload_params(index, [albedo.len(), surface.len()], legacy_gain)
            .map_err(|reason| JsValue::from_str(&format!("material {index}: {reason}")))?;
        let base = usize::from(index) * 4;
        let mut all_params = self.params.borrow_mut();
        // A partial replacement must not expose albedo and surface from different uploads.
        all_params[base + 3] = 0.0;
        self.dirty.set(true);
        self.gl.active_texture(Gl::TEXTURE0 + ALBEDO_UNIT as u32);
        let result = self
            .albedo
            .upload(layer, albedo)
            .and_then(|()| self.surface.upload(layer, surface));
        self.gl.active_texture(Gl::TEXTURE0);
        result?;
        all_params[base..base + 4].copy_from_slice(&params);
        Ok(())
    }

    pub(crate) fn bind(&self) {
        let dirty = self.dirty.replace(false);
        for (unit, array) in [(ALBEDO_UNIT, &self.albedo), (SURFACE_UNIT, &self.surface)] {
            self.gl.active_texture(Gl::TEXTURE0 + unit as u32);
            self.gl.bind_texture(ARRAY, Some(&array.handle));
            if dirty {
                self.gl.generate_mipmap(ARRAY);
            }
        }
        if dirty {
            self.gl
                .uniform4fv_with_f32_array(Some(&self.params_uniform), &*self.params.borrow());
        }
    }
}

fn upload_params(
    index: u8,
    lengths: [usize; 2],
    legacy_gain: [f32; 3],
) -> Result<(i32, [f32; 4]), &'static str> {
    let layer = MATERIALS
        .iter()
        .position(|material| material.id == index)
        .ok_or("unsupported texture index")? as i32;
    if lengths != MATERIAL_TEXTURE_SIZES.map(|size| (size * size * 4) as usize) {
        return Err("unexpected RGBA byte lengths");
    }
    if !legacy_gain.iter().all(|g| (1.0..=32.0).contains(g)) {
        return Err("invalid albedo calibration");
    }
    // The original gain normalizes gamma-encoded colour. Convert its neutral
    // point to linear so the mipmapped sRGB texture can modulate vertex tint.
    let [r, g, b] = legacy_gain.map(|g| srgb_channel_to_linear(g.recip()).recip());
    Ok((layer, [r, g, b, (layer + 1) as f32]))
}

struct TextureArray {
    gl: Gl,
    handle: WebGlTexture,
    size: i32,
}

impl TextureArray {
    fn new(gl: &Gl, format: u32, size: u32) -> Result<Self, JsValue> {
        let handle = gl
            .create_texture()
            .ok_or_else(|| JsValue::from_str("materials: could not create array texture"))?;
        let levels = size.ilog2() as i32 + 1;
        let size = size as i32;
        let array = Self {
            gl: gl.clone(),
            handle,
            size,
        };
        gl.bind_texture(ARRAY, Some(&array.handle));
        gl.tex_storage_3d(ARRAY, levels, format, size, size, MATERIALS.len() as i32);
        gl.tex_parameteri(ARRAY, Gl::TEXTURE_WRAP_S, Gl::REPEAT as i32);
        gl.tex_parameteri(ARRAY, Gl::TEXTURE_WRAP_T, Gl::REPEAT as i32);
        gl.tex_parameteri(
            ARRAY,
            Gl::TEXTURE_MIN_FILTER,
            Gl::LINEAR_MIPMAP_LINEAR as i32,
        );
        gl.tex_parameteri(ARRAY, Gl::TEXTURE_MAG_FILTER, Gl::LINEAR as i32);
        if gl
            .get_extension("EXT_texture_filter_anisotropic")
            .ok()
            .flatten()
            .is_some()
        {
            // WebGL defines the enum on the extension object, not on the context.
            const TEXTURE_MAX_ANISOTROPY_EXT: u32 = 0x84FE;
            gl.tex_parameterf(ARRAY, TEXTURE_MAX_ANISOTROPY_EXT, 4.0);
        }
        gl.bind_texture(ARRAY, None);
        array.check_gl("allocation")?;
        Ok(array)
    }

    fn upload(&self, layer: i32, bytes: &[u8]) -> Result<(), JsValue> {
        let gl = &self.gl;
        gl.bind_texture(ARRAY, Some(&self.handle));
        let upload = gl.tex_sub_image_3d_with_opt_u8_array(
            ARRAY,
            0,
            0,
            0,
            layer,
            self.size,
            self.size,
            1,
            Gl::RGBA,
            Gl::UNSIGNED_BYTE,
            Some(bytes),
        );
        gl.bind_texture(ARRAY, None);
        upload?;
        self.check_gl("upload")
    }

    fn check_gl(&self, operation: &str) -> Result<(), JsValue> {
        let error = self.gl.get_error();
        if error == Gl::NO_ERROR {
            Ok(())
        } else {
            Err(JsValue::from_str(&format!(
                "materials: array texture {operation} failed (WebGL 0x{error:04x})"
            )))
        }
    }
}

impl Drop for TextureArray {
    fn drop(&mut self) {
        self.gl.delete_texture(Some(&self.handle));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const LENGTHS: [usize; 2] = [768 * 768 * 4, 512 * 512 * 4];

    #[test]
    fn sparse_asset_indices_map_to_contiguous_layers_and_linear_gain() {
        let mut layers = Vec::new();
        for index in material_texture_indices() {
            let (layer, params) = upload_params(index, LENGTHS, [2.0, 3.0, 4.0]).unwrap();
            assert_eq!(params[3], (layer + 1) as f32);
            assert!((params[0] * srgb_channel_to_linear(0.5) - 1.0).abs() < 1e-6);
            assert!(params[0] < params[1] && params[1] < params[2]);
            layers.push(layer);
        }
        assert!(layers.into_iter().eq(0..MATERIALS.len() as i32));
    }

    #[test]
    fn rejects_truncated_images_invalid_calibration_and_unsupported_indices() {
        assert!(upload_params(1, LENGTHS, [2.0; 3]).is_err());
        assert!(upload_params(0, [LENGTHS[0], LENGTHS[1] - 1], [2.0; 3]).is_err());
        for gain in [0.0, f32::NAN, f32::INFINITY] {
            assert!(upload_params(0, LENGTHS, [2.0, gain, 2.0]).is_err());
        }
    }

    #[test]
    fn masonry_repeat_matches_the_source_bond_at_street_scale() {
        for (index, bricks, courses) in [(5, 15.0, 48.0), (6, 5.0, 14.0)] {
            let material = MATERIALS
                .iter()
                .find(|material| material.id == index)
                .unwrap();
            assert!((material.repeat[0] / bricks - 0.235).abs() < 1e-6);
            assert!((material.repeat[1] / courses - 0.074).abs() < 1e-6);
        }
    }
}
