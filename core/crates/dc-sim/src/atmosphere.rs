//! The atmosphere: clock, weather timeline and the sky they produce.

use dc_math::Vec3;

use crate::clock::{clock_text, Clock};
use crate::forecast::Forecast;
use crate::sky::{self, Sky};
use crate::weather::{Weather, WeatherState};

/// Time, weather and light of the district.
///
/// Pure computation: the only input is the `dt` passed to
/// [`Atmosphere::update`], so the same constructor and the same sequence of
/// steps always give the same result, natively and in WASM.
///
/// ```
/// use dc_sim::{Atmosphere, Weather};
///
/// let mut atmosphere = Atmosphere::with_seed(42);
/// for _ in 0..600 {
///     atmosphere.update(0.2);
/// }
/// assert!(atmosphere.hour() >= 0.0 && atmosphere.hour() < 24.0);
/// assert!(atmosphere.sky().day >= 0.0);
/// let _: Weather = atmosphere.weather();
/// ```
#[derive(Clone, Debug)]
pub struct Atmosphere {
    clock: Clock,
    time: f64,
    forecast: Forecast,
    state: WeatherState,
}

impl Default for Atmosphere {
    /// The fixed courtyard cycle, like [`Atmosphere::new`].
    fn default() -> Self {
        Self::new()
    }
}

impl Atmosphere {
    /// The courtyard's fixed weather cycle (the legacy `new Atmosphere()`).
    pub fn new() -> Self {
        Self::from_parts(Clock::new(), Forecast::fixed())
    }

    /// Seeded weather fronts (the legacy `new Atmosphere(seed)`). The clock
    /// and the initial weather state are the same as for [`Atmosphere::new`].
    pub fn with_seed(seed: u64) -> Self {
        Self::from_parts(Clock::new(), Forecast::seeded(seed))
    }

    fn from_parts(clock: Clock, forecast: Forecast) -> Self {
        Self {
            clock,
            time: 0.0,
            forecast,
            state: WeatherState::INITIAL,
        }
    }

    /// Advance the simulation by `dt` seconds. A `dt` that is not a positive
    /// finite number is ignored.
    pub fn update(&mut self, dt_seconds: f64) {
        let dt = dt_seconds;
        if !dt.is_finite() || dt <= 0.0 {
            return;
        }
        self.time += dt;
        self.clock.advance(dt);
        self.forecast.advance(self.time);
        self.state.relax_toward(
            self.forecast.weather().target(),
            dt,
            self.forecast.is_auto(),
        );
    }

    /// Simulated seconds since creation.
    pub fn time(&self) -> f64 {
        self.time
    }

    /// Hour of day in `[0, 24)`.
    pub fn hour(&self) -> f64 {
        self.clock.hour()
    }

    /// How many times the clock has passed midnight since creation.
    pub fn day(&self) -> u64 {
        self.clock.days()
    }

    /// `HH:MM` for the current hour.
    pub fn clock_text(&self) -> String {
        clock_text(self.hour())
    }

    /// Whether the clock advances with simulated time.
    pub fn is_cycling(&self) -> bool {
        self.clock.is_cycling()
    }

    /// Freeze (`false`) or resume (`true`) the clock.
    pub fn set_cycling(&mut self, cycling: bool) {
        self.clock.set_cycling(cycling);
    }

    /// Jump the clock to `hour`, wrapped into `[0, 24)`.
    pub fn set_hour(&mut self, hour: f64) {
        self.clock.set_hour(hour);
    }

    /// The weather currently on.
    pub fn weather(&self) -> Weather {
        self.forecast.weather()
    }

    /// Whether the weather follows the schedule.
    pub fn is_auto_weather(&self) -> bool {
        self.forecast.is_auto()
    }

    /// Simulated time at which the schedule next changes the weather.
    pub fn next_weather_change(&self) -> f64 {
        self.forecast.deadline()
    }

    /// Set the weather by hand and hold it; `immediate` also snaps cloud,
    /// rain, mist and wetness to that weather's values. The schedule resumes
    /// with [`Atmosphere::resume_auto_weather`].
    pub fn change_weather(&mut self, weather: Weather, immediate: bool) {
        self.forecast.set_weather(weather);
        if immediate {
            self.state = weather.target();
        }
    }

    /// Hand the weather back to the schedule; it changes
    /// [`crate::forecast::RESUME_DELAY`] seconds from now.
    pub fn resume_auto_weather(&mut self) {
        self.forecast.resume_auto(self.time);
    }

