//! Solar geometry and the light it gives the district.
//!
//! Everything here is a pure function of the hour of day and the continuous
//! weather state, so the renderer can ask for a fresh [`Sky`] at any time
//! without advancing the simulation.

use crate::math;
use crate::weather::WeatherState;

const TAU: f64 = std::f64::consts::TAU;

/// Light scattered by the moon into the shadows at night.
const MOON_FILL: [f64; 3] = [0.023, 0.038, 0.064];
/// Colour of the night air (haze at night).
const NIGHT_AIR: [f64; 3] = [0.018, 0.035, 0.069];

/// Render-facing snapshot of the sky: what the renderer needs to light a
/// frame. Directions are unit vectors, colours are linear RGB (the key light
/// is HDR, above 1 at noon), the remaining fields are 0..1 amounts.
#[repr(C)]
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Sky {
    /// Direction towards the sun (below the horizon at night).
    pub sun: [f32; 3],
    /// Direction towards the moon; it rides low on its own arc.
    pub moon: [f32; 3],
    /// Direction of the shadow-casting light: the sun by day, the moon by
    /// night, with its height clamped to at least 0.083 before normalizing
    /// so it never dips below about 4.3° above the horizon.
    pub light: [f32; 3],
    /// Key (direct) light colour.
    pub key: [f32; 3],
    /// Fill (ambient / sky) light colour.
    pub fill: [f32; 3],
    /// Haze / fog colour.
    pub haze: [f32; 3],
    /// Daylight factor: 0 at night, 1 in full day.
    pub day: f32,
    /// Golden-hour factor around sunrise and sunset.
    pub dusk: f32,
    /// How much the street lamps glow.
    pub lamps: f32,
    /// Cloud cover.
    pub cloud: f32,
    /// Rain intensity.
    pub rain: f32,
    /// Mist density.
    pub mist: f32,
    /// Ground wetness.
    pub wet: f32,
}

/// Smoothstep of `v` between `a` and `b`, clamped to 0..1.
#[inline]
fn ramp(v: f64, a: f64, b: f64) -> f64 {
    let k = ((v - a) / (b - a)).clamp(0.0, 1.0);
    k * k * (3.0 - 2.0 * k)
}

