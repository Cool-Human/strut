//! The stiffness matrix of the free degrees of freedom, scaled to a unit
//! diagonal, its sparse Cholesky factor, and whether anything can move freely.

use faer::dyn_stack::{MemBuffer, MemStack};
use faer::linalg::cholesky::llt::factor::LltRegularization;
use faer::sparse::linalg::cholesky::{
    factorize_symbolic_cholesky, supernodal::SupernodalLltRef, LltRef, SymbolicCholesky,
    SymbolicCholeskyRaw, SymmetricOrdering,
};
use faer::sparse::{SparseColMatRef, SymbolicSparseColMatRef};
use faer::{Conj, MatMut, Par, Side};

use crate::model::{Member, Model};

/// Every pivot at least this large means stable without further question.
const SOUND_PIVOT: f64 = 1e-6;
/// A motion met by less resistance than this is free.
const FREE_RESISTANCE: f64 = 1e-13;
const SHIFTS: [f64; 5] = [1e-15, 1e-14, 1e-12, 1e-10, 1e-8];

/// The lower triangle of D·K·D by columns.
pub struct Matrix {
    n: usize,
    starts: Vec<usize>,
    rows: Vec<usize>,
    values: Vec<f64>,
    /// D
    pub scale: Vec<f64>,
}

/// Stiffness in [along, across, turn] at both ends. Closed forms keep released
/// terms exactly zero.
fn local(member: &Member) -> [[f64; 6]; 6] {
    let mut k = [[0.0; 6]; 6];
    let l = member.length.hi;
    let ei = member.ei;
    let axial = member.ea / l;
    k[0][0] = axial;
    k[3][3] = axial;
    k[0][3] = -axial;
    k[3][0] = -axial;

    let bending = match (member.release_start, member.release_end) {
        (false, false) => {
            let (a, b) = (12.0 * ei / l.powi(3), 6.0 * ei / l.powi(2));
            let (c, d) = (4.0 * ei / l, 2.0 * ei / l);
            [[a, b, -a, b], [b, c, -b, d], [-a, -b, a, -b], [b, d, -b, c]]
        }
        (true, true) => return k,
        (release_start, _) => {
            let (a, b) = (3.0 * ei / l.powi(3), 3.0 * ei / l.powi(2));
            let c = 3.0 * ei / l;
            if release_start {
                [[a, 0.0, -a, b], [0.0; 4], [-a, 0.0, a, -b], [b, 0.0, -b, c]]
            } else {
                [[a, b, -a, 0.0], [b, c, -b, 0.0], [-a, -b, a, 0.0], [0.0; 4]]
            }
        }
    };
    let places = [1, 2, 4, 5];
    for (r, &row) in places.iter().enumerate() {
        for (c, &col) in places.iter().enumerate() {
            k[row][col] = bending[r][c];
        }
    }
    k
}

/// Tᵀ·k·T: the stiffness in [right, up, turn] at both ends.
fn global(member: &Member) -> [[f64; 6]; 6] {
    let (c, s) = (member.cos.hi, member.sin.hi);
    let k = local(member);
    let turned = |v: [f64; 6]| {
        [
            c * v[0] - s * v[1],
            s * v[0] + c * v[1],
            v[2],
            c * v[3] - s * v[4],
            s * v[3] + c * v[4],
            v[5],
        ]
    };
    // k·T row by row, then Tᵀ on each of its columns.
    let half = k.map(turned);
    let mut out = [[0.0; 6]; 6];
    for col in 0..6 {
        let column = turned(std::array::from_fn(|r| half[r][col]));
        for row in 0..6 {
            out[row][col] = column[row];
        }
    }
    out
}

