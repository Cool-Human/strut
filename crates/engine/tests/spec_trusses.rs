//! The verification cases from SPEC-2A.md, with every member end released.
//! EA = 200 GPa × 1000 mm² = 200000 kN.

mod common;
use common::*;

const EA: f64 = 200000.0;

fn truss(nodes: &[(f64, f64, u8)], members: &[(usize, usize)]) -> Build {
    let mut s = Build::default();
    for &(x, y, held) in nodes {
        s.node(x, y, held);
    }
    for &(a, b) in members {
        // EI plays no part in a member released at both ends.
        s.hinged(a, b, EA, 2e4, true, true);
    }
    s
}

/// Tension positive; no shear or moment anywhere.
#[track_caller]
fn forces(out: &Out, expected: &[f64]) {
    for (m, &force) in expected.iter().enumerate() {
        let ends = out.ends(m);
        near(-ends[0], force);
        near(ends[3], force);
        for at in [1, 2, 4, 5] {
            near(ends[at], 0.0);
        }
    }
}

/// A, B, C and members AC, BC, AB. AC and BC are 2.5 long: across 0.8, up 0.6.
fn triangle(right: f64, down: f64) -> Out {
    let mut s = truss(
        &[(0.0, 0.0, PIN), (4.0, 0.0, ROLLER), (2.0, 1.5, FREE)],
        &[(0, 2), (1, 2), (0, 1)],
    );
    s.force(2, right, -down, 0.0);
    s.solved()
}

#[test]
fn case_1_triangle_load_down() {
    // C: 2·F·0.6 = −12, so F = −10. A: AB = 10·0.8 = 8. Reactions 12/2 = 6.
    let out = triangle(0.0, 12.0);
    near(out.reaction(0)[1], 6.0);
    near(out.reaction(1)[1], 6.0);
    forces(&out, &[-10.0, -10.0, 8.0]);
    assert!(out.movement(2)[2].is_nan(), "nothing turns at C");
}

#[test]
fn case_2_triangle_load_right() {
    // About A: 4·By = 6·1.5, so By = 2.25. B: BC = −2.25/0.6, AB = 3.75·0.8.
    let out = triangle(6.0, 0.0);
    near(out.reaction(0)[0], -6.0);
    near(out.reaction(0)[1], -2.25);
    near(out.reaction(1)[1], 2.25);
    forces(&out, &[3.75, -3.75, 3.0]);
}

#[test]
fn case_3_bracket() {
    // C: BC·3/5 = 9, so BC = 15; AC = −15·4/5 = −12.
    let mut s = truss(
        &[(0.0, 0.0, PIN), (0.0, 3.0, PIN), (4.0, 0.0, FREE)],
        &[(0, 2), (1, 2)],
    );
    s.force(2, 0.0, -9.0, 0.0);
    let out = s.solved();
    forces(&out, &[-12.0, 15.0]);
    near(out.reaction(0)[0], 12.0);
    near(out.reaction(0)[1], 0.0);
    near(out.reaction(1)[0], -12.0);
    near(out.reaction(1)[1], 9.0);
}

/// A, B, D, C and members AD, DB, AC, CB, CD.
fn king_post(at_c: f64, at_d: f64) -> Out {
    let mut s = truss(
        &[
            (0.0, 0.0, PIN),
            (6.0, 0.0, ROLLER),
            (3.0, 0.0, FREE),
            (3.0, 2.0, FREE),
        ],
        &[(0, 2), (2, 1), (0, 3), (3, 1), (3, 2)],
    );
    s.force(3, 0.0, -at_c, 0.0);
    s.force(2, 0.0, -at_d, 0.0);
    s.solved()
}

#[test]
fn cases_4_and_5_king_post() {
    // A: AC·2/√13 = −5, so AC = −2.5·√13 = −9.014; AD = 9.014·3/√13 = 7.5.
    // CD is 0 with the load at C, and holds all 10 with it at D.
    let rafter = -2.5 * 13f64.sqrt();
    forces(&king_post(10.0, 0.0), &[7.5, 7.5, rafter, rafter, 0.0]);
    forces(&king_post(0.0, 10.0), &[7.5, 7.5, rafter, rafter, 10.0]);
}

#[test]
fn case_6_three_hangers() {
    // If J drops d: QJ = EA·d/4 and PJ = EA·d·0.8/5. Up:
    // EA·d·(1/4 + 2·0.8²/5) = 0.506·EA·d = 50.6, so EA·d = 100: QJ = 25,
    // PJ = 16, d = 100/200000 m = 0.5 mm.
    let mut s = truss(
        &[
            (-3.0, 4.0, PIN),
            (0.0, 4.0, PIN),
            (3.0, 4.0, PIN),
            (0.0, 0.0, FREE),
        ],
        &[(0, 3), (1, 3), (2, 3)],
    );
    s.force(3, 0.0, -50.6, 0.0);
    let out = s.solved();
    forces(&out, &[16.0, 25.0, 16.0]);
    near(out.movement(3)[1] * 1000.0, -0.5);
    near(out.movement(3)[0], 0.0);
}

#[test]
fn rectangle_without_a_diagonal_is_a_mechanism() {
    // The two top joints sway together; nothing else moves.
    let mut s = truss(
        &[
            (0.0, 0.0, PIN),
            (4.0, 0.0, ROLLER),
            (4.0, 3.0, FREE),
            (0.0, 3.0, FREE),
        ],
        &[(0, 1), (1, 2), (2, 3), (3, 0)],
    );
    s.force(3, 5.0, -5.0, 0.0);
    let out = s.solve();
    assert_eq!(out.status(), 1);
    let motion = out.motion();
    near(motion[6], motion[9]);
    near(motion[6].abs().max(motion[3].abs()), 1.0);
    near(motion[7], 0.0);
    near(motion[10], 0.0);
}

#[test]
fn braced_and_unbraced_panel_is_a_mechanism() {
    // 9 members + 3 reactions = 2 × 6 joints, yet the second panel folds.
    let mut s = truss(
        &[
            (0.0, 0.0, PIN),
            (3.0, 0.0, FREE),
            (6.0, 0.0, ROLLER),
            (0.0, 3.0, FREE),
            (3.0, 3.0, FREE),
            (6.0, 3.0, FREE),
        ],
        &[
            (0, 1),
            (1, 2),
            (3, 4),
            (4, 5),
            (0, 3),
            (1, 4),
            (2, 5),
            (0, 4),
            (1, 3),
        ],
    );
    s.force(5, 0.0, -5.0, 0.0);
    assert_eq!(s.solve().status(), 1);
}

#[test]
fn members_in_a_line_are_a_mechanism() {
    let mut s = truss(
        &[(0.0, 0.0, PIN), (2.0, 0.0, FREE), (4.0, 0.0, PIN)],
        &[(0, 1), (1, 2)],
    );
    s.force(1, 0.0, -5.0, 0.0);
    let out = s.solve();
    assert_eq!(out.status(), 1);
    near(out.motion()[4], 1.0);
    near(out.motion()[3], 0.0);
}

#[test]
fn sloping_members_in_a_line_are_a_mechanism() {
    // The same on a slope, where rounding leaves the stiffness not quite zero.
    let mut s = truss(
        &[(0.0, 0.0, PIN), (1.3, 0.7, FREE), (2.6, 1.4, PIN)],
        &[(0, 1), (1, 2)],
    );
    s.force(1, 0.0, -5.0, 0.0);
    assert_eq!(s.solve().status(), 1);
}
