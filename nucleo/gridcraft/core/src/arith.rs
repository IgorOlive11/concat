//! Arithmetic that follows Excel's bits rather than IEEE's: the snap to zero.

/// 2^-49: the snap threshold is this fraction of the left operand's binade.
const SNAP: f64 = 1.0 / 562_949_953_421_312.0;

/// The power of two at the bottom of `x`'s binade (`x` with its mantissa cleared); 0 for zero,
/// subnormal and non-finite values.
fn binade(x: f64) -> f64 {
    if x.is_finite() { f64::from_bits(x.to_bits() & 0x7FF0_0000_0000_0000) } else { 0.0 }
}

/// `x + y` as Excel computes it at the root of a formula or as the last addition of a `SUM`:
/// when the operands have opposite signs and `|x + y| < 2^(e-49)`, `e` the binary exponent of
/// the LEFT operand `x`, the result is exactly 0. A subtraction passes `-y`.
///
/// Excel does this only at those places, not at every add or subtract (observed on Windows Excel 16.0.20430; see
/// `EXCEL-BEHAVIOUR.md` of the Spreadsheet Accuracy Suite, "The snap to zero").
pub fn snap_add(x: f64, y: f64) -> f64 {
    let s = x + y;
    let opposite = (x > 0.0 && y < 0.0) || (x < 0.0 && y > 0.0);
    if opposite && s.abs() < binade(x) * SNAP { 0.0 } else { s }
}

/// The sum of `values` left to right, each addition rounded, with the LAST addition snapped.
/// This is `SUM`'s arithmetic: `SUM(a, -b)` is 0 for a near-cancellation, but `SUM(a, -b, 0)` keeps
/// the residue because its last addition is residue + 0.
pub fn sum_snapped(values: &[f64]) -> f64 {
    let Some((last, head)) = values.split_last() else { return 0.0 };
    snap_add(head.iter().fold(0.0, |acc, v| acc + v), *last)
}
