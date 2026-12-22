use std::cell::Cell;

use dc_math::{Mat3, Mat4, Vec3, Vec4};
use wasm_bindgen::JsValue;
use web_sys::{WebGl2RenderingContext as Gl, WebGlUniformLocation, WebGlVertexArrayObject};

use crate::{
    atmosphere::{Atmosphere, SkyUniforms},
    material::MaterialLibrary,
    program::Program,
    sao::{DepthProjection, DepthUniforms, Sao, SCENE_DEPTH_UNIT},
    scene_ray::RAY_SCENE_UNIT,
    shaders,
    shadow::{self, SunShadow},
    ssr::Ssr,
    target::RenderTarget,
    MeshGpu, RayBox,
};

const LIGHT_DIRECTION: [f32; 3] = [0.45, 0.82, 0.36];
const SUN_SHADOW_UNIT: i32 = 1;
const AMBIENT_UNIT: i32 = 1;
const OCCLUSION_UNIT: i32 = 2;
const REFLECTION_UNIT: i32 = 4;
// The rain shader's hashed rows repeat over the same period.
const RAIN_LOOP_SECONDS: f32 = 16.0;

#[derive(Clone, Copy)]
enum Pass {
    RoofDepth,
    SunShadows,
    NearShadows,
    ClearScene,
    ZPrepass,
    Sky,
    Surface,
    Reflections,
    LocalGi,
    Sao,
    AerialPerspective,
    BloomExtract,
    BloomBlur,
    Grade,
    TemporalResolve,
    Finish,
}

// Legacy frame order with the sky drawn before opaque shading. In the legacy
// renderer, static history blending is part of grading and reprojection follows it.
const FRAME_PASSES: &[Pass] = &[
    Pass::RoofDepth,
    Pass::SunShadows,
    Pass::NearShadows,
    Pass::ClearScene,
    Pass::ZPrepass,
    Pass::Sky,
    Pass::Surface,
    Pass::Reflections,
    Pass::LocalGi,
    Pass::Sao,
    Pass::AerialPerspective,
    Pass::BloomExtract,
    Pass::BloomBlur,
    Pass::Grade,
    Pass::TemporalResolve,
    Pass::Finish,
];

pub(crate) struct Pipeline {
    gl: Gl,
    scene: RenderTarget,
    reflection: RenderTarget,
    sun_shadow: SunShadow,
    sao: Sao,
    ssr: Ssr,
    surface: Program,
    materials: MaterialLibrary,
    vp: WebGlUniformLocation,
    surface_light: WebGlUniformLocation,
    surface_cam: WebGlUniformLocation,
    surface_fog: WebGlUniformLocation,
    surface_fog_range: WebGlUniformLocation,
    surface_ambient: WebGlUniformLocation,
    surface_wet: WebGlUniformLocation,
    surface_light_vp: WebGlUniformLocation,
    surface_shadow: WebGlUniformLocation,
    surface_sun_intensity: WebGlUniformLocation,
    sun_dir: Cell<[f32; 3]>,
    sun_intensity: Cell<f32>,
    atmosphere: Cell<Atmosphere>,
    time: Cell<f32>,
    sky: Program,
    sky_ray_basis: WebGlUniformLocation,
    sky_uniforms: SkyUniforms,
    present: Program,
    scene_sampler: WebGlUniformLocation,
    ambient_sampler: WebGlUniformLocation,
    occlusion_sampler: WebGlUniformLocation,
    reflection_sampler: WebGlUniformLocation,
    present_fog: WebGlUniformLocation,
    present_rain: WebGlUniformLocation,
    present_time: WebGlUniformLocation,
    present_depth: DepthUniforms,
    fullscreen: WebGlVertexArrayObject,
}

