//! Weather kinds and the continuous state they relax towards.

use crate::math;

/// One of the four weather kinds. The discriminants are the indices used by
/// the UI (`data-weather`) and by the legacy `weatherNames`.
#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Weather {
    /// 晴朗
    Clear = 0,
    /// 多云
    Cloudy = 1,
    /// 夏雨
    Rain = 2,
    /// 薄雾
    Mist = 3,
}

/// Relaxation rate (1/s) of cloud, rain and mist towards their target while
/// the weather runs on its own schedule.
pub const RELAX_AUTO: f64 = 0.16;
/// Relaxation rate (1/s) after the weather was set by hand: a front moves
/// through in a couple of seconds.
pub const RELAX_MANUAL: f64 = 1.48;
/// Time constant (s) for the ground to get wet.
pub const WETTING_TAU: f64 = 4.2;
/// Time constant (s) for the ground to dry under the automatic schedule.
pub const DRYING_TAU_AUTO: f64 = 205.0;
/// Time constant (s) for the ground to dry after a manual change.
pub const DRYING_TAU_MANUAL: f64 = 31.0;

impl Weather {
    /// Every kind, in index order.
    pub const ALL: [Weather; 4] = [
        Weather::Clear,
        Weather::Cloudy,
        Weather::Rain,
        Weather::Mist,
    ];

    /// Index of the kind in [`Weather::ALL`].
    pub const fn index(self) -> u8 {
        self as u8
    }

    /// Inverse of [`Weather::index`].
    pub fn from_index(index: u8) -> Option<Weather> {
        Weather::ALL.get(index as usize).copied()
    }

    /// Display name, as shown in the UI.
    pub const fn label(self) -> &'static str {
        match self {
            Weather::Clear => "晴朗",
            Weather::Cloudy => "多云",
            Weather::Rain => "夏雨",
            Weather::Mist => "薄雾",
        }
    }

    /// Nominal duration (s) of a stage with this weather; a seeded front
    /// scales it by a random factor.
    pub const fn base_seconds(self) -> f64 {
        match self {
            Weather::Clear => 113.0,
            Weather::Cloudy => 43.0,
            Weather::Rain => 65.0,
            Weather::Mist => 77.0,
        }
    }

    /// The state this weather settles at.
    pub const fn target(self) -> WeatherState {
        match self {
            Weather::Clear => WeatherState {
                cloud: 0.016,
                rain: 0.0,
                mist: 0.015,
                wet: 0.019,
            },
            Weather::Cloudy => WeatherState {
                cloud: 0.725,
                rain: 0.0,
                mist: 0.076,
                wet: 0.31,
            },
            Weather::Rain => WeatherState {
                cloud: 0.984,
                rain: 1.0,
                mist: 0.171,
                wet: 1.0,
            },
            Weather::Mist => WeatherState {
                cloud: 0.324,
                rain: 0.0,
                mist: 0.715,
                wet: 0.558,
            },
        }
    }
}

/// Continuous weather state; every channel is a 0..1 amount.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct WeatherState {
    /// Cloud cover.
    pub cloud: f64,
    /// Rain intensity.
    pub rain: f64,
    /// Mist / haze density.
    pub mist: f64,
    /// Ground wetness.
    pub wet: f64,
}

impl WeatherState {
    /// The state a fresh atmosphere starts from.
    pub const INITIAL: WeatherState = WeatherState {
        cloud: 0.059,
        rain: 0.0,
        mist: 0.021,
        wet: 0.60,
    };

    /// Move towards `target` over `dt` seconds. Cloud, rain and mist share one
    /// exponential rate; the ground wets quickly but dries slowly.
    pub fn relax_toward(&mut self, target: WeatherState, dt: f64, auto: bool) {
        let k = 1.0 - math::exp(-dt * if auto { RELAX_AUTO } else { RELAX_MANUAL });
        self.cloud = mix(self.cloud, target.cloud, k);
        self.rain = mix(self.rain, target.rain, k);
        self.mist = mix(self.mist, target.mist, k);

        let tau = if target.wet > self.wet {
            WETTING_TAU
        } else if auto {
            DRYING_TAU_AUTO
        } else {
            DRYING_TAU_MANUAL
        };
        self.wet = mix(self.wet, target.wet, 1.0 - math::exp(-dt / tau));
    }
}

#[inline]
fn mix(a: f64, b: f64, k: f64) -> f64 {
    a * (1.0 - k) + b * k
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn indices_round_trip() {
        for weather in Weather::ALL {
            assert_eq!(Weather::from_index(weather.index()), Some(weather));
            assert_eq!(
                weather.index() as usize,
                Weather::ALL.iter().position(|w| *w == weather).unwrap()
            );
        }
        assert_eq!(Weather::from_index(4), None);
        assert_eq!(Weather::Rain.label(), "夏雨");
    }

    #[test]
    fn zero_dt_changes_nothing() {
        let mut state = WeatherState::INITIAL;
        state.relax_toward(Weather::Rain.target(), 0.0, true);
        assert_eq!(state, WeatherState::INITIAL);
    }

    #[test]
    fn manual_change_settles_faster_than_auto() {
        let target = Weather::Rain.target();
        let mut slow = WeatherState::INITIAL;
        let mut fast = WeatherState::INITIAL;
        for _ in 0..10 {
            slow.relax_toward(target, 0.2, true);
            fast.relax_toward(target, 0.2, false);
        }
        assert!(fast.cloud > slow.cloud);
        assert!(fast.rain > slow.rain);
        assert!(fast.mist > slow.mist);
        assert!(fast.cloud <= target.cloud && fast.rain <= target.rain);
        // Wetting is the same either way; only drying depends on the mode.
        assert_eq!(fast.wet, slow.wet);
    }

    #[test]
    fn ground_wets_fast_and_dries_slowly() {
        let mut state = WeatherState::INITIAL;
        let rain = Weather::Rain.target();
        for _ in 0..50 {
            state.relax_toward(rain, 0.2, true);
        }
        // 10 s of rain: the ground is close to soaked ...
        assert!(state.wet > 0.9);
        // ... and still soaked 10 s after the sky clears.
        let clear = Weather::Clear.target();
        for _ in 0..50 {
            state.relax_toward(clear, 0.2, true);
        }
        assert!(state.wet > 0.9);
        assert!(state.rain < 0.3);
    }
}
