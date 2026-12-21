//! The weather timeline: a finite state machine over [`Weather`].
//!
//! Weather advances in *stages*. A stage has one weather kind and a duration;
//! the moment a stage is entered it is given a deadline, and the next stage
//! starts at the first update at or after that deadline. Deadlines therefore
//! accumulate from stage durations only and do not depend on the frame rate.
//!
//! A *front* is an authored sequence of stages that plays once:
//!
//! ```text
//! [clear, cloudy, rain, mist]            [clear, mist, cloudy, rain, cloudy]
//! [clear, cloudy, mist]                  [clear, mist, cloudy, rain, mist, cloudy]
//! ```
//!
//! A seeded forecast rolls a new front whenever the previous one ends; each
//! stage lasts the nominal duration of its weather scaled by a random factor
//! in [`DURATION_SCALE`]. The fixed forecast simply repeats the courtyard
//! cycle [`FIXED_CYCLE`] with nominal durations.

use dc_math::Rng;

use crate::weather::Weather;

/// Authored fronts a seeded forecast rolls from.
pub const FRONTS: [&[Weather]; 4] = [
    &[
        Weather::Clear,
        Weather::Cloudy,
        Weather::Rain,
        Weather::Mist,
    ],
    &[
        Weather::Clear,
        Weather::Mist,
        Weather::Cloudy,
        Weather::Rain,
        Weather::Cloudy,
    ],
    &[Weather::Clear, Weather::Cloudy, Weather::Mist],
    &[
        Weather::Clear,
        Weather::Mist,
        Weather::Cloudy,
        Weather::Rain,
        Weather::Mist,
        Weather::Cloudy,
    ],
];
/// The courtyard's own fixed cycle, repeated by [`Forecast::fixed`].
pub const FIXED_CYCLE: [Weather; 8] = [
    Weather::Clear,
    Weather::Cloudy,
    Weather::Rain,
    Weather::Mist,
    Weather::Clear,
    Weather::Mist,
    Weather::Cloudy,
    Weather::Rain,
];
/// Seconds before the first change of the fixed cycle.
pub const FIXED_FIRST_CHANGE: f64 = 111.0;
/// A seeded stage lasts `base_seconds * factor` with `factor` uniform in
/// this half-open range.
pub const DURATION_SCALE: (f64, f64) = (0.72, 1.29);
/// Seconds between resuming the automatic schedule and the next stage.
pub const RESUME_DELAY: f64 = 38.0;

const MAX_STAGES: usize = FIXED_CYCLE.len();
/// Fronts that contain rain. After a front without rain the next one is
/// drawn from these, so rain is never more than one front away.
const RAIN_FRONTS: [usize; 3] = [0, 1, 3];

#[derive(Clone, Debug)]
enum Climate {
    Fixed,
    Seeded(Rng),
}

#[derive(Clone, Copy, Debug, PartialEq)]
struct Front {
    order: &'static [Weather],
    seconds: [f64; MAX_STAGES],
}

impl Front {
    fn nominal(order: &'static [Weather]) -> Self {
        let mut seconds = [0.0; MAX_STAGES];
        for (slot, weather) in seconds.iter_mut().zip(order) {
            *slot = weather.base_seconds();
        }
        Self { order, seconds }
    }
}

/// The weather state machine: which weather is on, and when it changes.
#[derive(Clone, Debug)]
pub struct Forecast {
    climate: Climate,
    front: Front,
    front_index: u64,
    stage: usize,
    deadline: f64,
    rainless_fronts: u32,
    weather: Weather,
    auto: bool,
}

impl Forecast {
    /// The fixed courtyard cycle with nominal durations, starting with clear
    /// weather for [`FIXED_FIRST_CHANGE`] seconds.
    pub fn fixed() -> Self {
        Self {
            climate: Climate::Fixed,
            front: Front::nominal(&FIXED_CYCLE),
            front_index: 0,
            stage: 0,
            deadline: FIXED_FIRST_CHANGE,
            rainless_fronts: 0,
            weather: FIXED_CYCLE[0],
            auto: true,
        }
    }

