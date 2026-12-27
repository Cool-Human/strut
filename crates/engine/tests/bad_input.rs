//! Bad input gives status 2 and never a panic.

mod common;
use common::*;
use strut_engine::{solve, strut_alloc, strut_free, strut_solve};

fn good() -> Vec<f64> {
    let mut s = Build::default();
    s.node(0.0, 0.0, FIXED);
    s.node(4.0, 0.0, FREE);
    s.member(0, 1, 1e6, 2e4);
    s.point(0, 1.0, 0.0, -5.0);
    s.input()
}

#[track_caller]
fn refused(input: &[f64]) {
    assert_eq!(solve(input), [4.0, 2.0, 0.0, 0.0]);
}

#[test]
fn sizes_numbers_and_values() {
    // Places: header 0..3, nodes 3..15, member 15..21, load 21..28.
    assert_eq!(solve(&good())[1], 0.0);
    refused(&[]);
    refused(&[1.0]);
    refused(&good()[..27]);
    for (at, value) in [
        (0, 3.0),
        (0, -1.0),
        (0, 1.5),
        (1, 1e300),
        (2, 9e15),
        (3, f64::NAN),
        (6, f64::INFINITY),
        (5, 8.0),
        (15, 2.0),
        (16, -1.0),
        (16, 0.5),
        (16, 0.0),  // a member from a node to itself has no length
        (9, 0.0),   // two nodes in one place
        (17, 0.0),  // EA
        (18, -1.0), // EI
        (19, 2.0),
        (21, 1.0),
        (22, 3.0),
        (23, 4.1),
        (23, -0.1),
        (26, f64::NEG_INFINITY),
        (9, 1e-200), // so short that its stiffness cannot be held
        (17, 1e308),
    ] {
        let mut input = good();
        input[at] = value;
        assert_eq!(solve(&input)[1], 2.0, "value {value} at {at}");
    }
    let mut backwards = good();
    backwards[22..25].copy_from_slice(&[1.0, 3.0, 1.0]);
    refused(&backwards);
}

#[test]
fn any_value_anywhere_gives_an_answer() {
    let odd = [
        0.0,
        -0.0,
        1.0,
        2.0,
        3.0,
        7.0,
        -1.0,
        0.5,
        1e-320,
        1e-12,
        1e12,
        1e160,
        1e308,
        f64::NAN,
    ];
    for at in 0..good().len() {
        for value in odd {
            for other in [3, 9, 10, 17, 26] {
                let mut input = good();
                input[at] = value;
                input[other] = value;
                let out = solve(&input);
                assert_eq!(out[0] as usize, out.len());
            }
        }
    }
}

#[test]
fn nothing_at_all_solves() {
    assert_eq!(solve(&[0.0, 0.0, 0.0])[1], 0.0);
}

#[test]
fn the_c_interface_returns_the_same_answer() {
    let input = good();
    let expected = solve(&input);
    let ptr = strut_alloc(input.len());
    // SAFETY: the buffers come from the functions that the contract names.
    unsafe {
        std::ptr::copy_nonoverlapping(input.as_ptr(), ptr, input.len());
        let out = strut_solve(ptr, input.len());
        let length = *out as usize;
        assert_eq!(std::slice::from_raw_parts(out, length), expected);
        strut_free(out, length);
        strut_free(ptr, input.len());
    }
}
