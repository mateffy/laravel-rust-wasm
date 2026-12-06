//! The Rust side of [laravel-rust-wasm](https://laravel-rust-wasm.mateffy.org), which runs a
//! Laravel Rust app directly in the browser, using WebAssembly.
//!
//! - [`WasmServiceProvider`] applies the settings that an app needs in the browser, only when the
//!   app runs there. On a server it does nothing, so register it unconditionally.
//! - [`in_browser`] tells app code whether it runs in the browser, such as to turn off mail.
//! - On WASIX, the crate provides the symbols that the WASIX build of SQLite and `getrandom` need.
//!   The `laravel-rust-wasm build` command no longer adds them to `src/main.rs` when the app
//!   depends on this crate.
//!
//! ```ignore
//! .with_providers(|providers| {
//!     providers.add(laravel_rust_wasm::WasmServiceProvider);
//! })
//! ```

mod provider;
#[cfg(target_os = "wasi")]
mod shims;

pub use provider::{WasmConfig, WasmServiceProvider};

/// Whether the app runs in the browser, started by the laravel-rust-wasm runtime. `false` when
/// [`WasmServiceProvider`] is not registered. Call it inside the application, such as in a
/// handler, a job, or a provider's `boot`.
pub fn in_browser() -> bool {
    laravel::config()
        .get::<WasmConfig>()
        .is_some_and(|config| config.browser)
}