impl Pipeline {
    pub(crate) fn new(gl: &Gl, width: u32, height: u32) -> Result<Self, JsValue> {
        let surface = Program::new(
            gl,
            "surface",
            shaders::SURFACE_VERTEX,
            shaders::SURFACE_FRAGMENT,
        )?;
        let vp = surface.uniform("uVP")?;
        let surface_light = surface.uniform("uLightDir")?;
        let surface_cam = surface.uniform("uCamPos")?;
        let surface_fog = surface.uniform("uFogColor")?;
        let surface_fog_range = surface.uniform("uFogRange")?;
        let surface_ambient = surface.uniform("uAmbientScale")?;
        let surface_wet = surface.uniform("uWet")?;
        let surface_light_vp = surface.uniform("uLightVP")?;
        let surface_shadow = surface.uniform("uSunShadow")?;
        let surface_sun_intensity = surface.uniform("uSunIntensity")?;
        let materials = MaterialLibrary::new(gl, &surface)?;
        let sky = Program::new(gl, "sky", shaders::FULLSCREEN_VERTEX, shaders::SKY_FRAGMENT)?;
        let sky_ray_basis = sky.uniform("uRayBasis")?;
        let sky_uniforms = SkyUniforms::new(&sky)?;
        let present = Program::new(
            gl,
            "present",
            shaders::FULLSCREEN_VERTEX,
            shaders::PRESENT_FRAGMENT,
        )?;
        let scene_sampler = present.uniform("uScene")?;
        let ambient_sampler = present.uniform("uAmbient")?;
        let occlusion_sampler = present.uniform("uOcclusion")?;
        let reflection_sampler = present.uniform("uReflection")?;
        let present_fog = present.uniform("uFogColor")?;
        let present_rain = present.uniform("uRain")?;
        let present_time = present.uniform("uTime")?;
        let present_depth = DepthUniforms::new(&present)?;

        let scene = RenderTarget::new(gl, width, height)?;
        let reflection = RenderTarget::reflection(gl, (width, height))?;
        let sun_shadow = SunShadow::new(gl)?;
        let sao = Sao::new(gl, (width, height))?;
        let ssr = Ssr::new(gl)?;
        let fullscreen = gl
            .create_vertex_array()
            .ok_or_else(|| JsValue::from_str("fullscreen passes: could not create vertex array"))?;

        Ok(Self {
            gl: gl.clone(),
            scene,
            reflection,
            sun_shadow,
            sao,
            ssr,
            surface,
            materials,
            vp,
            surface_light,
            surface_cam,
            surface_fog,
            surface_fog_range,
            surface_ambient,
            surface_wet,
            surface_light_vp,
            surface_shadow,
            surface_sun_intensity,
            sun_dir: Cell::new(LIGHT_DIRECTION),
            sun_intensity: Cell::new(1.0),
            atmosphere: Cell::new(Atmosphere::default()),
            time: Cell::new(0.0),
            sky,
            sky_ray_basis,
            sky_uniforms,
            present,
            scene_sampler,
            ambient_sampler,
            occlusion_sampler,
            reflection_sampler,
            present_fog,
            present_rain,
            present_time,
            present_depth,
            fullscreen,
        })
    }

    /// Update the per-frame shadow-casting light direction (toward the light)
    /// and direct-sun intensity (0..~1). Safe to call each frame.
    pub(crate) fn set_sun(&self, dir: [f32; 3], intensity: f32) {
        self.sun_dir.set(dir);
        self.sun_intensity.set(intensity.clamp(0.0, 1.2));
    }

    pub(crate) fn set_atmosphere(&self, day: f32, cloud: f32, rain: f32, mist: f32, wet: f32) {
        self.atmosphere
            .set(Atmosphere::from_weather(day, cloud, rain, mist, wet));
    }

    pub(crate) fn set_time(&self, seconds: f32) {
        self.time.set(rain_phase(seconds));
    }

    pub(crate) fn set_ray_scene(&self, boxes: &[RayBox]) -> Result<(), JsValue> {
        self.ssr.set_ray_scene(&self.gl, boxes)
    }

    pub(crate) fn upload_material(
        &self,
        index: u8,
        albedo: &[u8],
        surface: &[u8],
        legacy_gain: [f32; 3],
    ) -> Result<(), JsValue> {
        self.materials.upload(index, albedo, surface, legacy_gain)
    }