/// None if a stiffness is too large to hold.
pub fn assemble(model: &Model, free: &[usize]) -> Option<Matrix> {
    let n = free.len();
    let mut place = vec![usize::MAX; 3 * model.nodes.len()];
    for (at, &dof) in free.iter().enumerate() {
        place[dof] = at;
    }

    let mut columns: Vec<Vec<(usize, f64)>> = vec![Vec::new(); n];
    // Every column has its diagonal, even if nothing gives it stiffness.
    for (j, column) in columns.iter_mut().enumerate() {
        column.push((j, 0.0));
    }
    for member in &model.members {
        let k = global(member);
        let at = member.dofs().map(|dof| place[dof]);
        for (r, &row) in at.iter().enumerate() {
            for (c, &col) in at.iter().enumerate() {
                if row != usize::MAX && col != usize::MAX && row >= col {
                    columns[col].push((row, k[r][c]));
                }
            }
        }
    }

    let mut starts = Vec::with_capacity(n + 1);
    let mut rows = Vec::new();
    let mut values: Vec<f64> = Vec::new();
    starts.push(0);
    for column in &mut columns {
        column.sort_by_key(|&(row, _)| row);
        let first = rows.len();
        for &(row, value) in column.iter() {
            if rows.len() > first && rows[rows.len() - 1] == row {
                *values.last_mut()? += value;
            } else {
                rows.push(row);
                values.push(value);
            }
        }
        starts.push(rows.len());
    }
    if !values.iter().all(|v| v.is_finite()) {
        return None;
    }

    let scale: Vec<f64> = (0..n)
        .map(|j| {
            let diagonal = values[starts[j]];
            if diagonal > 0.0 {
                1.0 / diagonal.sqrt()
            } else {
                1.0
            }
        })
        .collect();
    for j in 0..n {
        for at in starts[j]..starts[j + 1] {
            values[at] *= scale[rows[at]] * scale[j];
        }
    }
    Some(Matrix {
        n,
        starts,
        rows,
        values,
        scale,
    })
}

impl Matrix {
    /// K itself, row by row.
    pub fn dense(&self) -> Vec<f64> {
        let n = self.n;
        let mut out = vec![0.0; n * n];
        for j in 0..n {
            for at in self.starts[j]..self.starts[j + 1] {
                let i = self.rows[at];
                let value = self.values[at] / (self.scale[i] * self.scale[j]);
                out[i * n + j] = value;
                out[j * n + i] = value;
            }
        }
        out
    }

    /// xᵀ·S·x
    fn energy(&self, x: &[f64]) -> f64 {
        let mut total = 0.0;
        for j in 0..self.n {
            for at in self.starts[j]..self.starts[j + 1] {
                let i = self.rows[at];
                let term = self.values[at] * x[i] * x[j];
                total += if i == j { term } else { 2.0 * term };
            }
        }
        total
    }
}

pub struct Factor {
    symbolic: SymbolicCholesky<usize>,
    values: Vec<f64>,
    pub shifted: bool,
}

impl Factor {
    /// Replaces b with the solution of (L·Lᵀ)·x = b.
    pub fn solve(&self, b: &mut [f64]) {
        let n = b.len();
        if n == 0 {
            return;
        }
        let mut memory = MemBuffer::new(self.symbolic.solve_in_place_scratch::<f64>(1, Par::Seq));
        LltRef::new(&self.symbolic, &self.values).solve_in_place_with_conj(
            Conj::No,
            MatMut::from_column_major_slice_mut(b, n, 1),
            Par::Seq,
            MemStack::new(&mut memory),
        );
    }

    fn smallest_pivot(&self) -> f64 {
        let square = |v: f64| v * v;
        match self.symbolic.raw() {
            SymbolicCholeskyRaw::Simplicial(s) => (0..s.nrows())
                .map(|j| square(self.values[s.col_ptr()[j]]))
                .fold(f64::INFINITY, f64::min),
            SymbolicCholeskyRaw::Supernodal(s) => {
                let l = SupernodalLltRef::<usize, f64>::new(s, &self.values);
                let mut smallest = f64::INFINITY;
                for k in 0..s.n_supernodes() {
                    let block = l.supernode(k).val();
                    for i in 0..block.ncols() {
                        smallest = smallest.min(square(block[(i, i)]));
                    }
                }
                smallest
            }
        }
    }
}

