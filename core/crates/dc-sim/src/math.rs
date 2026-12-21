//! Elementary functions with bit-identical results on every target.
//!
//! `f64::exp`, `f64::sin` and `f64::cos` resolve to the platform libm, which
//! may differ in the last bit between a native build and `wasm32`. The
//! atmosphere evaluates them every frame, so dc-sim uses small self-contained
//! kernels built only from IEEE-754 `+ - * /` (all of which are correctly
//! rounded everywhere). The cost is a few dozen multiplications per call.

// Two-part constants: the first part has few enough bits that `k * HI` is
// exact for any small integer `k`, and `LO` carries the rest.
const LN2_HI: f64 = 6.931_471_803_691_238e-1;
const LN2_LO: f64 = 1.908_214_929_270_587_7e-10;
const INV_LN2: f64 = std::f64::consts::LOG2_E;

const TAU_HI: f64 = std::f64::consts::TAU;
const TAU_LO: f64 = 2.4492935982947064e-16;
const PIO2_HI: f64 = 1.570_796_326_734_125_6;
const PIO2_LO: f64 = 6.077_100_506_506_192e-11;

/// `1 / n!` for `n` in `0..=13`: the Taylor series of `e^r` on `|r| <= ln2/2`.
const EXP_COEFFS: [f64; 14] = [
    1.0,
    1.0,
    1.0 / 2.0,
    1.0 / 6.0,
    1.0 / 24.0,
    1.0 / 120.0,
    1.0 / 720.0,
    1.0 / 5040.0,
    1.0 / 40320.0,
    1.0 / 362880.0,
    1.0 / 3628800.0,
    1.0 / 39916800.0,
    1.0 / 479001600.0,
    1.0 / 6227020800.0,
];
/// Taylor series of `sin(t) / t` in `t^2` on `|t| <= pi/4`.
const SIN_COEFFS: [f64; 8] = [
    1.0,
    -1.0 / 6.0,
    1.0 / 120.0,
    -1.0 / 5040.0,
    1.0 / 362880.0,
    -1.0 / 39916800.0,
    1.0 / 6227020800.0,
    -1.0 / 1307674368000.0,
];
/// Taylor series of `cos(t)` in `t^2` on `|t| <= pi/4`.
const COS_COEFFS: [f64; 9] = [
    1.0,
    -1.0 / 2.0,
    1.0 / 24.0,
    -1.0 / 720.0,
    1.0 / 40320.0,
    -1.0 / 3628800.0,
    1.0 / 479001600.0,
    -1.0 / 87178291200.0,
    1.0 / 20922789888000.0,
];

/// `c[0] + x * (c[1] + x * (... + x * c[n - 1]))`.
#[inline]
fn horner(c: &[f64], x: f64) -> f64 {
    let (last, rest) = c.split_last().expect("non-empty coefficients");
    rest.iter().rev().fold(*last, |acc, c| c + x * acc)
}

/// `2^n` for `n` in `-1022..=1023`.
#[inline]
fn pow2(n: i32) -> f64 {
    debug_assert!((-1022..=1023).contains(&n));
    f64::from_bits(((1023 + n) as u64) << 52)
}

/// `p * 2^k` for `k` in `-1074..=1023`.
#[inline]
fn scale(p: f64, k: i32) -> f64 {
    if k >= -1022 {
        p * pow2(k)
    } else {
        (p * pow2(-1022)) * pow2(k + 1022)
    }
}

/// `e^x`, accurate to a few ulp.
pub fn exp(x: f64) -> f64 {
    if x.is_nan() {
        return x;
    }
    if x > 709.78 {
        return f64::INFINITY;
    }
    if x < -745.2 {
        return 0.0;
    }
    // x = k·ln2 + r with |r| ≤ ln2/2, then a Taylor series in r.
    let k = (x * INV_LN2).round();
    let r = (x - k * LN2_HI) - k * LN2_LO;
    let p = horner(&EXP_COEFFS, r);
    scale(p, k as i32)
}

/// `(sin x, cos x)`, accurate to a few ulp.
pub fn sin_cos(x: f64) -> (f64, f64) {
    if !x.is_finite() {
        return (f64::NAN, f64::NAN);
    }
    // Reduce to [-π, π], then to [-π/4, π/4] by quadrant.
    let turns = (x / TAU_HI).round();
    let r = (x - turns * TAU_HI) - turns * TAU_LO;
    let quadrant = (r / PIO2_HI).round();
    let t = (r - quadrant * PIO2_HI) - quadrant * PIO2_LO;
    let t2 = t * t;
    let s = t * horner(&SIN_COEFFS, t2);
    let c = horner(&COS_COEFFS, t2);
    match (quadrant as i64).rem_euclid(4) {
        0 => (s, c),
        1 => (c, -s),
        2 => (-s, -c),
        _ => (-c, s),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exp_matches_libm() {
        for i in -4000..=2000 {
            let x = i as f64 / 37.0;
            let want = x.exp();
            let got = exp(x);
            assert!(
                (got - want).abs() <= 4.0 * f64::EPSILON * want.abs(),
                "exp({x}): {got} vs {want}"
            );
        }
        assert_eq!(exp(0.0), 1.0);
        assert_eq!(exp(-1.0e9), 0.0);
        assert!(exp(f64::NAN).is_nan());
    }

    #[test]
    fn sin_cos_matches_libm() {
        for i in -2000..=2000 {
            let x = i as f64 * 0.0137;
            let (s, c) = sin_cos(x);
            let (ws, wc) = (x.sin(), x.cos());
            assert!(
                (s - ws).abs() <= 4.0 * f64::EPSILON,
                "sin({x}): {s} vs {ws}"
            );
            assert!(
                (c - wc).abs() <= 4.0 * f64::EPSILON,
                "cos({x}): {c} vs {wc}"
            );
        }
    }

    #[test]
    fn sin_cos_exact_angles() {
        let (s, c) = sin_cos(std::f64::consts::FRAC_PI_2);
        assert!((s - 1.0).abs() < 1e-15 && c.abs() < 1e-15, "{s} {c}");
        let (s, c) = sin_cos(std::f64::consts::PI);
        assert!(s.abs() < 1e-15 && (c + 1.0).abs() < 1e-15, "{s} {c}");
        assert_eq!(sin_cos(0.0), (0.0, 1.0));
        let (s, c) = sin_cos(f64::NAN);
        assert!(s.is_nan() && c.is_nan());
    }
}
