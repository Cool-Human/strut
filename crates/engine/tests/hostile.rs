//! Buffers made of random bytes and random sizes, and well-formed ones full of
//! absurd values: `solve` must answer every one, soon, and never panic.

use std::time::{Duration, Instant};
use strut_engine::solve;

/// The same numbers every run.
struct Random(u64);

impl Random {
    fn next(&mut self) -> u64 {
        // xorshift64*
        self.0 ^= self.0 >> 12;
        self.0 ^= self.0 << 25;
        self.0 ^= self.0 >> 27;
        self.0.wrapping_mul(0x2545_f491_4f6c_dd1d)
    }
    fn below(&mut self, n: usize) -> usize {
        (self.next() % n as u64) as usize
    }
    fn of(&mut self, list: &[f64]) -> f64 {
        list[self.below(list.len())]
    }
}

/// The answer is whole: its length, a status, and nothing that is not a
/// number but a turn nothing fixes.
fn answered(input: &[f64]) -> f64 {
    let started = Instant::now();
    let out = solve(input);
    // Generous, for a debug build on a busy machine.
    assert!(started.elapsed() < Duration::from_secs(5), "too slow");
    assert_eq!(out[0] as usize, out.len());
    assert!([0.0, 1.0, 2.0].contains(&out[1]), "status {}", out[1]);
    out[1]
}

#[test]
fn random_bytes_of_random_sizes() {
    let mut r = Random(1);
    for _ in 0..3000 {
        let length = r.below(200);
        let mut input: Vec<f64> = (0..length).map(|_| f64::from_bits(r.next())).collect();
        answered(&input);
        // With counts that match the length, so the reading goes further.
        if length >= 3 {
            let loads = r.below((length - 3) / 7 + 1);
            let members = r.below((length - 3 - 7 * loads) / 6 + 1);
            let nodes = (length - 3 - 7 * loads - 6 * members) / 6;
            input.truncate(3 + 6 * (nodes + members) + 7 * loads);
            input[..3].copy_from_slice(&[nodes as f64, members as f64, loads as f64]);
            answered(&input);
        }
    }
}

#[test]
fn well_formed_structures_with_absurd_values() {
    const PLACES: [f64; 10] = [0.0, 1.0, 2.0, 4.0, 1e-9, 1e-200, 1e8, 1e150, 1e308, -1e308];
    const SIZES: [f64; 10] = [
        1.0, 200.0, 2e8, 5e-324, 1e-310, 1e-160, 1e12, 1e160, 1e308, 1e-30,
    ];
    const LOADS: [f64; 7] = [0.0, 10.0, -5.0, 5e-324, 1e150, 1e308, -1e308];
    let mut r = Random(2);
    let mut seen = [0; 3];
    for trial in 0..4000 {
        let nodes = 2 + r.below(20);
        let members = 1 + r.below(30);
        let loads = r.below(8);
        // Mostly sound, so that the solving itself is reached.
        let wild = if trial % 2 == 0 { 2 } else { 50 };
        let pick = |r: &mut Random, sane: f64, odd: &[f64]| {
            if r.below(wild) == 0 {
                r.of(odd)
            } else {
                sane
            }
        };
        let mut input = vec![nodes as f64, members as f64, loads as f64];
        for n in 0..nodes {
            let held = r.of(&[0.0, 0.0, 1.0, 2.0, 3.0, 7.0]);
            input.extend([
                pick(&mut r, (n % 5) as f64, &PLACES),
                pick(&mut r, (n / 5) as f64, &PLACES),
                held,
                pick(&mut r, 3.0, &LOADS),
                pick(&mut r, -4.0, &LOADS),
                pick(&mut r, 0.0, &LOADS),
            ]);
        }
        for _ in 0..members {
            let from = r.below(nodes);
            let to = (from + 1 + r.below(nodes - 1)) % nodes;
            input.extend([
                from as f64,
                to as f64,
                pick(&mut r, 1e6, &SIZES),
                pick(&mut r, 2e4, &SIZES),
                r.below(2) as f64,
                r.below(2) as f64,
            ]);
        }
        for _ in 0..loads {
            let kind = r.below(3);
            input.extend([
                r.below(members) as f64,
                kind as f64,
                pick(&mut r, 0.25, &PLACES),
                pick(&mut r, 0.75, &PLACES),
                pick(&mut r, 1.0, &LOADS),
                pick(&mut r, -2.0, &LOADS),
                pick(&mut r, 0.5, &LOADS),
            ]);
        }
        seen[answered(&input) as usize] += 1;
    }
    // Solved, mechanism and refused all turned up.
    assert!(seen.iter().all(|&n| n > 100), "{seen:?}");
}

/// Shapes that cost the most for their size.
#[test]
fn small_inputs_that_ask_a_lot() {
    // Every node joined to every other, and many loads on one member.
    for nodes in [20usize, 60] {
        let members = nodes * (nodes - 1) / 2;
        let mut input = vec![nodes as f64, members as f64, 2000.0];
        for n in 0..nodes {
            let held = if n == 0 { 7.0 } else { 0.0 };
            input.extend([(n % 8) as f64, (n / 8) as f64, held, 1.0, -1.0, 0.0]);
        }
        for i in 0..nodes {
            for j in i + 1..nodes {
                input.extend([i as f64, j as f64, 1e6, 2e4, 0.0, 0.0]);
            }
        }
        for n in 0..2000 {
            input.extend([0.0, 1.0, 0.0, f64::from(n) / 2000.0, 0.0, -1.0, 0.0]);
        }
        answered(&input);
    }
    // A long chain with nothing to hold it, and one held at one end only.
    for held in [0.0, 3.0, 7.0] {
        let nodes = 2000;
        let mut input = vec![nodes as f64, (nodes - 1) as f64, 0.0];
        for n in 0..nodes {
            let held = if n == 0 { held } else { 0.0 };
            input.extend([n as f64, 0.0, held, 0.0, -1.0, 0.0]);
        }
        for n in 0..nodes - 1 {
            input.extend([n as f64, (n + 1) as f64, 1e6, 2e4, 0.0, 0.0]);
        }
        answered(&input);
    }
}