    pub(crate) fn upload_sign(&self, id: u8, rgba: &[u8], size: [u32; 2]) -> Result<(), JsValue> {
        self.materials.upload_sign(id, rgba, size)
    }

    pub(crate) fn resize(&mut self, width: u32, height: u32) -> Result<(), JsValue> {
        if self.scene.size() != (width, height) {
            let scene = RenderTarget::new(&self.gl, width, height)?;
            let reflection = RenderTarget::reflection(&self.gl, (width, height))?;
            self.sao.resize((width, height))?;
            self.scene = scene;
            self.reflection = reflection;
        }
        Ok(())
    }

    pub(crate) fn draw(
        &self,
        meshes: &[&MeshGpu],
        vp: &Mat4,
        eye: Vec3,
        focus: Vec3,
        size: (u32, u32),
    ) {
        let bounds = meshes
            .iter()
            .map(|mesh| mesh.bounds())
            .reduce(|(min, max), (next_min, next_max)| (min.min(next_min), max.max(next_max)))
            .unwrap_or((Vec3::ZERO, Vec3::ZERO));
        let sun = self.sun_dir.get();
        let atmosphere = self.atmosphere.get();
        let light_vp = shadow::light_view_projection(Vec3::from_array(sun), bounds, focus);
        let camera_depth = DepthProjection::new(vp, eye);
        for pass in FRAME_PASSES {
            match pass {
                Pass::SunShadows => self.sun_shadow.draw(&self.gl, meshes, &light_vp),
                Pass::ClearScene => self.clear_scene(&atmosphere),
                Pass::Sky => self.draw_sky(vp, &atmosphere, sun),
                Pass::Surface => self.draw_surface(meshes, vp, eye, &light_vp, &atmosphere),
                Pass::Reflections => self.draw_reflections(&camera_depth, eye, sun, &atmosphere),
                Pass::Sao => self.draw_sao(&camera_depth),
                Pass::Finish => self.present(size, &camera_depth, &atmosphere),
                // The remaining passes will run once their inputs and targets are available.
                Pass::RoofDepth
                | Pass::NearShadows
                | Pass::ZPrepass
                | Pass::LocalGi
                | Pass::AerialPerspective
                | Pass::BloomExtract
                | Pass::BloomBlur
                | Pass::Grade
                | Pass::TemporalResolve => {}
            }
        }
    }

    fn clear_scene(&self, atmosphere: &Atmosphere) {
        let gl = &self.gl;
        self.scene.bind_for_draw();
        gl.depth_mask(true);
        gl.clear_depth(1.0);
        gl.clear(Gl::DEPTH_BUFFER_BIT);
        let [r, g, b] = atmosphere.fog_radiance();
        gl.clear_bufferfv_with_f32_array(Gl::COLOR, 0, &[r, g, b, 0.0]);
        gl.clear_bufferfv_with_f32_array(Gl::COLOR, 1, &[0.0; 4]);
    }

    fn draw_surface(
        &self,
        meshes: &[&MeshGpu],
        vp: &Mat4,
        eye: Vec3,
        light_vp: &Mat4,
        atmosphere: &Atmosphere,
    ) {
        let gl = &self.gl;
        gl.enable(Gl::DEPTH_TEST);
        gl.depth_func(Gl::LEQUAL);
        gl.depth_mask(true);
        self.surface.bind();
        let [x, y, z] = self.sun_dir.get();
        gl.uniform3f(Some(&self.surface_light), x, y, z);
        gl.uniform1f(Some(&self.surface_sun_intensity), self.sun_intensity.get());
        gl.uniform3f(Some(&self.surface_cam), eye.x, eye.y, eye.z);
        let [r, g, b] = atmosphere.fog_radiance();
        gl.uniform3f(Some(&self.surface_fog), r, g, b);
        gl.uniform2f(
            Some(&self.surface_fog_range),
            atmosphere.fog_range.x,
            atmosphere.fog_range.y,
        );
        gl.uniform1f(Some(&self.surface_ambient), atmosphere.ambient_scale);
        gl.uniform1f(Some(&self.surface_wet), atmosphere.wet);
        gl.uniform_matrix4fv_with_f32_array(Some(&self.vp), false, &vp.to_cols_array());
        gl.uniform_matrix4fv_with_f32_array(
            Some(&self.surface_light_vp),
            false,
            &light_vp.to_cols_array(),
        );
        self.materials.bind();
        gl.active_texture(Gl::TEXTURE0 + SUN_SHADOW_UNIT as u32);
        gl.bind_texture(Gl::TEXTURE_2D, self.sun_shadow.depth());
        gl.uniform1i(Some(&self.surface_shadow), SUN_SHADOW_UNIT);
        for mesh in meshes {
            mesh.draw(gl);
        }
        gl.bind_texture(Gl::TEXTURE_2D, None);
    }

