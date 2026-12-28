//! The verification cases from SPEC-FRAMES.md. E = 200 GPa, I = 1e-4 m⁴.
//! Where a case's closed form assumes members that do not stretch, it is solved
//! with a very large A and checked to 1e-9, and with the spec's A = 1 m² to 0.1%.

mod common;
use common::*;

const I: f64 = 1e-4;
const EI: f64 = E * I;
const RIGID: f64 = 1e6;

#[test]
fn case_1_cantilever_column() {
    // EI = 10000. V = P = 10. M = PH = 30. Sway = PH³/3EI = 10·27/30000 = 9 mm.
    let mut s = Build::default();
    s.node(0.0, 0.0, FIXED);
    s.node(0.0, 3.0, FREE);
    s.member(0, 1, E, 10000.0);
    s.force(1, 10.0, 0.0, 0.0);
    let out = s.solved();
    // Pushed right, the left side is in tension, so M is negative.
    near(out.at(0, 0.0, 10000.0).v, 10.0);
    near(out.at(0, 0.0, 10000.0).m, -30.0);
    near(out.reaction(0)[0], -10.0);
    near(out.reaction(0)[2], 30.0);
    near(out.movement(1)[0] * 1000.0, 9.0);
    // Across the member is to its left, which is leftwards on a column.
    near(out.before(0, 3.0, 10000.0).y * 1000.0, -9.0);
}

#[test]
fn case_2_column_shortening() {
    // PH/EA = 100·3/(200e6·0.01) = 0.15 mm.
    let mut s = Build::default();
    s.node(0.0, 0.0, FIXED);
    s.node(0.0, 3.0, FREE);
    s.member(0, 1, E * 0.01, EI);
    s.force(1, 0.0, -100.0, 0.0);
    let out = s.solved();
    near(out.movement(1)[1] * 1000.0, -0.15);
    near(out.ends(0)[3], -100.0);
}

/// A(0,0), B(0,4), C(6,4), D(6,0) with members AB, BC, CD.
fn portal(base: u8, area: f64) -> Build {
    let mut s = Build::default();
    for (x, y, held) in [
        (0.0, 0.0, base),
        (0.0, 4.0, FREE),
        (6.0, 4.0, FREE),
        (6.0, 0.0, base),
    ] {
        s.node(x, y, held);
    }
    for (a, b) in [(0, 1), (1, 2), (2, 3)] {
        s.member(a, b, E * area, EI);
    }
    s
}

/// Cases 3, 4 and 5 at one area, checked by `check`.
fn portals(area: f64, check: fn(f64, f64)) {
    // 3, pinned: k = h/L = 2/3. H = wL²/(4h(2k + 3)) = 135/26. Knee = Hh =
    // 270/13. Midspan = 45 − 270/13 = 315/13.
    let mut s = portal(PIN, area);
    s.uniform(1, 0.0, 6.0, 0.0, -10.0);
    let out = s.solved();
    check(out.reaction(0)[1], 30.0);
    check(out.reaction(3)[1], 30.0);
    check(out.reaction(0)[0], 135.0 / 26.0);
    check(out.reaction(3)[0], -135.0 / 26.0);
    // Read upwards, the outside of each knee: left of AB, right of CD. D is the
    // lower end of CD, so it is read from D.
    check(out.before(0, 4.0, EI).m, -270.0 / 13.0);
    check(out.at(1, 0.0, EI).m, -270.0 / 13.0);
    check(out.before(2, 4.0, EI).m, 270.0 / 13.0);
    check(out.at(1, 3.0, EI).m, 315.0 / 13.0);

    // 4, fixed: H = wL²/(4h(k + 2)) = 135/16. Base = wL²/(12(k + 2)) = 11.25.
    // Knee = 2 × base = 22.5. Midspan = 45 − 22.5 = 22.5.
    let mut s = portal(FIXED, area);
    s.uniform(1, 0.0, 6.0, 0.0, -10.0);
    let out = s.solved();
    check(out.reaction(0)[0], 8.4375);
    check(out.reaction(3)[0], -8.4375);
    check(out.reaction(0)[2], -11.25);
    check(out.reaction(3)[2], 11.25);
    check(out.at(0, 0.0, EI).m, 11.25);
    check(out.at(1, 0.0, EI).m, -22.5);
    check(out.at(1, 3.0, EI).m, 22.5);

    // 5, pinned, 12 sideways at B: H = 6 each, V = 12·4/6 = 8, knees 6·4 = 24.
    let mut s = portal(PIN, area);
    s.force(1, 12.0, 0.0, 0.0);
    let out = s.solved();
    check(out.reaction(0)[0], -6.0);
    check(out.reaction(3)[0], -6.0);
    check(out.reaction(0)[1], -8.0);
    check(out.reaction(3)[1], 8.0);
    check(out.at(1, 0.0, EI).m, 24.0);
    check(out.before(1, 6.0, EI).m, -24.0);
}

#[test]
fn cases_3_to_5_portals_with_members_that_do_not_stretch() {
    portals(RIGID, near);
}

#[test]
fn cases_3_to_5_portals_as_specified() {
    portals(1.0, within);
}

// Case 6, the truss cases with every member end released, is spec_trusses.rs.

#[test]
fn unstable_frames_are_mechanisms() {
    // A pinned portal with a hinge at each knee sways: B and C move together.
    let mut s = portal(PIN, 1.0);
    s.members[1][4] = 1.0;
    s.members[1][5] = 1.0;
    s.force(1, 5.0, 0.0, 0.0);
    let out = s.solve();
    assert_eq!(out.status(), 1);
    near(out.motion()[3], out.motion()[6]);
    near(out.motion()[3].abs(), 1.0);

    // A released rectangle with no diagonal.
    let mut s = Build::default();
    for (x, y, held) in [
        (0.0, 0.0, PIN),
        (4.0, 0.0, ROLLER),
        (4.0, 3.0, FREE),
        (0.0, 3.0, FREE),
    ] {
        s.node(x, y, held);
    }
    for (a, b) in [(0, 1), (1, 2), (2, 3), (3, 0)] {
        s.hinged(a, b, E, EI, true, true);
    }
    s.force(3, 5.0, -5.0, 0.0);
    assert_eq!(s.solve().status(), 1);

    // A frame on one pin spins about it.
    let mut s = Build::default();
    s.node(0.0, 0.0, PIN);
    s.node(0.0, 3.0, FREE);
    s.member(0, 1, E, EI);
    s.force(1, 1.0, 0.0, 0.0);
    let out = s.solve();
    assert_eq!(out.status(), 1);
    // Turning about A, the top goes 3 times as far as the turn.
    near(out.motion()[3], -3.0 * out.motion()[2]);
    near(out.motion()[2], out.motion()[5]);

    // A frame on rollers only slides.
    let mut s = Build::default();
    s.node(0.0, 0.0, ROLLER);
    s.node(6.0, 0.0, ROLLER);
    s.member(0, 1, E, EI);
    s.uniform(0, 0.0, 6.0, 0.0, -10.0);
    let out = s.solve();
    assert_eq!(out.status(), 1);
    near(out.motion()[0], 1.0);
    near(out.motion()[3], 1.0);
}
