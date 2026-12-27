//! Double-double arithmetic, and the forces in the members worked out from the
//! member data. Refining against these corrects what rounding did to the
//! assembled matrix, however stiff some terms are next to others.

use std::ops::{Add, Div, Mul, Neg, Sub};

use crate::model::{Member, Model};
use crate::sparse::{Factor, Matrix};

/// A number held as a sum of two, with about twice the digits of one.
#[derive(Clone, Copy, Default)]
pub struct Dd {
    pub hi: f64,
    pub lo: f64,
}

/// a + b and its rounding error.
fn two_sum(a: f64, b: f64) -> (f64, f64) {
    let s = a + b;
    let t = s - a;
    (s, (a - (s - t)) + (b - t))
}

/// a in two halves whose products are exact.
fn split(a: f64) -> (f64, f64) {
    let t = 134_217_729.0 * a;
    let high = t - (t - a);
    (high, a - high)
}

/// a × b and its rounding error. Without `mul_add`, which wasm does in software.
fn two_prod(a: f64, b: f64) -> (f64, f64) {
    let p = a * b;
    let ((ah, al), (bh, bl)) = (split(a), split(b));
    (p, ((ah * bh - p) + ah * bl + al * bh) + al * bl)
}

fn normal(hi: f64, lo: f64) -> Dd {
    let s = hi + lo;
    Dd {
        hi: s,
        lo: lo - (s - hi),
    }
}

impl From<f64> for Dd {
    fn from(hi: f64) -> Dd {
        Dd { hi, lo: 0.0 }
    }
}

impl Dd {
    pub fn difference(a: f64, b: f64) -> Dd {
        let (hi, lo) = two_sum(a, -b);
        Dd { hi, lo }
    }

    pub fn sqrt(self) -> Dd {
        if self.hi == 0.0 {
            return self;
        }
        let root = self.hi.sqrt();
        let (p, e) = two_prod(root, root);
        normal(root, ((self.hi - p) - e + self.lo) / (2.0 * root))
    }
}

impl Neg for Dd {
    type Output = Dd;
    fn neg(self) -> Dd {
        Dd {
            hi: -self.hi,
            lo: -self.lo,
        }
    }
}

impl Add for Dd {
    type Output = Dd;
    fn add(self, other: Dd) -> Dd {
        let (s, e) = two_sum(self.hi, other.hi);
        let (t, f) = two_sum(self.lo, other.lo);
        let first = normal(s, e + t);
        normal(first.hi, first.lo + f)
    }
}

impl Sub for Dd {
    type Output = Dd;
    fn sub(self, other: Dd) -> Dd {
        self + -other
    }
}

impl Mul for Dd {
    type Output = Dd;
    fn mul(self, other: Dd) -> Dd {
        let (p, e) = two_prod(self.hi, other.hi);
        normal(p, e + self.hi * other.lo + self.lo * other.hi)
    }
}

impl Div for Dd {
    type Output = Dd;
    fn div(self, other: Dd) -> Dd {
        let first = self.hi / other.hi;
        let rest = self - other * Dd::from(first);
        normal(first, rest.hi / other.hi)
    }
}

/// The forces on a member, [N1, V1, M1, N2, V2, M2], from how its ends moved.
/// Working from the difference of the end movements keeps the digits that a
/// product with the stiffness matrix would lose.
fn end_forces(member: &Member, moved: &[Dd]) -> [Dd; 6] {
    let [u1, v1, t1, u2, v2, t2] = member.dofs().map(|dof| moved[dof]);
    let (du, dv) = (u2 - u1, v2 - v1);
    let stretch = member.cos * du + member.sin * dv;
    let chord = (member.cos * dv - member.sin * du) / member.length;
    let (a, b) = (t1 - chord, t2 - chord);
    let k = |factor: f64| member.bending * Dd::from(factor);
    let zero = Dd::default();
    let (m1, m2) = match (member.release_start, member.release_end) {
        (false, false) => (k(4.0) * a + k(2.0) * b, k(2.0) * a + k(4.0) * b),
        (true, false) => (zero, k(3.0) * b),
        (false, true) => (k(3.0) * a, zero),
        (true, true) => (zero, zero),
    };
    let n = member.axial * stretch;
    let v = (m1 + m2) / member.length;
    let elastic = [-n, v, m1, n, -v, m2];
    std::array::from_fn(|r| elastic[r] + Dd::from(member.fixed[r]))
}

/// Forces in the member's own axes, turned to [right, up, turn] at each end.
fn to_global(member: &Member, [n1, v1, m1, n2, v2, m2]: [Dd; 6]) -> [Dd; 6] {
    let (c, s) = (member.cos, member.sin);
    [
        c * n1 - s * v1,
        s * n1 + c * v1,
        m1,
        c * n2 - s * v2,
        s * n2 + c * v2,
        m2,
    ]
}

pub struct State {
    /// What each degree of freedom gives to the members at it.
    pub pull: Vec<Dd>,
    /// Forces on each member at its ends.
    pub ends: Vec<[f64; 6]>,
}

pub fn balance(model: &Model, moved: &[Dd]) -> State {
    let mut pull = vec![Dd::default(); 3 * model.nodes.len()];
    let ends = model
        .members
        .iter()
        .map(|member| {
            let forces = end_forces(member, moved);
            for (dof, force) in member.dofs().into_iter().zip(to_global(member, forces)) {
                pull[dof] = pull[dof] + force;
            }
            forces.map(|f| f.hi)
        })
        .collect();
    State { pull, ends }
}

/// The applied load less the fixed-end forces, on every degree of freedom.
pub fn loads(model: &Model) -> Vec<f64> {
    let mut total: Vec<Dd> = (0..3 * model.nodes.len())
        .map(|dof| model.applied(dof))
        .collect();
    for member in &model.members {
        let held = to_global(member, member.fixed.map(Dd::from));
        for (dof, force) in member.dofs().into_iter().zip(held) {
            total[dof] = total[dof] - force;
        }
    }
    total.iter().map(|f| f.hi).collect()
}

/// The movement of every degree of freedom.
pub fn solve(model: &Model, free: &[usize], matrix: &Matrix, factor: &Factor) -> Vec<Dd> {
    let mut moved = vec![Dd::default(); 3 * model.nodes.len()];
    if free.is_empty() {
        return moved;
    }
    // A shifted factor closes in slowly, so it is given longer.
    let rounds = if factor.shifted { 100 } else { 6 };
    for _ in 0..=rounds {
        let pull = balance(model, &moved).pull;
        let mut step: Vec<f64> = free
            .iter()
            .zip(&matrix.scale)
            .map(|(&dof, d)| (model.applied(dof) - pull[dof]).hi * d)
            .collect();
        factor.solve(&mut step);
        let (mut change, mut size) = (0.0_f64, 0.0_f64);
        for ((&dof, d), y) in free.iter().zip(&matrix.scale).zip(&step) {
            let delta = y * d;
            moved[dof] = moved[dof] + Dd::from(delta);
            change = change.max(delta.abs());
            size = size.max(moved[dof].hi.abs());
        }
        if change <= 1e-16 * size {
            break;
        }
    }
    moved
}
