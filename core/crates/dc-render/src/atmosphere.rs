use dc_math::{Mat3, Vec2, Vec3};
use wasm_bindgen::JsValue;
use web_sys::{WebGl2RenderingContext as Gl, WebGlUniformLocation};

use crate::program::Program;

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Atmosphere {
    sky_palette: Mat3,
    sky_glow: f32,
    pub(crate) fog_range: Vec2,
    pub(crate) ambient_scale: f32,
    pub(crate) wet: f32,
    pub(crate) rain: f32,
}

impl Default for Atmosphere {
    fn default() -> Self {
        Self::from_weather(1.0, 0.0, 0.0, 0.0, 0.0)
    }
}

impl Atmosphere {
    pub(crate) fn from_weather(day: f32, cloud: f32, rain: f32, mist: f32, wet: f32) -> Self {
        let day = unit(day, 1.0);
        let cloud = unit(cloud, 0.0);
        let rain = unit(rain, 0.0);
        let mist = unit(mist, 0.0);

        let tint = |clear: [f32; 3], overcast, storm, pale| {
            Vec3::from_array(clear)
                .lerp(Vec3::from_array(overcast), cloud)
                .lerp(Vec3::from_array(storm), rain * 0.82)
                .lerp(Vec3::from_array(pale), mist * 0.90)
        };
        let horizon = tint(
            [0.60, 0.69, 0.80],
            [0.49, 0.54, 0.61],
            [0.36, 0.41, 0.49],
            [0.74, 0.77, 0.80],
        );
        let zenith = tint(
            [0.24, 0.43, 0.67],
            [0.34, 0.39, 0.47],
            [0.25, 0.31, 0.40],
            [0.60, 0.65, 0.70],
        );
        let low_haze = tint(
            [0.43, 0.54, 0.68],
            [0.39, 0.45, 0.53],
            [0.31, 0.36, 0.44],
            [0.68, 0.72, 0.76],
        );

        // Mist thickens quickly. Combine it with rain without collapsing the fog band.
        let mist_density = mist * (2.0 - mist);
        let density = 1.0 - (1.0 - 0.88 * rain) * (1.0 - mist_density);
        Self {
            sky_palette: Mat3::from_cols(horizon, zenith, low_haze),
            sky_glow: (1.0 - 0.82 * cloud) * (1.0 - 0.85 * rain) * (1.0 - 0.45 * mist),
            fog_range: Vec2::new(210.0, 480.0).lerp(Vec2::new(72.0, 250.0), density),
            ambient_scale: 0.78 + 0.22 * day,
            wet: unit(wet, 0.0),
            rain,
        }
    }

    pub(crate) fn fog_color(&self) -> [f32; 3] {
        self.sky_palette.x_axis.to_array()
    }

    pub(crate) fn fog_radiance(&self) -> [f32; 3] {
        self.fog_color().map(srgb_channel_to_linear)
    }
}

pub(crate) fn srgb_channel_to_linear(c: f32) -> f32 {
    if c <= 0.04045 {
        c / 12.92
    } else {
        ((c + 0.055) / 1.055).powf(2.4)
    }
}

fn unit(value: f32, default: f32) -> f32 {
    if value.is_finite() {
        value.clamp(0.0, 1.0)
    } else {
        default
    }
}

/// The visible sky and reflection fallback consume the same palette.
pub(crate) struct SkyUniforms {
    palette: WebGlUniformLocation,
    glow: WebGlUniformLocation,
    light: WebGlUniformLocation,
}

impl SkyUniforms {
    pub(crate) fn new(program: &Program) -> Result<Self, JsValue> {
        Ok(Self {
            palette: program.uniform("uSkyPalette")?,
            glow: program.uniform("uSkyGlow")?,
            light: program.uniform("uLightDir")?,
        })
    }