    fn draw_sky(&self, vp: &Mat4, atmosphere: &Atmosphere, sun: [f32; 3]) {
        let gl = &self.gl;
        // Draw the background with color writes only, before opaque geometry.
        gl.disable(Gl::DEPTH_TEST);
        gl.depth_mask(false);
        self.sky.bind();
        self.sky_uniforms.bind(gl, atmosphere, sun);
        gl.uniform_matrix3fv_with_f32_array(
            Some(&self.sky_ray_basis),
            false,
            &sky_ray_basis(vp).to_cols_array(),
        );
        self.draw_fullscreen();
    }

    fn draw_sao(&self, camera_depth: &DepthProjection) {
        self.sao.bind_for_draw(&self.gl, &self.scene, camera_depth);
        self.draw_fullscreen();
        self.gl.bind_texture(Gl::TEXTURE_2D, None);
    }

    fn draw_reflections(
        &self,
        camera: &DepthProjection,
        eye: Vec3,
        sun: [f32; 3],
        atmosphere: &Atmosphere,
    ) {
        let gl = &self.gl;
        self.reflection.bind_for_draw();
        self.ssr
            .bind_for_draw(gl, &self.scene, camera, eye, sun, atmosphere);
        self.draw_fullscreen();
        for unit in [SCENE_DEPTH_UNIT, RAY_SCENE_UNIT, 0] {
            gl.active_texture(Gl::TEXTURE0 + unit as u32);
            gl.bind_texture(Gl::TEXTURE_2D, None);
        }
    }

    fn present(
        &self,
        (width, height): (u32, u32),
        camera_depth: &DepthProjection,
        atmosphere: &Atmosphere,
    ) {
        let gl = &self.gl;
        gl.bind_framebuffer(Gl::DRAW_FRAMEBUFFER, None);
        gl.viewport(0, 0, width as i32, height as i32);
        gl.disable(Gl::DEPTH_TEST);
        self.present.bind();
        gl.active_texture(Gl::TEXTURE0);
        gl.bind_texture(Gl::TEXTURE_2D, self.scene.color());
        gl.uniform1i(Some(&self.scene_sampler), 0);
        gl.active_texture(Gl::TEXTURE0 + AMBIENT_UNIT as u32);
        gl.bind_texture(Gl::TEXTURE_2D, self.scene.ambient());
        gl.uniform1i(Some(&self.ambient_sampler), AMBIENT_UNIT);
        gl.active_texture(Gl::TEXTURE0 + OCCLUSION_UNIT as u32);
        gl.bind_texture(Gl::TEXTURE_2D, self.sao.occlusion());
        gl.uniform1i(Some(&self.occlusion_sampler), OCCLUSION_UNIT);
        gl.active_texture(Gl::TEXTURE0 + REFLECTION_UNIT as u32);
        gl.bind_texture(Gl::TEXTURE_2D, self.reflection.color());
        gl.uniform1i(Some(&self.reflection_sampler), REFLECTION_UNIT);
        let [r, g, b] = atmosphere.fog_radiance();
        gl.uniform3f(Some(&self.present_fog), r, g, b);
        gl.uniform1f(Some(&self.present_rain), atmosphere.rain);
        gl.uniform1f(Some(&self.present_time), self.time.get());
        self.present_depth
            .bind(gl, self.scene.depth(), camera_depth);
        self.draw_fullscreen();
        for unit in [
            REFLECTION_UNIT,
            SCENE_DEPTH_UNIT,
            OCCLUSION_UNIT,
            AMBIENT_UNIT,
            0,
        ] {
            gl.active_texture(Gl::TEXTURE0 + unit as u32);
            gl.bind_texture(Gl::TEXTURE_2D, None);
        }
    }

