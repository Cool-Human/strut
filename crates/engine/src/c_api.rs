//! The C interface used from WebAssembly. Lengths count f64 values.

fn hand_over(values: Vec<f64>) -> *mut f64 {
    Box::into_raw(values.into_boxed_slice()).cast()
}

/// Room for `len` values, to be released with `strut_free`.
#[no_mangle]
pub extern "C" fn strut_alloc(len: usize) -> *mut f64 {
    hand_over(vec![0.0; len])
}

/// Solves the input at `ptr`. The result's first value is its length; release
/// it with `strut_free`.
///
/// # Safety
/// `ptr` must point to `len` initialised values.
#[no_mangle]
pub unsafe extern "C" fn strut_solve(ptr: *const f64, len: usize) -> *mut f64 {
    // SAFETY: the caller's promise above.
    let input = unsafe { std::slice::from_raw_parts(ptr, len) };
    hand_over(crate::solve(input))
}

/// # Safety
/// `ptr` and `len` must be a buffer from `strut_alloc` or `strut_solve`, not
/// yet freed.
#[no_mangle]
pub unsafe extern "C" fn strut_free(ptr: *mut f64, len: usize) {
    // SAFETY: the caller's promise above; both make a boxed slice of `len`.
    drop(unsafe { Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, len)) });
}
