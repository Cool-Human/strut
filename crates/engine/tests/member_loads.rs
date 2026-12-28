//! Partial uniform and moment loads on a 4 m member between two held nodes, with
//! each arrangement of hinges, against hand formulas. M1 and M2 are the moments
//! on the member's ends, anticlockwise positive.

mod common;
use common::*;

const EI: f64 = 20000.0;

fn member(at_from: bool, at_to: bool) -> Build {
    let mut s = Build::default();
    s.node(0.0, 0.0, FIXED);
    s.node(4.0, 0.0, FIXED);
    s.hinged(0, 1, 1e6, EI, at_from, at_to);
    s
}

#[track_caller]
fn ends(out: &Out, expected: [f64; 6]) {
    for (&actual, expected) in out.ends(0).iter().zip(expected) {
        near(actual, expected);
    }
}

#[test]
fn uniform_load_over_the_first_half() {
    // w = 8 over 0 to a = 2 of L = 4, 16 in all, centred 1 from A.
    // Fixed both ends: VA = wa(2L³ − 2a²L + a³)/2L³ = 13, VB = 3,
    // MA = wa²(6L² − 8aL + 3a²)/12L² = 22/3, MB = wa³(4L − 3a)/12L² = 10/3.
    // Hinge at A: MB = 10/3 + (22/3)/2 = 7, VA = (16·3 − 7)/4 = 10.25.
    // Hinge at B: MA = 22/3 + (10/3)/2 = 9, VA = (16·3 + 9)/4 = 14.25.
    // Both: VA = 16·3/4 = 12.
    for (at_from, at_to, v1, m1, m2) in [
        (false, false, 13.0, 22.0 / 3.0, -10.0 / 3.0),
        (true, false, 10.25, 0.0, -7.0),
        (false, true, 14.25, 9.0, 0.0),
        (true, true, 12.0, 0.0, 0.0),
    ] {
        let mut s = member(at_from, at_to);
        s.uniform(0, 0.0, 2.0, 0.0, -8.0);
        let out = s.solved();
        ends(&out, [0.0, v1, m1, 0.0, 16.0 - v1, m2]);
        // Halfway, everything loaded is behind: M = −MA + VA·2 − 16·1.
        near(out.at(0, 2.0, EI).m, -m1 + v1 * 2.0 - 16.0);
        near(out.at(0, 2.0, EI).v, v1 - 16.0);
        near(out.before(0, 4.0, EI).m, m2);
        // Fixed nodes: the member ends where it started.
        near(out.before(0, 4.0, EI).y * 1000.0, 0.0);
    }
}

#[test]
fn moment_load_at_the_quarter_point() {
    // M = 10 anticlockwise at a = 1, b = 3.
    // Fixed both ends: V1 = 6Mab/L³ = 45/16, M1 = Mb(2a − b)/L² = −15/8,
    // M2 = Ma(2b − a)/L² = 25/8.
    // Hinge at A: M2 = 25/8 + 15/16 = 65/16, V1 = (M + M2)/L = 225/64.
    // Hinge at B: M1 = −15/8 − 25/16 = −55/16, V1 = (M + M1)/L = 105/64.
    // Both: V1 = M/L = 2.5.
    for (at_from, at_to, v1, m1, m2) in [
        (false, false, 45.0 / 16.0, -15.0 / 8.0, 25.0 / 8.0),
        (true, false, 225.0 / 64.0, 0.0, 65.0 / 16.0),
        (false, true, 105.0 / 64.0, -55.0 / 16.0, 0.0),
        (true, true, 2.5, 0.0, 0.0),
    ] {
        let mut s = member(at_from, at_to);
        s.moment(0, 1.0, 10.0);
        let out = s.solved();
        ends(&out, [0.0, v1, m1, 0.0, -v1, m2]);
        // The moment drops M by 10 where it acts.
        near(out.before(0, 1.0, EI).m, -m1 + v1);
        near(out.at(0, 1.0, EI).m, -m1 + v1 - 10.0);
        near(out.before(0, 4.0, EI).m, m2);
        near(out.before(0, 4.0, EI).y * 1000.0, 0.0);
    }
}

#[test]
fn axial_shares_of_a_partial_uniform_load() {
    // 6 along over 1 to 3, 12 in all, centred on the middle: 6 to each end.
    let mut s = member(false, false);
    s.uniform(0, 1.0, 3.0, 6.0, 0.0);
    let out = s.solved();
    ends(&out, [-6.0, 0.0, 0.0, -6.0, 0.0, 0.0]);
    near(out.at(0, 0.0, EI).n, 6.0);
    near(out.at(0, 2.0, EI).n, 0.0);
    near(out.before(0, 4.0, EI).n, -6.0);
}

#[test]
fn a_moment_on_the_end_of_a_simple_beam() {
    // M = 10 anticlockwise just at A: reactions ±M/L = 2.5, turns at A
    // ML/3EI = 40/60000 and at B −ML/6EI = −40/120000.
    let mut s = Build::default();
    s.node(0.0, 0.0, PIN);
    s.node(4.0, 0.0, ROLLER);
    s.member(0, 1, 1e6, EI);
    s.moment(0, 0.0, 10.0);
    let out = s.solved();
    near(out.reaction(0)[1], 2.5);
    near(out.reaction(1)[1], -2.5);
    near(out.movement(0)[2] * 1000.0, 2.0 / 3.0);
    near(out.movement(1)[2] * 1000.0, -1.0 / 3.0);
    near(out.at(0, 0.0, EI).m, -10.0);
}

#[test]
fn a_member_drawn_backwards_is_read_left_to_right() {
    // The same loads on a member from (4,0) to (0,0): distances are then from
    // the right. Uniform 0 to 2 from the right, moment at 3 from the right.
    let mut s = Build::default();
    s.node(4.0, 0.0, FIXED);
    s.node(0.0, 0.0, FIXED);
    s.hinged(0, 1, 1e6, EI, true, false);
    s.moment(0, 3.0, 10.0);
    let out = s.solved();
    // Released at `from`, which is the right hand end as read.
    near(out.member(0)[0], 1.0);
    ends(
        &out,
        [0.0, 105.0 / 64.0, -55.0 / 16.0, 0.0, -105.0 / 64.0, 0.0],
    );
}

#[test]
fn stiffness_and_loads_are_returned_when_small() {
    // One free node at the end of a cantilever of L = 2, EI = 20000, EA = 1000:
    // EA/L = 500, 12EI/L³ = 30000, −6EI/L² = −30000, 4EI/L = 40000.
    let mut s = Build::default();
    s.node(0.0, 0.0, FIXED);
    s.node(2.0, 0.0, FREE);
    s.member(0, 1, 1000.0, EI);
    s.uniform(0, 0.0, 2.0, 0.0, -6.0);
    let out = s.solved();
    let (free, k) = out.stiffness();
    assert_eq!(free, [3.0, 4.0, 5.0]);
    for (&actual, expected) in k.iter().zip([
        500.0, 0.0, 0.0, 0.0, 30000.0, -30000.0, 0.0, -30000.0, 40000.0,
    ]) {
        near(actual, expected);
    }
    // wL/2 = 6 down, and the fixed-end moment wL²/12 = 2.
    near(out.load(1)[1], -6.0);
    near(out.load(1)[2], 2.0);
}
