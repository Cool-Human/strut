//! Long mechanisms, and balance on large frames.

mod common;
use common::*;

/// How far a motion stretches each member, which in a mechanism is not at all.
fn stretches(s: &Build, motion: &[f64]) -> f64 {
    s.members
        .iter()
        .map(|m| {
            let (i, j) = (m[0] as usize, m[1] as usize);
            let (dx, dy) = (s.nodes[j][0] - s.nodes[i][0], s.nodes[j][1] - s.nodes[i][1]);
            let (du, dv) = (
                motion[3 * j] - motion[3 * i],
                motion[3 * j + 1] - motion[3 * i + 1],
            );
            ((dx * du + dy * dv) / dx.hypot(dy)).abs()
        })
        .fold(0.0, f64::max)
}

#[test]
fn a_missing_diagonal_is_found_in_a_long_truss() {
    for panels in [50, 200, 2500] {
        for missing in [0, panels / 2, panels - 1] {
            let s = row(panels, Some(missing));
            let out = s.solve();
            assert_eq!(out.status(), 1, "{panels} panels, none in {missing}");
            let motion = out.motion();
            assert!(motion.iter().any(|&v| (v - 1.0).abs() < 1e-12));
            let stretch = stretches(&s, motion);
            assert!(
                stretch < 1e-6,
                "{panels} panels, none in {missing}: stretches {stretch}"
            );
        }
    }
}

/// The largest out-of-balance force or moment at any node, over the largest
/// force or moment anywhere.
fn imbalance(s: &Build, out: &Out) -> f64 {
    let mut sum: Vec<f64> = (0..3 * s.nodes.len())
        .map(|dof| s.nodes[dof / 3][3 + dof % 3] + out.reaction(dof / 3)[dof % 3])
        .collect();
    let mut largest = 0.0_f64;
    for (n, m) in s.members.iter().enumerate() {
        let v = out.member(n);
        let (cos, sin) = (v[2], v[3]);
        let (i, j) = (m[0] as usize, m[1] as usize);
        let nodes = if v[0] == 1.0 { [j, i] } else { [i, j] };
        for (end, node) in nodes.into_iter().enumerate() {
            let [along, across, turn] = [0, 1, 2].map(|part| out.ends(n)[3 * end + part]);
            sum[3 * node] -= cos * along - sin * across;
            sum[3 * node + 1] -= sin * along + cos * across;
            sum[3 * node + 2] -= turn;
            largest = largest.max(along.abs()).max(across.abs()).max(turn.abs());
        }
    }
    sum.iter().fold(0.0, |a: f64, v| a.max(v.abs())) / largest
}

#[test]
fn a_complete_long_truss_solves() {
    // 199 loads of 1, and one on the far top corner: 200 in all, the reactions.
    let s = row(200, None);
    let out = s.solved();
    near(out.reaction(0)[1] + out.reaction(400)[1], 200.0);
    // About the pin: the loads are at 1, 2, ..., 200, so 200·201/2 over 200.
    near(out.reaction(400)[1], 100.5);
    assert!(imbalance(&s, &out) < 1e-12);
}

#[test]
fn forces_balance_at_every_node() {
    // 3·7 bays up to 70·71 = 70 × (71 + 70) = 9870 members.
    for (bays, storeys) in [(3, 7), (15, 16), (31, 32), (70, 70)] {
        let s = grid(bays, storeys);
        let out = s.solved();
        let worst = imbalance(&s, &out);
        assert!(worst < 1e-12, "{} members: {worst}", s.members.len());
        // The reactions carry all the sideways load.
        let base: f64 = (0..=bays).map(|i| out.reaction(i)[0]).sum();
        near(base, -12.0 * storeys as f64);
    }
}

#[test]
fn a_long_slender_cantilever_solves_to_full_precision() {
    // 500 members of length 1, P = 1 at the tip: δ = PL³/3EI =
    // 500³/(3·20000) = 6250/3, slope PL²/2EI = 6.25, base moment PL = 500.
    let mut s = Build::default();
    s.node(0.0, 0.0, FIXED);
    for i in 1..=500 {
        s.node(f64::from(i), 0.0, FREE);
        s.member(i as usize - 1, i as usize, 2e8, 2e4);
    }
    s.force(500, 0.0, -1.0, 0.0);
    let out = s.solved();
    near(out.movement(500)[1], -6250.0 / 3.0);
    near(out.movement(500)[2], -6.25);
    near(out.reaction(0)[2], 500.0);
}