    fn draw_fullscreen(&self) {
        self.gl.bind_vertex_array(Some(&self.fullscreen));
        self.gl.draw_arrays(Gl::TRIANGLES, 0, 3);
        self.gl.bind_vertex_array(None);
    }
}

impl Drop for Pipeline {
    fn drop(&mut self) {
        self.gl.use_program(None);
        self.gl.delete_vertex_array(Some(&self.fullscreen));
    }
}

fn rain_phase(seconds: f32) -> f32 {
    if seconds.is_finite() && seconds >= 0.0 {
        seconds % RAIN_LOOP_SECONDS
    } else {
        0.0
    }
}

fn sky_ray_basis(vp: &Mat4) -> Mat3 {
    let inverse = vp.inverse();
    let z = inverse.z_axis;
    // Differentiate the unprojected point along clip-space Z. The numerator
    // gives the ray direction and remains finite for an infinite far plane.
    let direction = |p: Vec4| p.w * z.truncate() - z.w * p.truncate();
    Mat3::from_cols(
        direction(inverse.x_axis),
        direction(inverse.y_axis),
        direction(inverse.w_axis),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use dc_math::Vec3;

    #[test]
    fn rain_animation_wraps_elapsed_seconds_and_accepts_only_finite_time() {
        assert_eq!(rain_phase(0.0), 0.0);
        assert_eq!(rain_phase(6.25), 6.25);
        assert_eq!(rain_phase(16.0), 0.0);
        assert_eq!(rain_phase(3606.25), 6.25);
        assert_eq!(rain_phase(-1.0), 0.0);
        assert_eq!(rain_phase(f32::NAN), 0.0);
        assert_eq!(rain_phase(f32::INFINITY), 0.0);
    }

    #[test]
    fn perspective_sky_rays_follow_rotation_and_ignore_translation() {
        let direction = Vec3::new(1.0, 0.5, -1.0).normalize();
        let eye = Vec3::new(95.0, 55.0, -37.0);
        let fov = std::f32::consts::FRAC_PI_2;
        let projection = Mat4::perspective_infinite_rh(fov, 1.0, 0.5);
        let at_origin = projection * Mat4::look_to_rh(Vec3::ZERO, direction, Vec3::Y);
        let translated = projection * Mat4::look_to_rh(eye, direction, Vec3::Y);
        let center = Vec3::Z;
        let corner = Vec3::ONE;
        let origin_basis = sky_ray_basis(&at_origin);
        let translated_basis = sky_ray_basis(&translated);

        assert!((origin_basis * center)
            .normalize()
            .abs_diff_eq(direction, 1e-5));
        assert!((origin_basis * corner)
            .normalize()
            .abs_diff_eq((translated_basis * corner).normalize(), 1e-5,));
        assert!(
            ((origin_basis * corner).normalize().dot(direction) - 1.0 / 3.0_f32.sqrt()).abs()
                < 1e-5
        );
    }

    #[test]
    fn orthographic_sky_rays_are_parallel() {
        let direction = Vec3::new(0.5, -1.0, 1.0).normalize();
        let view = Mat4::look_to_rh(Vec3::new(9.0, 15.0, 3.0), direction, Vec3::Y);
        let projection = Mat4::orthographic_rh_gl(-3.0, 3.0, -2.0, 2.0, 1.0, 100.0);
        let ray_basis = sky_ray_basis(&(projection * view));

        for ndc in [Vec3::Z, Vec3::ONE, Vec3::new(-1.0, -1.0, 1.0)] {
            assert!((ray_basis * ndc).normalize().abs_diff_eq(direction, 1e-5));
        }
    }
}
