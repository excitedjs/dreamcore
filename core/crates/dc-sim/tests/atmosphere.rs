//! Acceptance and parity tests for the atmosphere.
//!
//! The tables under `tests/golden/` are produced from the read-only legacy
//! implementation by `tests/golden/generate.mjs`.

use std::collections::BTreeSet;

use dc_sim::{Atmosphere, Weather, DAY_SECONDS, DURATION_SCALE};

const STEP: f64 = 0.2;
const STEPS: usize = 4000;

/// The invariant asserted by `tests/check.mjs`, run against `atmosphere`.
fn run_check_invariant(atmosphere: &mut Atmosphere) -> (u64, BTreeSet<u8>, f64) {
    let mut old = atmosphere.hour();
    let mut days = 0;
    let mut weather = BTreeSet::new();
    let mut all_kinds_at = f64::INFINITY;
    for _ in 0..STEPS {
        atmosphere.update(STEP);
        assert!(atmosphere.hour() >= 0.0 && atmosphere.hour() < 24.0);
        if atmosphere.hour() < old {
            days += 1;
        }
        old = atmosphere.hour();
        weather.insert(atmosphere.weather().index());
        if weather.len() == Weather::ALL.len() && all_kinds_at.is_infinite() {
            all_kinds_at = atmosphere.time();
        }
    }
    (days, weather, all_kinds_at)
}

fn step_until(atmosphere: &mut Atmosphere, time: f64, dt: f64) {
    while atmosphere.time() < time {
        atmosphere.update(dt);
    }
}

fn table(text: &str) -> impl Iterator<Item = Vec<f64>> + '_ {
    text.lines()
        .filter(|line| !line.starts_with('#'))
        .map(|line| {
            line.split_whitespace()
                .map(|token| token.parse::<f64>().unwrap())
                .collect()
        })
}

fn assert_close(got: f64, want: f64, tolerance: f64, what: &str) {
    assert!(
        (got - want).abs() <= tolerance * want.abs().max(1.0),
        "{what}: got {got}, want {want} (tolerance {tolerance})"
    );
}

#[test]
fn check_mjs_invariant_fixed_cycle() {
    let mut atmosphere = Atmosphere::new();
    let (days, weather, _) = run_check_invariant(&mut atmosphere);
    assert_eq!(days, 1);
    assert_eq!(atmosphere.day(), 1);
    assert_eq!(weather.len(), 4);
    // 4000 x 0.2 s accumulates to 800 s with the usual float drift.
    assert!((atmosphere.time() - 800.0).abs() < 1e-9);
    assert!((atmosphere.hour() - 16.166666666666917).abs() < 1e-12);
}

#[test]
fn check_mjs_invariant_holds_for_every_seed() {
    // Longest possible wait for the first rain: a rainless front followed by
    // the front whose rain comes last, every stage at the maximum scale.
    let hi = DURATION_SCALE.1;
    let rainless_front = (113.0 + 43.0 + 77.0) * hi;
    let latest_rain = (113.0 + 77.0 + 43.0) * hi;
    assert!(rainless_front + latest_rain < STEPS as f64 * STEP);

    let seeds = (0..512u64).chain([
        u64::MAX,
        1 << 63,
        0x9e37_79b9_7f4a_7c15,
        0xdead_beef_cafe_f00d,
    ]);
    for seed in seeds {
        let mut atmosphere = Atmosphere::with_seed(seed);
        let (days, weather, all_kinds_at) = run_check_invariant(&mut atmosphere);
        assert_eq!(days, 1, "seed {seed}");
        assert_eq!(weather.len(), 4, "seed {seed}");
        assert!(
            all_kinds_at <= rainless_front + latest_rain,
            "seed {seed}: fourth kind only at {all_kinds_at}s"
        );
    }
}

#[test]
fn seeded_runs_are_reproducible() {
    let run = |seed: u64| {
        let mut atmosphere = Atmosphere::with_seed(seed);
        let mut trace = Vec::new();
        for i in 0..3000 {
            atmosphere.update(if i % 3 == 0 { 0.05 } else { 0.21 });
            let sky = atmosphere.sky();
            trace.push((
                atmosphere.weather(),
                atmosphere.hour().to_bits(),
                atmosphere.cloud().to_bits(),
                atmosphere.rain().to_bits(),
                atmosphere.mist().to_bits(),
                atmosphere.wet().to_bits(),
                sky.key,
                sky.sun,
            ));
        }
        trace
    };
    assert_eq!(run(0x5eed), run(0x5eed));
    assert_eq!(run(0), run(0));
    assert_ne!(run(1), run(2));
    assert_ne!(run(0), run(u64::MAX));
}

