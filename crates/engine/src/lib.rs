//! One stiffness solver for beams, trusses and frames. Every node moves
//! [right, up, turn] and every member is a straight Euler-Bernoulli member
//! with optional hinges. A truss has every end released; a beam is a level
//! frame with `right` held everywhere. The caller keeps the words and checks.
//!
//! Units: kN, m, kN·m, kN/m, and EA in kN, EI in kN·m². x is right, y is up,
//! rotation anticlockwise positive.
//!
//! # Input
//! `[nodes, members, loads]`, then
//! - per node: x, y, held (1 right + 2 up + 4 turn), Fx (right), Fy (up),
//!   M (anticlockwise)
//! - per member: from node, to node, EA, EI, release at from (0/1),
//!   release at to (0/1)
//! - per member load: member, kind (0 point, 1 uniform, 2 moment), a, b,
//!   right, up, moment. `a` is measured from the member's `from` end. A
//!   uniform load covers a to b and `right`, `up` are per metre of member;
//!   otherwise b is unused.
//!
//! # Output
//! `[total length, status, free count, segment count]`. Status 0 solved,
//! 1 mechanism, 2 bad input.
//!
//! Status 1: 3 per node, the motion (0 where nothing moves).
//!
//! Status 0:
//! - 3 per node: movement [right, up, turn]; turn is NaN where nothing
//!   holds or turns it
//! - 3 per node: reaction (0 where not held)
//! - 3 per node: applied load less fixed-end forces
//! - per member, 12: swapped (0/1), length, cos, sin, first segment,
//!   segment count, N1, V1, M1, N2, V2, M2 (forces on the member in its own
//!   axes, as read from left to right or bottom to top)
//! - per segment, 10: x0, x1, V0, M0, slope0, y0, w, N0, p, u0
//! - if the free count is at most 40: the free degrees of freedom
//!   (3·node + part), then K over them, row by row

mod c_api;
mod model;
mod refine;
mod segments;
mod sparse;

pub use c_api::{strut_alloc, strut_free, strut_solve};

use model::Model;
use sparse::Factored;

/// The largest number of free degrees of freedom for which K is returned.
const SHOWN: usize = 40;

/// Solves a structure laid out as described at the top of this crate.
pub fn solve(input: &[f64]) -> Vec<f64> {
    solve_with(input, &mut |_| {})
}

/// As `solve`, calling `lap` as each stage ends. The crate cannot keep time
/// itself, because there is no clock on wasm32-unknown-unknown.
pub fn solve_with(input: &[f64], lap: &mut dyn FnMut(&'static str)) -> Vec<f64> {
    attempt(input, lap).unwrap_or_else(|| vec![4.0, 2.0, 0.0, 0.0])
}

/// None for bad input, including numbers too large to work with.
fn attempt(input: &[f64], lap: &mut dyn FnMut(&'static str)) -> Option<Vec<f64>> {
    let model = Model::read(input)?;
    lap("read");
    let free = model.free();
    let matrix = sparse::assemble(&model, &free)?;
    lap("assembly");

    let factor = match sparse::factorise(&matrix)? {
        Factored::Stable(factor) => factor,
        Factored::Mechanism(motion) => {
            let mut out = vec![0.0, 1.0, free.len() as f64, 0.0];
            let start = out.len();
            out.resize(start + 3 * model.nodes.len(), 0.0);
            for (&dof, value) in free.iter().zip(motion) {
                out[start + dof] = value;
            }
            out[0] = out.len() as f64;
            return Some(out);
        }
    };
    lap("factorisation");

    let moved = refine::solve(&model, &free, &matrix, &factor);
    let state = refine::balance(&model, &moved);
    lap("refinement");

    let n = model.nodes.len();
    let mut movements: Vec<f64> = moved.iter().map(|u| u.hi).collect();
    for (node, turns) in model.turning().iter().enumerate() {
        if !turns && !model.nodes[node].held(2) {
            movements[3 * node + 2] = f64::NAN;
        }
    }
    let reactions: Vec<f64> = (0..3 * n)
        .map(|dof| {
            if model.nodes[dof / 3].held(dof % 3) {
                (state.pull[dof] - model.applied(dof)).hi
            } else {
                0.0
            }
        })
        .collect();
    let loads = refine::loads(&model);

    let mut segments = Vec::new();
    let mut members = Vec::with_capacity(12 * model.members.len());
    for (member, ends) in model.members.iter().zip(&state.ends) {
        let first = segments.len() / 10;
        segments::build(member, ends, &moved, &mut segments);
        members.extend([
            f64::from(u8::from(member.swapped)),
            member.length.hi,
            member.cos.hi,
            member.sin.hi,
            first as f64,
            (segments.len() / 10 - first) as f64,
        ]);
        members.extend(ends);
    }
    lap("segments");

    let finite = |values: &[f64]| values.iter().all(|v| v.is_finite());
    if !(moved.iter().all(|u| u.hi.is_finite())
        && finite(&reactions)
        && finite(&loads)
        && finite(&members)
        && finite(&segments))
    {
        return None;
    }

    let mut out = vec![0.0, 0.0, free.len() as f64, (segments.len() / 10) as f64];
    for part in [movements, reactions, loads, members, segments] {
        out.extend(part);
    }
    if free.len() <= SHOWN {
        out.extend(free.iter().map(|&dof| dof as f64));
        out.extend(matrix.dense());
    }
    out[0] = out.len() as f64;
    Some(out)
}