    /// A seeded forecast. The first front is rolled immediately; its first
    /// stage is clear weather.
    pub fn seeded(seed: u64) -> Self {
        let mut rng = Rng::new(seed);
        let mut rainless_fronts = 0;
        let front = roll(&mut rng, &mut rainless_fronts);
        Self {
            climate: Climate::Seeded(rng),
            deadline: front.seconds[0],
            front,
            front_index: 0,
            stage: 0,
            rainless_fronts,
            weather: Weather::Clear,
            auto: true,
        }
    }

    /// The weather currently on.
    pub fn weather(&self) -> Weather {
        self.weather
    }

    /// Whether the schedule is running (`true`) or the weather was set by
    /// hand (`false`).
    pub fn is_auto(&self) -> bool {
        self.auto
    }

    /// How many fronts have been rolled so far.
    pub fn front_index(&self) -> u64 {
        self.front_index
    }

    /// Index of the current stage within its front.
    pub fn stage(&self) -> usize {
        self.stage
    }

    /// Time (`Forecast::advance` argument) at which the next stage starts.
    pub fn deadline(&self) -> f64 {
        self.deadline
    }

    /// Pin the weather by hand; the schedule stops until [`Forecast::resume_auto`].
    pub fn set_weather(&mut self, weather: Weather) {
        self.weather = weather;
        self.auto = false;
    }

    /// Hand the weather back to the schedule, which changes `RESUME_DELAY`
    /// seconds from `now`.
    pub fn resume_auto(&mut self, now: f64) {
        self.auto = true;
        self.deadline = now + RESUME_DELAY;
    }

    /// Let the schedule catch up with `now`. Returns whether the weather
    /// changed. Every stage whose deadline has passed is entered in order,
    /// so a long step cannot skip a stage.
    pub fn advance(&mut self, now: f64) -> bool {
        let mut changed = false;
        while self.auto && now >= self.deadline {
            self.stage += 1;
            if self.stage == self.front.order.len() {
                self.next_front();
            }
            self.weather = self.front.order[self.stage];
            self.deadline += self.front.seconds[self.stage];
            changed = true;
        }
        changed
    }

    fn next_front(&mut self) {
        self.stage = 0;
        match &mut self.climate {
            Climate::Fixed => {}
            Climate::Seeded(rng) => {
                self.front = roll(rng, &mut self.rainless_fronts);
                self.front_index += 1;
            }
        }
    }
}