    pub(crate) fn bind(&self, gl: &Gl, atmosphere: &Atmosphere, [x, y, z]: [f32; 3]) {
        let palette = atmosphere
            .sky_palette
            .to_cols_array()
            .map(srgb_channel_to_linear);
        gl.uniform_matrix3fv_with_f32_array(Some(&self.palette), false, &palette);
        gl.uniform1f(Some(&self.glow), atmosphere.sky_glow);
        gl.uniform3f(Some(&self.light), x, y, z);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_reproduce_the_clear_day_palette_and_fog() {
        let clear = Atmosphere::default();
        assert_eq!(clear.fog_color(), [0.60, 0.69, 0.80]);
        assert_eq!(clear.sky_palette.y_axis, Vec3::new(0.24, 0.43, 0.67));
        assert_eq!(clear.sky_palette.z_axis, Vec3::new(0.43, 0.54, 0.68));
        assert_eq!(clear.fog_range, Vec2::new(210.0, 480.0));
        assert_eq!(clear.sky_glow, 1.0);
        assert_eq!(clear.ambient_scale, 1.0);
        assert_eq!(clear.wet, 0.0);
        assert_eq!(clear.rain, 0.0);
    }

    #[test]
    fn fog_radiance_decodes_the_authored_srgb_horizon() {
        let clear = Vec3::from_array(Atmosphere::default().fog_radiance());
        assert!(clear.abs_diff_eq(Vec3::new(0.31855, 0.43388, 0.60383), 0.00002));
        assert_eq!(srgb_channel_to_linear(0.0), 0.0);
        assert_eq!(srgb_channel_to_linear(1.0), 1.0);
    }

    #[test]
    fn rain_and_mist_move_fog_closer_without_inverting_the_range() {
        for (rain_full, mist_full, end) in [(1.0, 0.0, 277.6), (0.0, 1.0, 250.0), (1.0, 1.0, 250.0)]
        {
            let mut previous = Atmosphere::default().fog_range;
            for i in 0..=10 {
                let t = i as f32 / 10.0;
                let range =
                    Atmosphere::from_weather(1.0, 0.0, t * rain_full, t * mist_full, 0.0).fog_range;
                assert!(range.x <= previous.x && range.y <= previous.y);
                assert!(range.x >= 72.0 && range.y - range.x >= 177.99);
                previous = range;
            }
            assert!((previous.y - end).abs() < 1e-4);
        }
    }

    #[test]
    fn storms_dim_the_horizon_and_mist_pulls_it_toward_pale_gray() {
        let clear = Atmosphere::default();
        let overcast = Atmosphere::from_weather(1.0, 1.0, 0.0, 0.0, 0.0);
        let storm = Atmosphere::from_weather(1.0, 1.0, 1.0, 0.0, 1.0);
        let mist = Atmosphere::from_weather(1.0, 1.0, 1.0, 1.0, 1.0);

        for channel in 0..3 {
            assert!(overcast.fog_color()[channel] < clear.fog_color()[channel]);
            assert!(storm.fog_color()[channel] < overcast.fog_color()[channel]);
            assert!(mist.fog_color()[channel] > storm.fog_color()[channel]);
        }
        assert!(
            mist.sky_palette.x_axis.max_element() - mist.sky_palette.x_axis.min_element() < 0.08
        );
        assert!(mist.sky_glow < storm.sky_glow && storm.sky_glow < overcast.sky_glow);
    }

    #[test]
    fn input_is_bounded_and_night_keeps_ambient_light() {
        let atmosphere = Atmosphere::from_weather(-1.0, 2.0, f32::NAN, f32::INFINITY, 1.7);
        assert_eq!(
            atmosphere,
            Atmosphere::from_weather(0.0, 1.0, 0.0, 0.0, 1.0)
        );
        assert_eq!(atmosphere.ambient_scale, 0.78);
        assert_eq!(atmosphere.wet, 1.0);
        assert_eq!(atmosphere.rain, 0.0);
        assert_eq!(Atmosphere::from_weather(1.0, 0.0, 0.4, 0.0, 0.0).rain, 0.4);
        assert_eq!(Atmosphere::from_weather(1.0, 0.0, 3.0, 0.0, 0.0).rain, 1.0);
    }
}