    /// Cloud cover, rain, mist and ground wetness.
    pub fn weather_state(&self) -> WeatherState {
        self.state
    }

    /// Cloud cover, 0..1.
    pub fn cloud(&self) -> f64 {
        self.state.cloud
    }

    /// Rain intensity, 0..1.
    pub fn rain(&self) -> f64 {
        self.state.rain
    }

    /// Mist density, 0..1.
    pub fn mist(&self) -> f64 {
        self.state.mist
    }

    /// Ground wetness, 0..1.
    pub fn wet(&self) -> f64 {
        self.state.wet
    }

    /// The sky as it is right now.
    pub fn sky(&self) -> Sky {
        sky::evaluate(self.hour(), self.state)
    }

    /// Direction towards the sun (unit vector).
    pub fn sun_direction(&self) -> Vec3 {
        Vec3::from_array(self.sky().sun)
    }

    /// Direction towards the moon (unit vector).
    pub fn moon_direction(&self) -> Vec3 {
        Vec3::from_array(self.sky().moon)
    }

    /// Direction of the shadow-casting light (unit vector).
    pub fn light_direction(&self) -> Vec3 {
        Vec3::from_array(self.sky().light)
    }

    /// Daylight factor: 0 at night, 1 in full day.
    pub fn daylight(&self) -> f32 {
        self.sky().day
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn starts_at_the_courtyard_defaults() {
        for atmosphere in [Atmosphere::new(), Atmosphere::with_seed(1)] {
            assert_eq!(atmosphere.hour(), 13.5);
            assert_eq!(atmosphere.clock_text(), "13:30");
            assert_eq!(atmosphere.time(), 0.0);
            assert_eq!(atmosphere.day(), 0);
            assert_eq!(atmosphere.weather(), Weather::Clear);
            assert!(atmosphere.is_auto_weather() && atmosphere.is_cycling());
            assert_eq!(atmosphere.weather_state(), WeatherState::INITIAL);
            assert_eq!(atmosphere.daylight(), 1.0);
        }
    }

    #[test]
    fn invalid_dt_is_ignored() {
        let mut atmosphere = Atmosphere::new();
        for dt in [0.0, -1.0, f64::NAN, f64::INFINITY] {
            atmosphere.update(dt);
        }
        assert_eq!(atmosphere.time(), 0.0);
        assert_eq!(atmosphere.hour(), 13.5);
        assert_eq!(atmosphere.weather_state(), WeatherState::INITIAL);
    }

    #[test]
    fn frozen_clock_keeps_the_hour_but_not_the_weather() {
        let mut atmosphere = Atmosphere::new();
        atmosphere.set_cycling(false);
        atmosphere.update(120.0);
        assert_eq!(atmosphere.hour(), 13.5);
        assert_eq!(atmosphere.weather(), Weather::Cloudy);
        atmosphere.set_cycling(true);
        atmosphere.update(30.0);
        assert_eq!(atmosphere.hour(), 14.5);
    }

    #[test]
    fn manual_weather_changes_fast_and_holds() {
        let mut atmosphere = Atmosphere::new();
        atmosphere.change_weather(Weather::Rain, false);
        assert!(!atmosphere.is_auto_weather());
        for _ in 0..50 {
            atmosphere.update(0.2);
        }
        assert_eq!(atmosphere.weather(), Weather::Rain);
        assert!(atmosphere.rain() > 0.99);
        assert!(atmosphere.wet() > 0.95);

        atmosphere.change_weather(Weather::Mist, true);
        assert_eq!(atmosphere.weather_state(), Weather::Mist.target());
        assert_eq!(atmosphere.sky().mist, 0.715);
    }

    #[test]
    fn resuming_the_schedule_changes_weather_after_the_delay() {
        let mut atmosphere = Atmosphere::new();
        atmosphere.change_weather(Weather::Rain, true);
        atmosphere.update(10.0);
        atmosphere.resume_auto_weather();
        assert!(atmosphere.is_auto_weather());
        atmosphere.update(37.0);
        assert_eq!(atmosphere.weather(), Weather::Rain);
        atmosphere.update(2.0);
        assert_eq!(atmosphere.weather(), Weather::Cloudy);
    }

    #[test]
    fn directions_are_unit_vectors() {
        let mut atmosphere = Atmosphere::with_seed(3);
        atmosphere.update(1.0);
        for v in [
            atmosphere.sun_direction(),
            atmosphere.moon_direction(),
            atmosphere.light_direction(),
        ] {
            assert!((v.length() - 1.0).abs() < 1e-5);
        }
    }
}
