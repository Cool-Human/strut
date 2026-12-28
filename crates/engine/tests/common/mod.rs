//! Builds input buffers and reads output buffers, as laid out in the crate docs.
#![allow(dead_code)]

use strut_engine::solve;

pub const FREE: u8 = 0;
/// Holds right only: a free point on a level beam.
pub const LEVEL: u8 = 1;
pub const ROLLER: u8 = 2;
pub const PIN: u8 = 3;
pub const FIXED: u8 = 7;

/// E = 200 GPa in kN/m².
pub const E: f64 = 200e6;

#[derive(Clone, Default)]
pub struct Build {
    pub nodes: Vec<[f64; 6]>,
    pub members: Vec<[f64; 6]>,
    pub loads: Vec<[f64; 7]>,
}

impl Build {
    pub fn node(&mut self, x: f64, y: f64, held: u8) -> usize {
        self.nodes.push([x, y, f64::from(held), 0.0, 0.0, 0.0]);
        self.nodes.len() - 1
    }

    pub fn force(&mut self, node: usize, right: f64, up: f64, moment: f64) {
        for (at, value) in [right, up, moment].into_iter().enumerate() {
            self.nodes[node][3 + at] += value;
        }
    }

    pub fn member(&mut self, from: usize, to: usize, ea: f64, ei: f64) -> usize {
        self.hinged(from, to, ea, ei, false, false)
    }

    pub fn hinged(
        &mut self,
        from: usize,
        to: usize,
        ea: f64,
        ei: f64,
        at_from: bool,
        at_to: bool,
    ) -> usize {
        let flag = |r: bool| f64::from(u8::from(r));
        self.members
            .push([from as f64, to as f64, ea, ei, flag(at_from), flag(at_to)]);
        self.members.len() - 1
    }

    pub fn point(&mut self, member: usize, a: f64, right: f64, up: f64) {
        self.loads
            .push([member as f64, 0.0, a, 0.0, right, up, 0.0]);
    }

    pub fn uniform(&mut self, member: usize, a: f64, b: f64, right: f64, up: f64) {
        self.loads.push([member as f64, 1.0, a, b, right, up, 0.0]);
    }

    pub fn moment(&mut self, member: usize, a: f64, moment: f64) {
        self.loads
            .push([member as f64, 2.0, a, 0.0, 0.0, 0.0, moment]);
    }

    pub fn input(&self) -> Vec<f64> {
        let mut out = vec![
            self.nodes.len() as f64,
            self.members.len() as f64,
            self.loads.len() as f64,
        ];
        out.extend(self.nodes.iter().flatten());
        out.extend(self.members.iter().flatten());
        out.extend(self.loads.iter().flatten());
        out
    }

    pub fn solve(&self) -> Out {
        Out {
            data: solve(&self.input()),
            nodes: self.nodes.len(),
            members: self.members.len(),
        }
    }

    pub fn solved(&self) -> Out {
        let out = self.solve();
        assert_eq!(out.status(), 0, "did not solve");
        out
    }
}

pub struct Out {
    pub data: Vec<f64>,
    nodes: usize,
    members: usize,
}

/// Internal values at a section: axial, shear, moment, across movement.
#[derive(Debug)]
pub struct Values {
    pub n: f64,
    pub v: f64,
    pub m: f64,
    pub y: f64,
}

impl Out {
    pub fn status(&self) -> usize {
        assert_eq!(self.data[0] as usize, self.data.len());
        self.data[1] as usize
    }
    pub fn free(&self) -> usize {
        self.data[2] as usize
    }
    /// [right, up, turn]
    pub fn movement(&self, node: usize) -> &[f64] {
        &self.data[4 + 3 * node..][..3]
    }
    pub fn motion(&self) -> &[f64] {
        assert_eq!(self.status(), 1);
        &self.data[4..]
    }
    pub fn reaction(&self, node: usize) -> &[f64] {
        &self.data[4 + 3 * self.nodes + 3 * node..][..3]
    }
    pub fn load(&self, node: usize) -> &[f64] {
        &self.data[4 + 6 * self.nodes + 3 * node..][..3]
    }
    /// The twelve values of a member.
    pub fn member(&self, m: usize) -> &[f64] {
        &self.data[4 + 9 * self.nodes + 12 * m..][..12]
    }
    /// [N1, V1, M1, N2, V2, M2]
    pub fn ends(&self, m: usize) -> &[f64] {
        &self.member(m)[6..]
    }
    pub fn segments(&self, m: usize) -> impl Iterator<Item = &[f64]> {
        let start = 4 + 9 * self.nodes + 12 * self.members;
        let (first, count) = (self.member(m)[4] as usize, self.member(m)[5] as usize);
        self.data[start + 10 * first..][..10 * count].chunks_exact(10)
    }
    /// The free degrees of freedom and K over them, if few enough.
    pub fn stiffness(&self) -> (&[f64], &[f64]) {
        let start = 4 + 9 * self.nodes + 12 * self.members + 10 * self.data[3] as usize;
        let rest = &self.data[start..];
        if rest.is_empty() {
            return (rest, rest);
        }
        rest.split_at(self.free())
    }

