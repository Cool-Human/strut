//! Thousands of loads on one member, against hand formulas.

mod common;
use common::*;

const EI: f64 = 20000.0;

#[test]
fn many_point_loads() {
    // 4999 loads of 1 kN, evenly spaced on a simply supported 10 m beam.
    // Each end carries 4999/2 = 2499.5.
    // Halfway: M = 2499.5·5 − Σ(5 − 0.002i), i = 1 to 2499
    //            = 12497.5 − (12495 − 0.002·2499·2500/2) = 6250,
    // which is wL²/8 for 500 kN/m.
    // Shear after the i-th load is 2499.5 − i.
    let mut s = Build::default();
    s.node(0.0, 0.0, PIN);
    s.node(10.0, 0.0, ROLLER);
    s.member(0, 1, 1e6, EI);
    for i in 1..5000 {
        s.point(0, f64::from(i) * 10.0 / 5000.0, 0.0, -1.0);
    }
    let out = s.solved();
    near(out.reaction(0)[1], 2499.5);
    near(out.reaction(1)[1], 2499.5);
    assert_eq!(out.segments(0).count(), 5000);
    for (i, segment) in out.segments(0).enumerate() {
        near(segment[2], 2499.5 - i as f64);
    }
    near(out.at(0, 5.0, EI).m, 6250.0);
}

#[test]
fn many_overlapping_uniform_loads() {
    // A 10 m cantilever with 1000 loads of 1 kN/m, the k-th from the fixed end to
    // k/100 m. Total = Σk/100 = 5005 kN. Moment at the root = −Σ(k/100)²/2
    // = −(1000·1001·2001/6)/20000 = −16691.675 kN·m.
    // Between (j − 1)/100 and j/100 the loads j to 1000 act: w = 1001 − j.
    let mut s = Build::default();
    s.node(0.0, 0.0, FIXED);
    s.node(10.0, 0.0, FREE);
    s.member(0, 1, 1e6, EI);
    for k in 1..=1000 {
        s.uniform(0, 0.0, f64::from(k) / 100.0, 0.0, -1.0);
    }
    let out = s.solved();
    near(out.reaction(0)[1], 5005.0);
    near(out.reaction(0)[2], 16691.675);
    near(out.at(0, 0.0, EI).m, -16691.675);
    assert_eq!(out.segments(0).count(), 1000);
    for (j, segment) in out.segments(0).enumerate() {
        near(segment[6], (1000 - j) as f64);
    }
    near(out.before(0, 10.0, EI).v, 0.0);
    near(out.before(0, 10.0, EI).m, 0.0);
}

/// Loads that start and stop inside others, out of order.
#[test]
fn uniform_loads_starting_and_stopping() {
    // On a 10 m cantilever: 4 from 2 to 8, 1 from 0 to 5, 2 from 5 to 10.
    let mut s = Build::default();
    s.node(0.0, 0.0, FIXED);
    s.node(10.0, 0.0, FREE);
    s.member(0, 1, 1e6, EI);
    s.uniform(0, 2.0, 8.0, 0.0, -4.0);
    s.uniform(0, 0.0, 5.0, 0.0, -1.0);
    s.uniform(0, 5.0, 10.0, 0.0, -2.0);
    let out = s.solved();
    // w on 0–2, 2–5, 5–8 and 8–10.
    let w: Vec<f64> = out.segments(0).map(|segment| segment[6]).collect();
    assert_eq!(w, [1.0, 5.0, 6.0, 2.0]);
    // Total 4·6 + 5 + 2·5 = 39.
    near(out.reaction(0)[1], 39.0);
}
