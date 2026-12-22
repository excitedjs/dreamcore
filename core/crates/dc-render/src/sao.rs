use dc_math::{Mat4, Vec2, Vec3};
use wasm_bindgen::JsValue;
use web_sys::{WebGl2RenderingContext as Gl, WebGlTexture, WebGlUniformLocation};

use crate::{program::Program, shaders, target::RenderTarget};

pub(crate) const SCENE_DEPTH_UNIT: i32 = 3;

pub(crate) struct Sao {
    target: RenderTarget,
    program: Program,
    depth: DepthUniforms,
    size: WebGlUniformLocation,
}

impl Sao {
    pub(crate) fn new(gl: &Gl, size: (u32, u32)) -> Result<Self, JsValue> {
        let program = Program::new(gl, "SAO", shaders::FULLSCREEN_VERTEX, shaders::SAO_FRAGMENT)?;
        let depth = DepthUniforms::new(&program)?;
        let size_uniform = program.uniform("uAoSize")?;
        let target = RenderTarget::occlusion(gl, half_resolution(size))?;
        Ok(Self {
            target,
            program,
            depth,
            size: size_uniform,
        })
    }

    pub(crate) fn resize(&mut self, size: (u32, u32)) -> Result<(), JsValue> {
        self.target.resize(half_resolution(size))
    }

    pub(crate) fn bind_for_draw(&self, gl: &Gl, scene: &RenderTarget, camera: &DepthProjection) {
        self.target.bind_for_draw();
        gl.disable(Gl::DEPTH_TEST);
        gl.depth_mask(false);
        self.program.bind();
        self.depth.bind(gl, scene.depth(), camera);
        let (width, height) = self.target.size();
        gl.uniform2i(Some(&self.size), width as i32, height as i32);
    }

    pub(crate) fn occlusion(&self) -> Option<&WebGlTexture> {
        self.target.color()
    }
}

fn half_resolution((width, height): (u32, u32)) -> (u32, u32) {
    (width.div_ceil(2), height.div_ceil(2))
}

/// Reconstruct camera-relative positions from actual WebGL window depth.
/// The positions retain world orientation, which preserves angles and distances.
pub(crate) struct DepthProjection {
    pub(crate) camera_relative_vp: Mat4,
    inverse_vp: Mat4,
    uv_scale: Vec2,
}

impl DepthProjection {
    pub(crate) fn new(vp: &Mat4, eye: Vec3) -> Self {
        let camera_relative_vp = *vp * Mat4::from_translation(eye);
        let rows = camera_relative_vp.transpose();
        Self {
            camera_relative_vp,
            inverse_vp: camera_relative_vp.inverse(),
            uv_scale: 0.5
                * Vec2::new(
                    rows.x_axis.truncate().length(),
                    rows.y_axis.truncate().length(),
                ),
        }
    }
}

pub(crate) struct DepthUniforms {
    depth: WebGlUniformLocation,
    inverse_vp: WebGlUniformLocation,
    uv_scale: WebGlUniformLocation,
}

impl DepthUniforms {
    pub(crate) fn new(program: &Program) -> Result<Self, JsValue> {
        Ok(Self {
            depth: program.uniform("uSceneDepth")?,
            inverse_vp: program.uniform("uInvCameraVP")?,
            uv_scale: program.uniform("uProjectionScale")?,
        })
    }

    pub(crate) fn bind(&self, gl: &Gl, texture: Option<&WebGlTexture>, camera: &DepthProjection) {
        gl.active_texture(Gl::TEXTURE0 + SCENE_DEPTH_UNIT as u32);
        gl.bind_texture(Gl::TEXTURE_2D, texture);
        gl.uniform1i(Some(&self.depth), SCENE_DEPTH_UNIT);
        gl.uniform_matrix4fv_with_f32_array(
            Some(&self.inverse_vp),
            false,
            &camera.inverse_vp.to_cols_array(),
        );
        gl.uniform2f(Some(&self.uv_scale), camera.uv_scale.x, camera.uv_scale.y);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reconstructs_camera_relative_positions_from_webgl_depth() {
        let eye = Vec3::new(205.0, 110.0, 150.0);
        let view = Mat4::look_at_rh(eye, Vec3::ZERO, Vec3::Y);
        let projection = Mat4::perspective_rh(48_f32.to_radians(), 16.0 / 9.0, 0.5, 900.0);
        let vp = projection * view;
        let depth = DepthProjection::new(&vp, eye);
        let world_point = Vec3::new(12.0, 4.0, -27.0);
        let ndc = vp.project_point3(world_point);
        let window = ndc * 0.5 + Vec3::splat(0.5);
        let reconstructed = depth.inverse_vp.project_point3(window * 2.0 - Vec3::ONE);

        assert!(
            reconstructed.abs_diff_eq(world_point - eye, 0.025),
            "{reconstructed:?}"
        );
    }

    #[test]
    fn clip_space_reflection_segment_matches_world_projection() {
        let eye = Vec3::new(175.0, 45.0, 290.0);
        let view = Mat4::look_at_rh(eye, Vec3::new(160.0, 2.0, 210.0), Vec3::Y);
        let vp = Mat4::perspective_rh(48_f32.to_radians(), 16.0 / 9.0, 0.5, 900.0) * view;
        let projection = DepthProjection::new(&vp, eye);
        let surface = Vec3::new(160.0, 2.0, 210.0);
        let incident = (surface - eye).normalize();
        let reflected = incident - 2.0 * incident.dot(Vec3::Y) * Vec3::Y;
        let clip_start = projection.camera_relative_vp * (surface - eye).extend(1.0);
        let clip_direction = projection.camera_relative_vp * reflected.extend(0.0);

        for t in [0.0, 4.0, 29.0, 104.0] {
            let clip = clip_start + clip_direction * t;
            assert!((clip.truncate() / clip.w)
                .abs_diff_eq(vp.project_point3(surface + reflected * t), 1e-6));
        }
        assert!(reflected.y > 0.0);
    }

    #[test]
    fn projected_sample_radius_matches_perspective_and_orthographic_projection() {
        let eye = Vec3::new(20.0, 3.0, 80.0);
        let view = Mat4::look_at_rh(eye, eye - Vec3::Z, Vec3::Y);
        let perspective = Mat4::perspective_rh(48_f32.to_radians(), 16.0 / 9.0, 0.5, 900.0);
        let ortho = Mat4::orthographic_rh_gl(-80.0, 80.0, -45.0, 45.0, 0.5, 900.0);

        for projection in [perspective, ortho] {
            let vp = projection * view;
            let depth = DepthProjection::new(&vp, eye);
            let point = eye - 125.0 * Vec3::Z;
            let clip = vp * point.extend(1.0);
            let projected = vp.project_point3(point + Vec3::new(3.2, 3.2, 0.0));
            let expected_uv = 0.5 * (projected.truncate() - (clip.truncate() / clip.w).truncate());
            assert!((depth.uv_scale * 3.2 / clip.w).abs_diff_eq(expected_uv, 1e-6));
        }
    }

    #[test]
    fn half_resolution_rounds_up_for_odd_and_single_pixel_extents() {
        assert_eq!(half_resolution((1280, 720)), (640, 360));
        assert_eq!(half_resolution((1281, 719)), (641, 360));
        assert_eq!(half_resolution((1, 1)), (1, 1));
    }
}
