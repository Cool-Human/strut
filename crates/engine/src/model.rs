//! Reading the input buffer, and the members as they are read: left to right,
//! or bottom to top if vertical.

use crate::refine::Dd;

pub struct Node {
    pub x: f64,
    pub y: f64,
    held: u8,
    /// [right, up, turn]
    pub load: [f64; 3],
}

impl Node {
    pub fn held(&self, part: usize) -> bool {
        self.held & (1 << part) != 0
    }
}

/// A load on a member, resolved along it and to its left.
#[derive(Clone, Copy)]
pub enum Load {
    Point {
        a: f64,
        along: f64,
        across: f64,
    },
    Uniform {
        a: f64,
        b: f64,
        along: f64,
        across: f64,
    },
    Moment {
        a: f64,
        moment: f64,
    },
}

pub struct Member {
    pub start: usize,
    pub end: usize,
    pub swapped: bool,
    pub length: Dd,
    pub cos: Dd,
    pub sin: Dd,
    pub ea: f64,
    pub ei: f64,
    /// EA/L and EI/L
    pub axial: Dd,
    pub bending: Dd,
    pub release_start: bool,
    pub release_end: bool,
    pub loads: Vec<Load>,
    /// Forces on the member that hold its ends still: [N1, V1, M1, N2, V2, M2].
    pub fixed: [f64; 6],
}

impl Member {
    pub fn dofs(&self) -> [usize; 6] {
        let (i, j) = (3 * self.start, 3 * self.end);
        [i, i + 1, i + 2, j, j + 1, j + 2]
    }
}

pub struct Model {
    pub nodes: Vec<Node>,
    pub members: Vec<Member>,
}

/// A whole number from 0 to below `limit`.
fn whole(value: f64, limit: usize) -> Option<usize> {
    (value >= 0.0 && value.fract() == 0.0 && value < limit as f64).then_some(value as usize)
}

impl Model {
    pub fn read(input: &[f64]) -> Option<Model> {
        if input.len() < 3 || !input.iter().all(|v| v.is_finite()) {
            return None;
        }
        let count = |n: usize| whole(input[n], input.len());
        let (nodes, members, loads) = (count(0)?, count(1)?, count(2)?);
        let size = nodes
            .checked_mul(6)?
            .checked_add(members.checked_mul(6)?)?
            .checked_add(loads.checked_mul(7)?)?
            .checked_add(3)?;
        if size != input.len() {
            return None;
        }
        let (node_data, rest) = input[3..].split_at(6 * nodes);
        let (member_data, load_data) = rest.split_at(6 * members);

        let nodes = node_data
            .chunks_exact(6)
            .map(|v| {
                Some(Node {
                    x: v[0],
                    y: v[1],
                    held: whole(v[2], 8)? as u8,
                    load: [v[3], v[4], v[5]],
                })
            })
            .collect::<Option<Vec<_>>>()?;
        let mut members = member_data
            .chunks_exact(6)
            .map(|v| read_member(v, &nodes))
            .collect::<Option<Vec<_>>>()?;
        for v in load_data.chunks_exact(7) {
            let at = whole(v[0], members.len())?;
            let member = &mut members[at];
            let load = read_load(v, member)?;
            member.loads.push(load);
        }
        for member in &mut members {
            member.fixed = fixed_forces(member);
        }
        Some(Model { nodes, members })
    }

    /// Whether any member end at each node passes moment to it.
    pub fn turning(&self) -> Vec<bool> {
        let mut turning = vec![false; self.nodes.len()];
        for member in &self.members {
            turning[member.start] |= !member.release_start;
            turning[member.end] |= !member.release_end;
        }
        turning
    }

    /// The degrees of freedom to solve for.
    pub fn free(&self) -> Vec<usize> {
        let turning = self.turning();
        (0..3 * self.nodes.len())
            .filter(|dof| {
                let (node, part) = (dof / 3, dof % 3);
                !self.nodes[node].held(part) && (part < 2 || turning[node])
            })
            .collect()
    }

    pub fn applied(&self, dof: usize) -> Dd {
        Dd::from(self.nodes[dof / 3].load[dof % 3])
    }
}