    fn read(&self, m: usize, s: &[f64], x: f64, ei: f64) -> Values {
        let _ = m;
        let [x0, _, v0, m0, slope0, y0, w, n0, p, _] = s.try_into().unwrap();
        let d = x - x0;
        Values {
            n: n0 - p * d,
            v: v0 - w * d,
            m: m0 + v0 * d - w * d * d / 2.0,
            y: y0
                + slope0 * d
                + (m0 * d * d / 2.0 + v0 * d.powi(3) / 6.0 - w * d.powi(4) / 24.0) / ei,
        }
    }

    /// Just right of x, or just left of the far end.
    pub fn at(&self, m: usize, x: f64, ei: f64) -> Values {
        let s = self
            .segments(m)
            .find(|s| x >= s[0] && x < s[1])
            .unwrap_or_else(|| self.segments(m).last().unwrap());
        self.read(m, s, x, ei)
    }

    /// Just left of x.
    pub fn before(&self, m: usize, x: f64, ei: f64) -> Values {
        let s = self.segments(m).find(|s| x > s[0] && x <= s[1]).unwrap();
        self.read(m, s, x, ei)
    }
}

#[track_caller]
pub fn near(actual: f64, expected: f64) {
    assert!(
        (actual - expected).abs() <= 1e-9 * expected.abs().max(1.0),
        "{actual} should be {expected}"
    );
}

/// Within 0.1%, the tolerance in SPEC-FRAMES.md.
#[track_caller]
pub fn within(actual: f64, expected: f64) {
    assert!(
        (actual - expected).abs() <= (expected.abs() * 1e-3).max(1e-6),
        "{actual} should be {expected}"
    );
}

/// A rigid frame of bays and storeys, fixed at the ground, loaded on its beams.
pub fn grid(bays: usize, storeys: usize) -> Build {
    let mut s = Build::default();
    for level in 0..=storeys {
        for i in 0..=bays {
            let held = if level == 0 { FIXED } else { FREE };
            s.node(i as f64 * 6.0, level as f64 * 3.5, held);
        }
    }
    let at = |i: usize, level: usize| level * (bays + 1) + i;
    for level in 1..=storeys {
        for i in 0..=bays {
            s.member(at(i, level - 1), at(i, level), E * 0.012, E * 2e-4);
        }
        for i in 0..bays {
            let beam = s.member(at(i, level), at(i + 1, level), E * 0.008, E * 1.5e-4);
            s.uniform(beam, 0.0, 6.0, 0.0, -(10.0 + ((i + level) % 5) as f64));
        }
        s.force(at(0, level), 12.0, 0.0, 0.0);
    }
    s
}

/// A row of square panels, released at every end, pinned at one end and on a
/// roller at the other. `missing` leaves out one diagonal.
pub fn row(panels: usize, missing: Option<usize>) -> Build {
    let mut s = Build::default();
    for i in 0..=panels {
        let held = match i {
            0 => PIN,
            i if i == panels => ROLLER,
            _ => FREE,
        };
        s.node(i as f64, 0.0, held);
        s.node(i as f64, 1.0, FREE);
    }
    let link = |s: &mut Build, a: usize, b: usize| {
        s.hinged(a, b, 2e5, 2e4, true, true);
    };
    for i in 0..=panels {
        link(&mut s, 2 * i, 2 * i + 1);
        if i == panels {
            continue;
        }
        link(&mut s, 2 * i, 2 * i + 2);
        link(&mut s, 2 * i + 1, 2 * i + 3);
        if missing != Some(i) {
            link(&mut s, 2 * i, 2 * i + 3);
        }
        s.force(2 * i + 3, 0.0, -1.0, 0.0);
    }
    s
}