#[test]
fn weather_schedule_is_frame_rate_independent() {
    for atmosphere in [Atmosphere::new(), Atmosphere::with_seed(2024)] {
        let mut coarse = atmosphere.clone();
        let mut fine = atmosphere.clone();
        let mut deadline = coarse.next_weather_change();
        for _ in 0..12 {
            let before = coarse.weather();
            step_until(&mut coarse, deadline - 0.5, 0.2);
            step_until(&mut fine, deadline - 0.5, 0.013);
            assert_eq!(coarse.weather(), before);
            assert_eq!(fine.weather(), before);
            // Deadlines are sums of stage durations, so they are bit-identical
            // no matter how the steps were cut.
            assert_eq!(
                coarse.next_weather_change().to_bits(),
                fine.next_weather_change().to_bits()
            );

            step_until(&mut coarse, deadline + 0.5, 0.2);
            step_until(&mut fine, deadline + 0.5, 0.013);
            assert_ne!(coarse.weather(), before);
            assert_eq!(coarse.weather(), fine.weather());
            // The relaxed state differs by at most one coarse step of drift.
            for (a, b) in [
                (coarse.cloud(), fine.cloud()),
                (coarse.rain(), fine.rain()),
                (coarse.mist(), fine.mist()),
                (coarse.wet(), fine.wet()),
            ] {
                assert!((a - b).abs() < 0.05, "{a} vs {b}");
            }
            deadline = coarse.next_weather_change();
        }
    }
}

#[test]
fn hour_matches_js_reference_bit_for_bit() {
    let golden = table(include_str!("golden/hours.txt"));
    let mut atmosphere = Atmosphere::new();
    let mut rows = golden.peekable();
    for step in 1..=STEPS {
        atmosphere.update(STEP);
        if let Some(row) = rows.peek().filter(|row| row[0] as usize == step) {
            assert_eq!(atmosphere.hour().to_bits(), row[1].to_bits(), "step {step}");
            rows.next();
        }
    }
    assert!(rows.next().is_none());
}

#[test]
fn fixed_cycle_matches_js_reference() {
    // Dynamics: sampled over the first 770 steps, where the Rust timeline is
    // still frame-for-frame the JS one (see `tests/golden/generate.mjs`).
    let golden: Vec<Vec<f64>> = table(include_str!("golden/fixed_cycle.txt")).collect();
    let mut atmosphere = Atmosphere::new();
    for row in &golden {
        let step = row[0] as usize;
        step_until(&mut atmosphere, step as f64 * STEP - 1e-6, STEP);
        let what = format!("step {step}");
        assert_eq!(
            atmosphere.hour().to_bits(),
            row[1].to_bits(),
            "{what}: hour"
        );
        assert_eq!(
            atmosphere.weather().index() as f64,
            row[2],
            "{what}: weather"
        );
        for (channel, want) in ["cloud", "rain", "mist", "wet"].iter().zip(&row[3..]) {
            let got = match *channel {
                "cloud" => atmosphere.cloud(),
                "rain" => atmosphere.rain(),
                "mist" => atmosphere.mist(),
                _ => atmosphere.wet(),
            };
            assert_close(got, *want, 1e-12, &format!("{what}: {channel}"));
        }
    }

    // Weather kinds entered over the whole acceptance run, in order.
    let kinds: Vec<u8> = table(include_str!("golden/fixed_kinds.txt"))
        .next()
        .unwrap()
        .iter()
        .map(|k| *k as u8)
        .collect();
    let mut atmosphere = Atmosphere::new();
    let mut entered = vec![atmosphere.weather().index()];
    for _ in 0..STEPS {
        atmosphere.update(STEP);
        let kind = atmosphere.weather().index();
        if entered.last() != Some(&kind) {
            entered.push(kind);
        }
    }
    assert_eq!(entered, kinds);
}

#[test]
fn sky_matches_js_reference() {
    let golden: Vec<Vec<f64>> = table(include_str!("golden/sky_sweep.txt")).collect();
    assert_eq!(golden.len(), 4 * 48);
    for row in &golden {
        let weather = Weather::from_index(row[0] as u8).unwrap();
        let hour = row[1];
        let mut atmosphere = Atmosphere::new();
        atmosphere.change_weather(weather, true);
        atmosphere.set_hour(hour);
        let sky = atmosphere.sky();
        let what = format!("{weather:?} at {hour:04.1}h");

        let mut got: Vec<f64> = vec![sky.day as f64, sky.dusk as f64, sky.lamps as f64];
        for v in [sky.sun, sky.moon, sky.light, sky.key, sky.fill, sky.haze] {
            got.extend(v.iter().map(|c| *c as f64));
        }
        let names = [
            "day", "dusk", "lamps", "sun.x", "sun.y", "sun.z", "moon.x", "moon.y", "moon.z",
            "light.x", "light.y", "light.z", "key.r", "key.g", "key.b", "fill.r", "fill.g",
            "fill.b", "haze.r", "haze.g", "haze.b",
        ];
        assert_eq!(got.len(), row.len() - 2);
        for ((name, got), want) in names.iter().zip(&got).zip(&row[2..]) {
            assert_close(*got, *want, 1e-6, &format!("{what}: {name}"));
        }
    }
}

#[test]
fn one_day_is_720_seconds_and_the_dial_stays_in_range() {
    let mut atmosphere = Atmosphere::new();
    let start = atmosphere.hour();
    assert_eq!(atmosphere.clock_text(), "13:30");
    step_until(&mut atmosphere, DAY_SECONDS, 0.25);
    assert_eq!(atmosphere.time(), DAY_SECONDS);
    assert!((atmosphere.hour() - start).abs() < 1e-9);
    assert_eq!(atmosphere.day(), 1);
}
