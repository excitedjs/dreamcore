//! The district's wall clock: a 24 h dial driven by simulated seconds.

/// Simulated seconds in one 24 h day (the legacy `period`).
pub const DAY_SECONDS: f64 = 720.0;
/// Hour of day when the clock is created (the legacy `13.5`).
pub const START_HOUR: f64 = 13.5;
/// Hours of dial time per simulated second (`24 / DAY_SECONDS`).
pub const HOURS_PER_SECOND: f64 = 24.0 / DAY_SECONDS;

/// A 24 h clock. `hour` is always in `[0, 24)`.
#[derive(Clone, Debug, PartialEq)]
pub struct Clock {
    hour: f64,
    cycling: bool,
    days: u64,
}

impl Default for Clock {
    fn default() -> Self {
        Self::new()
    }
}

impl Clock {
    /// A running clock at [`START_HOUR`].
    pub fn new() -> Self {
        Self {
            hour: START_HOUR,
            cycling: true,
            days: 0,
        }
    }

    /// Hour of day in `[0, 24)`.
    pub fn hour(&self) -> f64 {
        self.hour
    }

    /// How many times the dial has passed midnight since creation.
    pub fn days(&self) -> u64 {
        self.days
    }

    /// Whether the dial advances with simulated time.
    pub fn is_cycling(&self) -> bool {
        self.cycling
    }

    /// Freeze (`false`) or resume (`true`) the dial; `hour` is left as is.
    pub fn set_cycling(&mut self, cycling: bool) {
        self.cycling = cycling;
    }

    /// Jump to `hour`, wrapped into `[0, 24)`. Non-finite input is ignored.
    pub fn set_hour(&mut self, hour: f64) {
        if hour.is_finite() {
            self.hour = hour.rem_euclid(24.0);
        }
    }

    /// Advance by `dt` seconds. Does nothing while the clock is frozen or
    /// `dt` is not a positive finite number.
    pub fn advance(&mut self, dt: f64) {
        if !self.cycling || !dt.is_finite() || dt <= 0.0 {
            return;
        }
        // Written exactly like the legacy `(hour + dt * 24 / period) % 24` so
        // the dial is bit-for-bit the same for a given sequence of steps.
        let next = self.hour + dt * 24.0 / DAY_SECONDS;
        let wrapped = next.rem_euclid(24.0);
        // `next - wrapped` is an exact multiple of 24, so this counts whole
        // days even for a step longer than a day.
        self.days += ((next - wrapped) / 24.0) as u64;
        self.hour = wrapped;
    }
}

/// `HH:MM` on the 24 h dial (minutes are truncated).
pub fn clock_text(hour: f64) -> String {
    let minutes = (hour * 60.0).floor().rem_euclid(1440.0) as u32;
    format!("{:02}:{:02}", minutes / 60, minutes % 60)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn advances_one_day_in_720_seconds() {
        let mut clock = Clock::new();
        for _ in 0..720 {
            clock.advance(1.0);
        }
        assert!((clock.hour() - START_HOUR).abs() < 1e-9);
        assert_eq!(clock.days(), 1);
    }

    #[test]
    fn frozen_clock_ignores_time() {
        let mut clock = Clock::new();
        clock.set_cycling(false);
        clock.advance(100.0);
        assert_eq!(clock.hour(), START_HOUR);
        assert_eq!(clock.days(), 0);
    }

    #[test]
    fn set_hour_wraps_both_ways() {
        let mut clock = Clock::new();
        clock.set_hour(-0.5);
        assert_eq!(clock.hour(), 23.5);
        clock.set_hour(48.0);
        assert_eq!(clock.hour(), 0.0);
        clock.set_hour(f64::NAN);
        assert_eq!(clock.hour(), 0.0);
    }

    #[test]
    fn long_step_counts_every_day() {
        let mut clock = Clock::new();
        // 3.5 days = 84 h from 13:30 lands on 01:30 four days later.
        clock.advance(DAY_SECONDS * 3.5);
        assert_eq!(clock.days(), 4);
        assert!((clock.hour() - 1.5).abs() < 1e-9);
    }

    #[test]
    fn clock_text_formats() {
        assert_eq!(clock_text(13.5), "13:30");
        assert_eq!(clock_text(23.999), "23:59");
        assert_eq!(clock_text(24.0), "00:00");
        assert_eq!(clock_text(0.0), "00:00");
        assert_eq!(clock_text(-1.0), "23:00");
    }
}
