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

    // The loads in order along the member, so that no stretch looks through them
    // all. Sorting keeps loads at one place in the order they were given.
    let mut steps = Vec::new();
    let mut starts = Vec::new();
    let mut stops = Vec::new();
    for &load in &member.loads {
        match load {
            Load::Point { a, .. } | Load::Moment { a, .. } => steps.push((a, load)),
            Load::Uniform {
                a,
                b,
                along,
                across,
            } => {
                starts.push((a, along, across));
                stops.push((b, along, across));
            }
        }
    }
    steps.sort_by(|p, q| p.0.total_cmp(&q.0));
    starts.sort_by(|p, q| p.0.total_cmp(&q.0));
    stops.sort_by(|p, q| p.0.total_cmp(&q.0));

    // Movement along and to the left of the member at each end.
    let [u1, v1, _, u2, v2, _] = member.dofs().map(|dof| moved[dof]);
    let along = |u: Dd, v: Dd| (member.cos * u + member.sin * v).hi;
    let across = |u: Dd, v: Dd| (member.cos * v - member.sin * u).hi;

    let chain = |slope_start: f64, out: &mut Vec<f64>| {
        let mut n = -ends[0];
        let mut v = ends[1];
        let mut m = -ends[2];
        let (mut slope, mut y, mut u) = (slope_start, across(u1, v1), along(u1, v1));
        let (mut step, mut start, mut stop) = (0, 0, 0);
        // The uniform loads on the stretch, summed. Held in double length, so
        // taking a load off again leaves no rounding behind.
        let (mut sum_along, mut sum_across) = (Dd::default(), Dd::default());
        for pair in xs.windows(2) {
            let (x0, x1) = (pair[0], pair[1]);
            while step < steps.len() && steps[step].0 <= x0 {
                match steps[step].1 {
                    Load::Point { a, along, across } if a == x0 => {
                        n -= along;
                        v += across;
                    }
                    // An anticlockwise moment reduces sagging to its right.
                    Load::Moment { a, moment } if a == x0 => m -= moment,
                    _ => {}
                }
                step += 1;
            }
            while start < starts.len() && starts[start].0 <= x0 {
                sum_along = sum_along + Dd::from(starts[start].1);
                sum_across = sum_across + Dd::from(starts[start].2);
                start += 1;
            }
            while stop < stops.len() && stops[stop].0 <= x0 {
                sum_along = sum_along - Dd::from(stops[stop].1);
                sum_across = sum_across - Dd::from(stops[stop].2);
                stop += 1;
            }
            if start == stop {
                (sum_along, sum_across) = (Dd::default(), Dd::default());
            }
            // w is positive towards the right-hand side, p towards the end.
            let (w, p) = ((-sum_across).hi, sum_along.hi);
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
