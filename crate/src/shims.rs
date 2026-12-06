//! Symbols that the WASIX build needs and that WASIX doesn't provide.

/// SQLite for WebAssembly is built without extension loading, but sqlx links to it.
#[unsafe(no_mangle)]
pub extern "C" fn sqlite3_load_extension(
    _db: *mut core::ffi::c_void,
    _file: *const core::ffi::c_char,
    _entry: *const core::ffi::c_char,
    _error: *mut *mut core::ffi::c_char,
) -> core::ffi::c_int {
    1 // SQLITE_ERROR
}

/// Random bytes for `getrandom` (built with `getrandom_backend="custom"`), from WASIX's
/// `getentropy`.
///
/// # Safety
///
/// `getrandom` calls it with a valid buffer of `len` bytes.
#[unsafe(no_mangle)]
pub unsafe extern "Rust" fn __getrandom_v03_custom(
    dest: *mut u8,
    len: usize,
) -> Result<(), getrandom::Error> {
    let buffer = unsafe { std::slice::from_raw_parts_mut(dest, len) };
    for chunk in buffer.chunks_mut(256) {
        if unsafe { libc::getentropy(chunk.as_mut_ptr().cast(), chunk.len()) } != 0 {
            return Err(getrandom::Error::UNSUPPORTED);
        }
    }
    Ok(())
}