/// Roll one front: pick an order, then a duration for each of its stages.
fn roll(rng: &mut Rng, rainless_fronts: &mut u32) -> Front {
    // Always one draw for the order, whether or not the choice is restricted.
    let draw = rng.next_u64();
    let index = if *rainless_fronts > 0 {
        RAIN_FRONTS[(draw % RAIN_FRONTS.len() as u64) as usize]
    } else {
        (draw % FRONTS.len() as u64) as usize
    };
    let order = FRONTS[index];
    let (lo, hi) = DURATION_SCALE;
    let mut seconds = [0.0; MAX_STAGES];
    for (slot, weather) in seconds.iter_mut().zip(order) {
        *slot = weather.base_seconds() * (lo + (hi - lo) * rng.next_f64());
    }
    *rainless_fronts = if order.contains(&Weather::Rain) {
        0
    } else {
        *rainless_fronts + 1
    };
    Front { order, seconds }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn kinds(forecast: &Forecast) -> Vec<Weather> {
        forecast.front.order.to_vec()
    }

    #[test]
    fn fixed_cycle_repeats_with_nominal_durations() {
        let mut f = Forecast::fixed();
        assert_eq!(f.weather(), Weather::Clear);
        let mut expected_time = FIXED_FIRST_CHANGE;
        let mut entered = Vec::new();
        for i in 0..FIXED_CYCLE.len() * 2 {
            expected_time += FIXED_CYCLE[(i + 1) % FIXED_CYCLE.len()].base_seconds();
            assert!(f.advance(expected_time - 0.001));
            assert_eq!(f.weather(), FIXED_CYCLE[(i + 1) % FIXED_CYCLE.len()]);
            assert_eq!(f.deadline(), expected_time);
            entered.push(f.weather());
            assert_eq!(f.front_index(), 0);
        }
        // Each lap enters stages 1..8 then wraps to stage 0.
        assert_eq!(entered[..7], FIXED_CYCLE[1..]);
        assert_eq!(entered[7], FIXED_CYCLE[0]);
        assert_eq!(entered[8..15], FIXED_CYCLE[1..]);
        assert_eq!(entered[15], FIXED_CYCLE[0]);
    }

    #[test]
    fn long_step_enters_every_due_stage() {
        // One stage at a time up to 10000 s ...
        let mut stepped = Forecast::fixed();
        let mut seen = [false; 4];
        while stepped.deadline() <= 10_000.0 {
            assert!(stepped.advance(stepped.deadline()));
            seen[stepped.weather().index() as usize] = true;
        }
        // ... must land where a single long step lands.
        let mut jumped = Forecast::fixed();
        assert!(jumped.advance(10_000.0));
        assert_eq!(jumped.weather(), stepped.weather());
        assert_eq!(jumped.deadline(), stepped.deadline());
        assert!(seen.iter().all(|s| *s));
    }

    #[test]
    fn seeded_starts_clear_and_uses_scaled_durations() {
        for seed in 0..64 {
            let f = Forecast::seeded(seed);
            assert_eq!(f.weather(), Weather::Clear);
            let (lo, hi) = DURATION_SCALE;
            assert!(f.deadline() >= Weather::Clear.base_seconds() * lo);
            assert!(f.deadline() < Weather::Clear.base_seconds() * hi);
            assert!(kinds(&f).contains(&Weather::Clear));
        }
    }

    #[test]
    fn seeded_is_deterministic_per_seed() {
        let timeline = |seed: u64| {
            let mut f = Forecast::seeded(seed);
            let mut out = Vec::new();
            for _ in 0..400 {
                // Stepping to the deadline enters exactly one stage.
                f.advance(f.deadline());
                out.push((f.weather(), f.deadline().to_bits()));
            }
            out
        };
        assert_eq!(timeline(7), timeline(7));
        assert_ne!(timeline(7), timeline(8));
    }

    #[test]
    fn rain_is_never_more_than_one_front_away() {
        for seed in 0..2000 {
            let mut f = Forecast::seeded(seed);
            let mut previous_was_rainless = false;
            for _ in 0..400 {
                assert!(f.advance(f.deadline()));
                if f.stage() == 0 {
                    let rainless = !f.front.order.contains(&Weather::Rain);
                    assert!(
                        !(rainless && previous_was_rainless),
                        "seed {seed}: two rainless fronts in a row"
                    );
                    previous_was_rainless = rainless;
                }
            }
        }
    }

    #[test]
    fn manual_weather_holds_until_resumed() {
        let mut f = Forecast::fixed();
        f.set_weather(Weather::Mist);
        let deadline = f.deadline();
        assert!(!f.advance(1.0e6));
        assert_eq!(f.weather(), Weather::Mist);
        assert_eq!(f.deadline(), deadline);

        f.resume_auto(100.0);
        assert_eq!(f.deadline(), 100.0 + RESUME_DELAY);
        assert!(!f.advance(100.0 + RESUME_DELAY - 0.01));
        assert_eq!(f.weather(), Weather::Mist);
        // The schedule picks up at the stage after the one it was on.
        assert!(f.advance(100.0 + RESUME_DELAY));
        assert_eq!(f.weather(), Weather::Cloudy);
    }
}
