use dc_math::{Mat4, Vec3};
use wasm_bindgen::JsValue;
use web_sys::{WebGl2RenderingContext as Gl, WebGlTexture, WebGlUniformLocation};

use crate::{program::Program, shaders, target::RenderTarget, MeshGpu};

const RESOLUTION: u32 = 2048;
const SHELF_HALF_EXTENT: f32 = 160.0;
const VOLUME_PADDING: f32 = 4.0;

pub(crate) struct SunShadow {
    target: RenderTarget,
    program: Program,
    light_vp: WebGlUniformLocation,
}

impl SunShadow {
    pub(crate) fn new(gl: &Gl) -> Result<Self, JsValue> {
        let program = Program::new(
            gl,
            "sun shadow",
            shaders::SHADOW_VERTEX,
            shaders::SHADOW_FRAGMENT,
        )?;
        let light_vp = program.uniform("uLightVP")?;
        let target = RenderTarget::depth_only(gl, RESOLUTION, RESOLUTION)?;
        Ok(Self {
            target,
            program,
            light_vp,
        })
    }

    pub(crate) fn draw(&self, gl: &Gl, meshes: &[&MeshGpu], light_vp: &Mat4) {
        self.target.bind_for_draw();
        gl.enable(Gl::DEPTH_TEST);
        gl.depth_func(Gl::LESS);
        gl.depth_mask(true);
        gl.clear_depth(1.0);
        gl.clear(Gl::DEPTH_BUFFER_BIT);

        // Move stored depths away from the light in proportion to raster slope.
        gl.enable(Gl::POLYGON_OFFSET_FILL);
        gl.polygon_offset(2.0, 2.0);
        self.program.bind();
        gl.uniform_matrix4fv_with_f32_array(Some(&self.light_vp), false, &light_vp.to_cols_array());
        for mesh in meshes {
            mesh.draw(gl);
        }
        gl.disable(Gl::POLYGON_OFFSET_FILL);
    }

    pub(crate) fn depth(&self) -> Option<&WebGlTexture> {
        self.target.depth()
    }
}

/// Fit the area around the focus in light-space XY. Use the whole scene depth
/// range to include uphill casters that can shade that area.
pub(crate) fn light_view_projection(
    sun_direction: Vec3,
    (min, max): (Vec3, Vec3),
    focus: Vec3,
) -> Mat4 {
    let sun_direction = sun_direction.normalize();
    let mesh_center = (min + max) * 0.5;
    let mesh_half = (max - min) * 0.5;
    let shelf_center = Vec3::new(focus.x, mesh_center.y, focus.z);
    let shelf_half = Vec3::new(SHELF_HALF_EXTENT, mesh_half.y, SHELF_HALF_EXTENT);

    let up = if sun_direction.y.abs() > 0.98 {
        Vec3::Z
    } else {
        Vec3::Y
    };
    let view = Mat4::look_to_rh(shelf_center, -sun_direction, up);
    let axes = view.transpose();
    let half_width = axes.x_axis.truncate().abs().dot(shelf_half) + VOLUME_PADDING;
    let half_height = axes.y_axis.truncate().abs().dot(shelf_half) + VOLUME_PADDING;
    let half_depth = sun_direction.abs().dot(mesh_half) + VOLUME_PADDING;
    let center_depth = -view.transform_point3(mesh_center).z;

    Mat4::orthographic_rh_gl(
        -half_width,
        half_width,
        -half_height,
        half_height,
        center_depth - half_depth,
        center_depth + half_depth,
    ) * view
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn light_volume_contains_the_shelf_and_all_caster_depths() {
        let min = Vec3::new(-250.0, 22.0, -250.0);
        let max = Vec3::new(250.0, 143.0, 250.0);
        let vp = light_view_projection(Vec3::new(0.45, 0.82, 0.36), (min, max), Vec3::ZERO);

        for y in [min.y, max.y] {
            for x in [-SHELF_HALF_EXTENT, SHELF_HALF_EXTENT] {
                for z in [-SHELF_HALF_EXTENT, SHELF_HALF_EXTENT] {
                    let clip = vp.transform_point3(Vec3::new(x, y, z));
                    assert!(clip.abs().max_element() < 1.0, "shelf corner: {clip:?}");
                }
            }
            for x in [min.x, max.x] {
                for z in [min.z, max.z] {
                    let clip = vp.transform_point3(Vec3::new(x, y, z));
                    assert!(clip.z.abs() < 1.0, "caster depth: {clip:?}");
                }
            }
        }
    }

    #[test]
    fn a_sunward_caster_maps_to_the_same_texel_at_smaller_depth() {
        let bounds = (
            Vec3::new(-250.0, 22.0, -250.0),
            Vec3::new(250.0, 143.0, 250.0),
        );
        for sun in [Vec3::new(0.45, 0.82, 0.36).normalize(), Vec3::Y] {
            let vp = light_view_projection(sun, bounds, Vec3::ZERO);
            let receiver = Vec3::new(10.0, 28.0, 12.0);
            let caster_clip = vp.transform_point3(receiver + sun * 10.0);
            let receiver_clip = vp.transform_point3(receiver);
            assert!((caster_clip.x - receiver_clip.x).abs() < 1e-6);
            assert!((caster_clip.y - receiver_clip.y).abs() < 1e-6);
            assert!(caster_clip.z < receiver_clip.z);
        }
    }

    #[test]
    fn shadow_volume_follows_focus_and_still_contains_all_caster_depths() {
        let min = Vec3::new(-100.0, 22.0, -100.0);
        let max = Vec3::new(750.0, 143.0, 640.0);
        let focus = Vec3::new(520.0, 29.0, 470.0);
        let vp = light_view_projection(Vec3::new(0.45, 0.82, 0.36), (min, max), focus);
        for y in [min.y, max.y] {
            for x in [focus.x - SHELF_HALF_EXTENT, focus.x + SHELF_HALF_EXTENT] {
                for z in [focus.z - SHELF_HALF_EXTENT, focus.z + SHELF_HALF_EXTENT] {
                    let clip = vp.transform_point3(Vec3::new(x, y, z));
                    assert!(clip.x.abs() < 1.0 && clip.y.abs() < 1.0, "{clip:?}");
                }
            }
        }
        assert!(vp.transform_point3(min).z.abs() < 1.0);
        assert!(vp.transform_point3(max).z.abs() < 1.0);
    }
}