/// The factor of S + shift·I, or None if that is not positive definite.
fn cholesky(matrix: &Matrix, shift: f64) -> Option<Factor> {
    let n = matrix.n;
    let mut shifted = matrix.values.clone();
    for &first in &matrix.starts[..n] {
        shifted[first] += shift;
    }
    let pattern = SymbolicSparseColMatRef::new_checked(n, n, &matrix.starts, None, &matrix.rows);
    let symbolic = factorize_symbolic_cholesky(
        pattern,
        Side::Lower,
        SymmetricOrdering::Amd,
        Default::default(),
    )
    .ok()?;
    let mut values = vec![0.0; symbolic.len_val()];
    let mut memory =
        MemBuffer::new(symbolic.factorize_numeric_llt_scratch::<f64>(Par::Seq, Default::default()));
    symbolic
        .factorize_numeric_llt(
            &mut values,
            SparseColMatRef::new(pattern, &shifted),
            Side::Lower,
            LltRegularization::default(),
            Par::Seq,
            MemStack::new(&mut memory),
            Default::default(),
        )
        .ok()?;
    Some(Factor {
        symbolic,
        values,
        shifted: shift != 0.0,
    })
}

pub enum Factored {
    Stable(Box<Factor>),
    /// A way the free degrees of freedom can move, its largest entry 1.
    Mechanism(Vec<f64>),
}

/// None only if the matrix cannot be factorised even when shifted.
pub fn factorise(matrix: &Matrix) -> Option<Factored> {
    if matrix.n == 0 {
        let symbolic = factorize_symbolic_cholesky(
            SymbolicSparseColMatRef::new_checked(0, 0, &matrix.starts, None, &matrix.rows),
            Side::Lower,
            SymmetricOrdering::Identity,
            Default::default(),
        )
        .ok()?;
        let empty = Factor {
            symbolic,
            values: Vec::new(),
            shifted: false,
        };
        return Some(Factored::Stable(Box::new(empty)));
    }
    let exact = cholesky(matrix, 0.0);
    if let Some(factor) = &exact {
        if factor.smallest_pivot() >= SOUND_PIVOT {
            return exact.map(Box::new).map(Factored::Stable);
        }
    }

    // Iterate with S itself if it factorised, else with the smallest shift
    // that lets it: a long structure has soft motions close to a free one,
    // which a larger shift cannot tell apart.
    let shifted = match exact {
        Some(_) => None,
        None => Some(
            SHIFTS
                .into_iter()
                .find_map(|shift| cholesky(matrix, shift))?,
        ),
    };
    let near = exact.as_ref().or(shifted.as_ref())?;
    let (motion, resistance) = softest(matrix, near);
    if resistance < FREE_RESISTANCE {
        let mut motion: Vec<f64> = motion
            .iter()
            .zip(&matrix.scale)
            .map(|(y, d)| y * d)
            .collect();
        let largest = motion
            .iter()
            .fold(0.0, |a: f64, &b| if b.abs() > a.abs() { b } else { a });
        motion.iter_mut().for_each(|v| *v /= largest);
        return Some(Factored::Mechanism(motion));
    }
    exact.or(shifted).map(Box::new).map(Factored::Stable)
}

/// The motion S resists least, by inverse iteration, and its Rayleigh quotient.
/// A long structure has other soft motions close to a free one, so this goes on
/// until the answer stops changing instead of a set number of times.
fn softest(matrix: &Matrix, near: &Factor) -> (Vec<f64>, f64) {
    let mut seed: u64 = 1;
    let mut x: Vec<f64> = (0..matrix.n)
        .map(|_| {
            seed = seed * 16807 % 2_147_483_647;
            seed as f64 / 2_147_483_647.0 - 0.5
        })
        .collect();
    let mut resistance = f64::INFINITY;
    for round in 0..200 {
        let mut y = x.clone();
        near.solve(&mut y);
        let largest = y.iter().fold(0.0, |a: f64, b| a.max(b.abs()));
        y.iter_mut().for_each(|v| *v /= largest);
        let change = x
            .iter()
            .zip(&y)
            .fold(0.0, |a: f64, (p, q)| a.max((p - q).abs()));
        x = y;
        let next = matrix.energy(&x) / x.iter().map(|v| v * v).sum::<f64>();
        let settled = if next < FREE_RESISTANCE {
            change < 1e-10
        } else {
            next > 0.999 * resistance
        };
        resistance = next;
        if round >= 2 && settled {
            break;
        }
    }
    (x, resistance)
}
