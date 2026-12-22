use dc_math::Vec3;
use wasm_bindgen::JsValue;
use web_sys::{WebGl2RenderingContext as Gl, WebGlUniformLocation};

use crate::{
    program::Program,
    sao::{DepthProjection, DepthUniforms},
    shaders,
    target::RenderTarget,
};

const RAY_STEPS: i32 = 40;
const RAY_DISTANCE: f32 = 104.0;

pub(crate) struct Ssr {
    program: Program,
    depth: DepthUniforms,
    scene: WebGlUniformLocation,
    camera_vp: WebGlUniformLocation,
    eye: WebGlUniformLocation,
    sun: WebGlUniformLocation,
}

impl Ssr {
    pub(crate) fn new(gl: &Gl) -> Result<Self, JsValue> {
        let program = Program::new(
            gl,
            "SSR",
            shaders::FULLSCREEN_VERTEX,
            shaders::REFLECTION_FRAGMENT,
        )?;
        let ray_steps = program.uniform("uRaySteps")?;
        let ray_distance = program.uniform("uRayDistance")?;
        program.bind();
        gl.uniform1i(Some(&ray_steps), RAY_STEPS);
        gl.uniform1f(Some(&ray_distance), RAY_DISTANCE);
        gl.use_program(None);
        Ok(Self {
            depth: DepthUniforms::new(&program)?,
            scene: program.uniform("uScene")?,
            camera_vp: program.uniform("uCameraVP")?,
            eye: program.uniform("uEye")?,
            sun: program.uniform("uLightDir")?,
            program,
        })
    }

    pub(crate) fn bind_for_draw(
        &self,
        gl: &Gl,
        scene: &RenderTarget,
        target: &RenderTarget,
        camera: &DepthProjection,
        eye: Vec3,
        sun: [f32; 3],
    ) {
        target.bind_for_draw();
        gl.disable(Gl::DEPTH_TEST);
        gl.depth_mask(false);
        self.program.bind();
        gl.active_texture(Gl::TEXTURE0);
        gl.bind_texture(Gl::TEXTURE_2D, scene.color());
        gl.uniform1i(Some(&self.scene), 0);
        self.depth.bind(gl, scene.depth(), camera);
        gl.uniform_matrix4fv_with_f32_array(
            Some(&self.camera_vp),
            false,
            &camera.camera_relative_vp.to_cols_array(),
        );
        gl.uniform3f(Some(&self.eye), eye.x, eye.y, eye.z);
        gl.uniform3f(Some(&self.sun), sun[0], sun[1], sun[2]);
    }
}