fn read_member(v: &[f64], nodes: &[Node]) -> Option<Member> {
    let from = whole(v[0], nodes.len())?;
    let to = whole(v[1], nodes.len())?;
    let (ea, ei) = (v[2], v[3]);
    let release = |n: usize| whole(v[n], 2).map(|r| r == 1);
    let (release_from, release_to) = (release(4)?, release(5)?);

    let (a, b) = (&nodes[from], &nodes[to]);
    let level = (b.x - a.x).abs() < 1e-9;
    let swapped = if level { b.y < a.y } else { b.x < a.x };
    let (start, end) = if swapped { (to, from) } else { (from, to) };
    let dx = Dd::difference(nodes[end].x, nodes[start].x);
    let dy = Dd::difference(nodes[end].y, nodes[start].y);
    let length = (dx * dx + dy * dy).sqrt();
    if !(length.hi > 0.0 && length.hi.is_finite() && ea > 0.0 && ei > 0.0) {
        return None;
    }
    Some(Member {
        start,
        end,
        swapped,
        length,
        cos: dx / length,
        sin: dy / length,
        ea,
        ei,
        axial: Dd::from(ea) / length,
        bending: Dd::from(ei) / length,
        release_start: if swapped { release_to } else { release_from },
        release_end: if swapped { release_from } else { release_to },
        loads: Vec::new(),
        fixed: [0.0; 6],
    })
}

fn read_load(v: &[f64], member: &Member) -> Option<Load> {
    let length = member.length.hi;
    let (cos, sin) = (member.cos.hi, member.sin.hi);
    let (right, up, moment) = (v[4], v[5], v[6]);
    let along = right * cos + up * sin;
    let across = -right * sin + up * cos;
    // A distance from `from`, as a distance from the start as read. Rounding
    // must not leave a sliver of member beside an end.
    let place = |d: f64| {
        if !(-1e-9..=length + 1e-9).contains(&d) {
            return None;
        }
        let d = if member.swapped { length - d } else { d };
        Some(if d < 1e-9 {
            0.0
        } else if d > length - 1e-9 {
            length
        } else {
            d
        })
    };
    match whole(v[1], 3)? {
        0 => Some(Load::Point {
            a: place(v[2])?,
            along,
            across,
        }),
        1 => {
            if v[3] < v[2] {
                return None;
            }
            let (p, q) = (place(v[2])?, place(v[3])?);
            Some(Load::Uniform {
                a: p.min(q),
                b: p.max(q),
                along,
                across,
            })
        }
        _ => Some(Load::Moment {
            a: place(v[2])?,
            moment,
        }),
    }
}

/// Fixed-end forces of all the loads on a member, with its hinges let go.
fn fixed_forces(member: &Member) -> [f64; 6] {
    let l = member.length.hi;
    let [mut n1, mut v1, mut m1, mut n2, mut v2, mut m2] = [0.0; 6];
    for &load in &member.loads {
        // [V1, M1, V2, M2], upward and anticlockwise positive.
        let ends = match load {
            Load::Point { a, along, across } => {
                n1 -= along * (l - a) / l;
                n2 -= along * a / l;
                let (p, b) = (-across, l - a);
                [
                    p * b * b * (l + 2.0 * a) / l.powi(3),
                    p * a * b * b / l.powi(2),
                    p * a * a * (l + 2.0 * b) / l.powi(3),
                    -p * a * a * b / l.powi(2),
                ]
            }
            Load::Uniform {
                a,
                b,
                along,
                across,
            } => {
                let total = along * (b - a);
                let middle = (a + b) / 2.0;
                n1 -= total * (l - middle) / l;
                n2 -= total * middle / l;
                // The point load results integrated from a to b.
                let w = -across;
                let between = |f: &dyn Fn(f64) -> f64| w * (f(b) - f(a));
                let v = between(&|x| x - x.powi(3) / l.powi(2) + x.powi(4) / (2.0 * l.powi(3)));
                [
                    v,
                    between(&|x| {
                        x.powi(2) / 2.0 - 2.0 * x.powi(3) / (3.0 * l) + x.powi(4) / (4.0 * l * l)
                    }),
                    w * (b - a) - v,
                    -between(&|x| x.powi(3) / (3.0 * l) - x.powi(4) / (4.0 * l * l)),
                ]
            }
            Load::Moment { a, moment } => {
                let b = l - a;
                let v = 6.0 * moment * a * b / l.powi(3);
                [
                    v,
                    moment * b * (2.0 * a - b) / l.powi(2),
                    -v,
                    moment * a * (2.0 * b - a) / l.powi(2),
                ]
            }
        };
        v1 += ends[0];
        m1 += ends[1];
        v2 += ends[2];
        m2 += ends[3];
    }

    // A released end lets go of its moment, which moves load between the ends.
    let (shift, m_start, m_end) = match (member.release_start, member.release_end) {
        (true, true) => ((m1 + m2) / l, 0.0, 0.0),
        (true, false) => (1.5 * m1 / l, 0.0, m2 - m1 / 2.0),
        (false, true) => (1.5 * m2 / l, m1 - m2 / 2.0, 0.0),
        (false, false) => (0.0, m1, m2),
    };
    [n1, v1 - shift, m_start, n2, v2 + shift, m_end]
}
