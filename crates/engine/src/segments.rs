//! Values along a member, from the equilibrium of its end forces: stretches
//! with no jumps, ten numbers each.

use crate::model::{Load, Member};
use crate::refine::Dd;

/// Appends x0, x1, V0, M0, slope0, y0, w, N0, p, u0 for each stretch.
pub fn build(member: &Member, ends: &[f64; 6], moved: &[Dd], out: &mut Vec<f64>) {
    let length = member.length.hi;
    let mut xs = vec![0.0, length];
    for &load in &member.loads {
        match load {
            Load::Point { a, .. } | Load::Moment { a, .. } => xs.push(a),
            Load::Uniform { a, b, .. } => xs.extend([a, b]),
        }
    }
    xs.sort_by(f64::total_cmp);
    xs.dedup();

    // Movement along and to the left of the member at each end.
    let [u1, v1, _, u2, v2, _] = member.dofs().map(|dof| moved[dof]);
    let along = |u: Dd, v: Dd| (member.cos * u + member.sin * v).hi;
    let across = |u: Dd, v: Dd| (member.cos * v - member.sin * u).hi;

    let chain = |slope_start: f64, out: &mut Vec<f64>| {
        let mut n = -ends[0];
        let mut v = ends[1];
        let mut m = -ends[2];
        let (mut slope, mut y, mut u) = (slope_start, across(u1, v1), along(u1, v1));
        for pair in xs.windows(2) {
            let (x0, x1) = (pair[0], pair[1]);
            // w is positive towards the right-hand side, p towards the end.
            let (mut w, mut p) = (0.0, 0.0);
            for &load in &member.loads {
                match load {
                    Load::Point { a, along, across } if a == x0 => {
                        n -= along;
                        v += across;
                    }
                    // An anticlockwise moment reduces sagging to its right.
                    Load::Moment { a, moment } if a == x0 => m -= moment,
                    Load::Uniform {
                        a,
                        b,
                        along,
                        across,
                    } if a <= x0 && b >= x1 => {
                        w -= across;
                        p += along;
                    }
                    _ => {}
                }
            }
            out.extend([x0, x1, v, m, slope, y, w, n, p, u]);
            let s = x1 - x0;
            u += (n * s - p * s * s / 2.0) / member.ea;
            y += slope * s
                + (m * s * s / 2.0 + v * s.powi(3) / 6.0 - w * s.powi(4) / 24.0) / member.ei;
            slope += (m * s + v * s * s / 2.0 - w * s.powi(3) / 6.0) / member.ei;
            m += v * s - w * s * s / 2.0;
            v -= w * s;
            n -= p * s;
        }
        y
    };

    // The start slope comes from where the ends are, not from how the node
    // turns, so it is right when the start is released.
    let first = out.len();
    let end_y = chain(0.0, out);
    out.truncate(first);
    chain((across(u2, v2) - end_y) / length, out);
}
