//! dc-sim: time, atmosphere, weather and later residents/journeys.
//!
//! This first slice ports `src/simulation/atmosphere.js`: a 24 h clock, a
//! deterministic weather state machine and the sky they produce. It is pure
//! computation (no clock, filesystem or network), so it runs unchanged on
//! native targets and on `wasm32-unknown-unknown`.
//!
//! # Model
//!
//! * **Clock** — one day is [`DAY_SECONDS`] simulated seconds; the dial
//!   starts at [`START_HOUR`] and can be frozen or set.
//! * **Weather** — four kinds ([`Weather`]) with fixed targets for cloud,
//!   rain, mist and ground wetness. The state relaxes exponentially towards
//!   the target of the current weather (fast when set by hand, slow when the
//!   schedule drives it).
//! * **Schedule** — [`Forecast`]: stages with deadlines, grouped into fronts.
//!   [`Atmosphere::new`] repeats the fixed courtyard cycle;
//!   [`Atmosphere::with_seed`] rolls fronts from a [`dc_math::Rng`] seeded
//!   with a `u64`. Stage deadlines accumulate from stage durations only, so
//!   the weather does not depend on the frame rate.
//! * **Sky** — [`Sky`]: sun, moon and shadow-light directions, key / fill /
//!   haze colours and the day, dusk and lamp factors, as a pure function of
//!   the hour and the weather state.
//!
//! # Deliberate differences from the JavaScript original
//!
//! * The fixed cycle is deadline-anchored like the seeded one; in JS it
//!   re-anchors every stage to the current frame time, so its stage
//!   boundaries drift by up to one frame per stage.
//! * A seeded front without rain is never followed by another one, which
//!   guarantees that every weather kind appears within the first 602 s for
//!   any seed. In JS 6191 of 400000 seeds (1.5 %) still had not seen the
//!   fourth kind after 800 s.
//! * `exp`, `sin` and `cos` come from a small in-crate kernel so results are
//!   bit-identical on native and WASM (see `math`).
//! * `nightGain` is not modelled: it is a post-processing exposure control
//!   in the renderer, not part of the simulation.

#![forbid(unsafe_code)]

mod atmosphere;
mod clock;
mod forecast;
mod math;
mod sky;
mod weather;

pub use atmosphere::Atmosphere;
pub use clock::{clock_text, Clock, DAY_SECONDS, HOURS_PER_SECOND, START_HOUR};
pub use forecast::{
    Forecast, DURATION_SCALE, FIXED_CYCLE, FIXED_FIRST_CHANGE, FRONTS, RESUME_DELAY,
};
pub use sky::Sky;
pub use weather::{
    Weather, WeatherState, DRYING_TAU_AUTO, DRYING_TAU_MANUAL, RELAX_AUTO, RELAX_MANUAL,
    WETTING_TAU,
};
