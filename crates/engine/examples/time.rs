//! Times `solve` on rigid frames: cargo run --release --example time

#[path = "../tests/common/mod.rs"]
mod common;

use std::time::Instant;

fn main() {
    println!(
        "{:>7} {:>8} {:>9} {:>6} {:>9} {:>8} {:>9} {:>9}  (ms, median of 9)",
        "members", "unknowns", "total", "read", "assembly", "factor", "refine", "segments"
    );
    // Bays and storeys that come closest to 50, 500, 2000 and 10000 members.
    for (bays, storeys) in [(5, 5), (16, 15), (31, 32), (71, 70)] {
        let s = common::grid(bays, storeys);
        let input = s.input();
        let mut runs: Vec<Vec<f64>> = (0..9)
            .map(|_| {
                let began = Instant::now();
                let mut last = began;
                let mut laps = vec![0.0];
                let out = strut_engine::solve_with(&input, &mut |_| {
                    let now = Instant::now();
                    laps.push((now - last).as_secs_f64() * 1000.0);
                    last = now;
                });
                laps[0] = began.elapsed().as_secs_f64() * 1000.0;
                assert_eq!(out[1], 0.0);
                laps
            })
            .collect();
        let median: Vec<f64> = (0..6)
            .map(|part| {
                runs.sort_by(|a, b| a[part].total_cmp(&b[part]));
                runs[4][part]
            })
            .collect();
        println!(
            "{:>7} {:>8} {:>9.3} {:>6.3} {:>9.3} {:>8.3} {:>9.3} {:>9.3}",
            s.members.len(),
            (bays + 1) * storeys * 3,
            median[0],
            median[1],
            median[2],
            median[3],
            median[4],
            median[5],
        );
    }
}