#[inline]
fn normalize(v: [f64; 3]) -> [f64; 3] {
    let length = (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt();
    [v[0] / length, v[1] / length, v[2] / length]
}

#[inline]
fn to_f32(v: [f64; 3]) -> [f32; 3] {
    [v[0] as f32, v[1] as f32, v[2] as f32]
}

/// Evaluate the sky for `hour` (0..24) and the weather `state`.
pub fn evaluate(hour: f64, state: WeatherState) -> Sky {
    let WeatherState {
        cloud,
        rain,
        mist,
        wet,
    } = state;

    // A continuous solar arc (sunrise 06:00, sunset 18:00) and an independent
    // low moon over the district.
    let phase = TAU * (hour - 6.0) / 24.0;
    let (sin_phase, cos_phase) = math::sin_cos(phase);
    let sun = normalize([cos_phase * 0.536, sin_phase * 1.137, -0.884]);
    let (_, cos_moon) = math::sin_cos(phase + 0.98);
    let (_, cos_moon2) = math::sin_cos(phase * 2.0 + 0.34);
    let moon = normalize([0.37 * cos_moon + 0.187, 0.432 + 0.144 * cos_moon2, -1.0]);

    let alt = sun[1];
    let day = ramp(alt, -0.263, 0.123);
    let dusk = (1.0 - ramp(alt, 0.045, 0.43)) * ramp(alt, -0.276, 0.052);
    let lamps = (1.0 - ramp(alt, -0.043, 0.333)).max(rain * 0.49 * cloud);

    // Both direct sources fall to zero when the shadow camera switches sides.
    // The remaining twilight comes from the sky, not a below-horizon sun.
    let grey = cloud;
    let elevation = ramp(alt, 0.0, 0.088);
    let mut light = if alt > 0.0 { sun } else { moon };
    light[1] = light[1].max(0.083);
    let light = normalize(light);

    let solar = (1.0 - grey * 0.947) * (1.0 - mist * 0.6) * elevation;
    let night =
        (1.0 - day) * (1.0 - ramp(alt, -0.19, 0.0)) * (1.0 - 0.9 * grey) * (1.0 - 0.72 * mist);
    let key = [
        (2.64 + 0.18 * dusk) * solar + 0.039 * night,
        (2.304 - 0.72 * dusk) * solar + 0.055 * night,
        (2.02 - 0.91 * dusk) * solar + 0.094 * night,
    ];

    let daylight = day * (0.58 + 0.42 * day);
    let fill_scale = 0.86 * daylight * (1.0 - 0.224 * grey - 0.081 * rain);
    let moon_scale = (1.0 - daylight) * (1.0 - 0.24 * grey);
    let fill = [
        (0.392 + grey * 0.041 + 0.018 * dusk) * fill_scale + MOON_FILL[0] * moon_scale,
        (0.529 - 0.086 * grey) * fill_scale + MOON_FILL[1] * moon_scale,
        (0.716 - 0.206 * grey - 0.12 * dusk) * fill_scale + MOON_FILL[2] * moon_scale,
    ];

    let air_scale = (1.0 - daylight) * (1.0 - 0.22 * grey);
    let haze = [
        (0.55 + 0.13 * dusk - 0.25 * grey) * daylight + NIGHT_AIR[0] * air_scale,
        (0.657 - 0.135 * dusk - 0.20 * grey) * daylight + NIGHT_AIR[1] * air_scale,
        (0.766 - 0.25 * dusk - 0.17 * grey) * daylight + NIGHT_AIR[2] * air_scale,
    ];

    Sky {
        sun: to_f32(sun),
        moon: to_f32(moon),
        light: to_f32(light),
        key: to_f32(key),
        fill: to_f32(fill),
        haze: to_f32(haze),
        day: day as f32,
        dusk: dusk as f32,
        lamps: lamps as f32,
        cloud: cloud as f32,
        rain: rain as f32,
        mist: mist as f32,
        wet: wet as f32,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::weather::Weather;

    fn clear() -> WeatherState {
        Weather::Clear.target()
    }

    fn unit(v: [f32; 3]) -> f32 {
        (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt()
    }

    #[test]
    fn ramp_is_clamped_smoothstep() {
        assert_eq!(ramp(-1.0, 0.0, 1.0), 0.0);
        assert_eq!(ramp(2.0, 0.0, 1.0), 1.0);
        assert_eq!(ramp(0.5, 0.0, 1.0), 0.5);
        assert_eq!(ramp(0.25, 0.0, 1.0), 0.15625);
    }

    #[test]
    fn directions_are_unit_and_light_stays_above_horizon() {
        for half in 0..96 {
            let hour = half as f64 / 4.0;
            let sky = evaluate(hour, WeatherState::INITIAL);
            for v in [sky.sun, sky.moon, sky.light] {
                assert!((unit(v) - 1.0).abs() < 1e-5, "hour {hour}: {v:?}");
            }
            assert!(sky.light[1] >= 0.075, "hour {hour}: {}", sky.light[1]);
        }
    }

    #[test]
    fn sun_rises_at_six_and_sets_at_eighteen() {
        let clear = clear();
        let at = |hour: f64| evaluate(hour, clear).sun[1];
        assert!(at(6.0).abs() < 1e-6);
        assert!(at(18.0).abs() < 1e-6);
        assert!(at(12.0) > 0.7);
        assert!(at(0.0) < -0.7);
    }

    #[test]
    fn day_night_and_lamps_follow_the_sun() {
        let clear = clear();
        let noon = evaluate(12.0, clear);
        let midnight = evaluate(0.0, clear);
        assert_eq!(noon.day, 1.0);
        assert_eq!(midnight.day, 0.0);
        assert_eq!(noon.lamps, 0.0);
        assert_eq!(midnight.lamps, 1.0);
        assert!(noon.key[0] > 2.0);
        assert!(midnight.key[0] < 0.05);
        assert!(
            midnight.key[2] > midnight.key[0],
            "night key light is bluish"
        );
        // Sunset is at 18:00; the golden hour peaks just before it.
        let dusk = evaluate(17.5, clear);
        assert!(dusk.dusk > 0.5 && dusk.day > 0.5);
        assert_eq!(evaluate(12.0, clear).dusk, 0.0);
        assert_eq!(evaluate(0.0, clear).dusk, 0.0);
    }

    #[test]
    fn rain_darkens_the_day_and_lights_the_lamps() {
        let clear = evaluate(12.0, clear());
        let rain = evaluate(12.0, Weather::Rain.target());
        assert!(rain.key[0] < clear.key[0] * 0.2);
        assert!(rain.fill[0] < clear.fill[0]);
        assert!(rain.lamps > 0.4);
        assert!(rain.haze[0] < clear.haze[0]);
    }

    #[test]
    fn sky_is_a_pure_function_of_hour_and_state() {
        let a = evaluate(
            9.25,
            WeatherState {
                cloud: 0.4,
                rain: 0.1,
                mist: 0.2,
                wet: 0.3,
            },
        );
        let b = evaluate(
            9.25,
            WeatherState {
                cloud: 0.4,
                rain: 0.1,
                mist: 0.2,
                wet: 0.3,
            },
        );
        assert_eq!(a, b);
        assert_ne!(
            a,
            evaluate(
                9.5,
                WeatherState {
                    cloud: 0.4,
                    rain: 0.1,
                    mist: 0.2,
                    wet: 0.3
                }
            )
        );
    }
}
