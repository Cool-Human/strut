//! The verification cases from SPEC.md. EI = 200 GPa × 1e-4 m⁴ = 20000 kN·m².

mod common;
use common::*;

const EI: f64 = 20000.0;

/// A level beam with a node at each of `xs`, which must run left to right.
fn beam(xs: &[(f64, u8)], ei: f64) -> Build {
    let mut s = Build::default();
    for &(x, held) in xs {
        s.node(x, 0.0, held);
    }
    for n in 1..xs.len() {
        s.member(n - 1, n, 1.0, ei);
    }
    s
}

#[test]
fn case_1_point_load_at_midspan() {
    // R = P/2 = 6. M = PL/4 = 12·6/4 = 18.
    let mut s = beam(&[(0.0, PIN), (6.0, PIN)], EI);
    s.point(0, 3.0, 0.0, -12.0);
    let out = s.solved();
    near(out.reaction(0)[1], 6.0);
    near(out.reaction(1)[1], 6.0);
    near(out.at(0, 3.0, EI).m, 18.0);
}

#[test]
fn case_2_uniform_load() {
    // R = wL/2 = 20. M = wL²/8 = 10·16/8 = 20.
    let mut s = beam(&[(0.0, PIN), (4.0, PIN)], EI);
    s.uniform(0, 0.0, 4.0, 0.0, -10.0);
    let out = s.solved();
    near(out.reaction(0)[1], 20.0);
    near(out.reaction(1)[1], 20.0);
    near(out.at(0, 2.0, EI).m, 20.0);
    near(out.at(0, 2.0, EI).v, 0.0);
}

#[test]
fn case_3_point_load_off_centre() {
    // RA = 12·4/6 = 8. RB = 12·2/6 = 4. M = 8·2 = 16.
    let mut s = beam(&[(0.0, PIN), (6.0, PIN)], EI);
    s.point(0, 2.0, 0.0, -12.0);
    let out = s.solved();
    near(out.reaction(0)[1], 8.0);
    near(out.reaction(1)[1], 4.0);
    near(out.before(0, 2.0, EI).m, 16.0);
    near(out.before(0, 2.0, EI).v, 8.0);
    near(out.at(0, 2.0, EI).v, -4.0);
}

#[test]
fn case_4_cantilever() {
    // EI = 10000. R = P = 5. M = −PL = −15. δ = PL³/3EI = 5·27/30000 = 4.5 mm.
    let mut s = beam(&[(0.0, FIXED), (3.0, LEVEL)], 10000.0);
    s.force(1, 0.0, -5.0, 0.0);
    let out = s.solved();
    near(out.reaction(0)[1], 5.0);
    near(out.reaction(0)[2], 15.0);
    near(out.at(0, 0.0, 10000.0).m, -15.0);
    near(out.movement(1)[1] * 1000.0, -4.5);
    // Slope PL²/2EI = 45/20000, clockwise.
    near(out.movement(1)[2], -0.00225);
    near(out.before(0, 3.0, 10000.0).y * 1000.0, -4.5);
}

#[test]
fn case_5_fixed_both_ends() {
    // R = wL/2 = 30. Ends −wL²/12 = −25. Midspan wL²/24 = 12.5.
    let mut s = beam(&[(0.0, FIXED), (5.0, FIXED)], EI);
    s.uniform(0, 0.0, 5.0, 0.0, -12.0);
    let out = s.solved();
    assert_eq!(out.free(), 0);
    near(out.reaction(0)[1], 30.0);
    near(out.reaction(1)[1], 30.0);
    near(out.at(0, 0.0, EI).m, -25.0);
    near(out.before(0, 5.0, EI).m, -25.0);
    near(out.at(0, 2.5, EI).m, 12.5);
}

#[test]
fn case_6_propped_cantilever() {
    // RA = 5wL/8 = 20. RB = 3wL/8 = 12. MA = −wL²/8 = −16.
    // V = 0 at x = 20/8 = 2.5, where M = 9wL²/128 = 9.
    let mut s = beam(&[(0.0, FIXED), (4.0, PIN)], EI);
    s.uniform(0, 0.0, 4.0, 0.0, -8.0);
    let out = s.solved();
    near(out.reaction(0)[1], 20.0);
    near(out.reaction(1)[1], 12.0);
    near(out.at(0, 0.0, EI).m, -16.0);
    near(out.at(0, 2.5, EI).m, 9.0);
    near(out.at(0, 2.5, EI).v, 0.0);
}

#[test]
fn case_7_two_equal_spans() {
    // Ends 3wL/8 = 15. Middle 10wL/8 = 50. M over middle = −wL²/8 = −20.
    let mut s = beam(&[(0.0, PIN), (4.0, PIN), (8.0, PIN)], EI);
    s.uniform(0, 0.0, 4.0, 0.0, -10.0);
    s.uniform(1, 0.0, 4.0, 0.0, -10.0);
    let out = s.solved();
    for (node, force) in [(0, 15.0), (1, 50.0), (2, 15.0)] {
        near(out.reaction(node)[1], force);
    }
    near(out.before(0, 4.0, EI).m, -20.0);
    near(out.at(1, 0.0, EI).m, -20.0);
}

#[test]
fn single_roller_is_a_mechanism() {
    // The beam spins about the roller: the ends move opposite ways by the same.
    let mut s = beam(&[(0.0, LEVEL), (3.0, PIN), (6.0, LEVEL)], EI);
    s.point(0, 1.0, 0.0, -12.0);
    let out = s.solve();
    assert_eq!(out.status(), 1);
    let motion = out.motion();
    near(motion[1] + motion[7], 0.0);
    near(motion[4], 0.0);
    near(motion[2], motion[8]);
}
