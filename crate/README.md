<p align="center">
  <a href="https://laravel-rust-wasm.mateffy.org"><img src="https://raw.githubusercontent.com/mateffy/laravel-rust-wasm/main/docs/assets/banner.png" alt="laravel-rust-wasm: your Laravel Rust app, directly in the browser" width="100%"></a>
</p>

<h3 align="center">
  <a href="https://laravel-rust-wasm.mateffy.org">Website</a>
  &nbsp;·&nbsp;
  <a href="https://laravel-rust-wasm.mateffy.org/demo/">Live demo</a>
  &nbsp;·&nbsp;
  <a href="https://laravel-rust-wasm.mateffy.org/#start">Getting started</a>
  &nbsp;·&nbsp;
  <a href="https://laravel-rust-wasm.mateffy.org/#reference">Reference</a>
  &nbsp;·&nbsp;
  <a href="https://laravel-rust-wasm.mateffy.org/#how">How it works</a>
</h3>

<p align="center">
  <a href="https://www.npmjs.com/package/laravel-rust-wasm"><img src="https://img.shields.io/npm/v/laravel-rust-wasm?style=for-the-badge&labelColor=000000&color=b8a6ff&label=npm" alt="Version on npm"></a>
  <a href="https://crates.io/crates/laravel-rust-wasm"><img src="https://img.shields.io/crates/v/laravel-rust-wasm?style=for-the-badge&labelColor=000000&color=ff8fc8" alt="Version on crates.io"></a>
  <a href="https://github.com/laravel/rust-framework"><img src="https://img.shields.io/badge/laravel%20rust-0.2-ff2d20?style=for-the-badge&labelColor=000000&logo=laravel&logoColor=white" alt="For Laravel Rust 0.2"></a>
  <a href="https://github.com/mateffy/laravel-rust-wasm/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-8ff0a4?style=for-the-badge&labelColor=000000" alt="License: MIT"></a>
</p>

---

**Run a Laravel Rust app directly in the browser using WebAssembly.**

This is the crate. It goes into your Laravel Rust app, and makes the app work directly in the browser: behind the service worker that sends it the page's requests, and in the page's iframe. On a server, it changes nothing.

```bash
cargo add laravel-rust-wasm
```

```rust
// src/app.rs
.with_providers(|providers| {
    providers.add(laravel_rust_wasm::WasmServiceProvider);
})
```

> **This crate is one of two parts.** On its own, it does not build your app for the browser or run it. The npm package [`laravel-rust-wasm`](https://www.npmjs.com/package/laravel-rust-wasm) does that: it compiles the app to WASIX, and runs it in a page with a service worker. For the full setup, from your app to a published page, follow [Getting started](https://laravel-rust-wasm.mateffy.org/#start) on the website.

> Status: experimental. The [Wasmer SDK](https://www.npmjs.com/package/@wasmer/sdk) is in alpha, and the WASIX toolchain is behind the newest Rust. Try the [live demo](https://laravel-rust-wasm.mateffy.org/demo/) before you depend on it.

## What it does

| Part | What it does |
|---|---|
| `WasmServiceProvider` | In the browser, it trusts the forwarded headers of the service worker (`trust_proxies(["*"])`), so the app builds its URLs on the page's origin. It also removes the global `SecurityHeaders` middleware, whose `X-Frame-Options: SAMEORIGIN` would stop the page from showing the app in its iframe. On a server, it changes nothing, so register it unconditionally. |
| `in_browser()` | Whether the app runs in the browser. Use it to change what doesn't work there, such as sending mail or calling other services. `false` when the provider is not registered. |
| WASIX shims | On `target_os = "wasi"` only: `sqlite3_load_extension`, which sqlx links but SQLite for WebAssembly doesn't have, and the custom backend of `getrandom`, from WASIX's `getentropy`. |

## Configuration

| Variable | Default | What it is |
|---|---|---|
| `LARAVEL_RUST_WASM` | `false` | Whether the app runs in the browser. The runtime of the npm package sets it to `true` in the app's `.env`. The provider reads it as `WasmConfig::browser`. |

To test how your app behaves in the browser, set `LARAVEL_RUST_WASM=true` in the test's environment.

When the app depends on this crate, `laravel-rust-wasm build` of the npm package no longer adds the shims to `src/main.rs`.

## Example

```rust
use laravel_rust_wasm::in_browser;

pub async fn store(Valid(input): Valid<NewEntry>) -> laravel::Result<Redirect> {
    let entry = create!(Entry { ..input }).await?;

    // The browser can't reach a mail server.
    if !in_browser() {
        mail::to("team@example.com").send(NewEntryMail { entry }).await?;
    }

    Ok(redirect!(index))
}
```

## License

MIT

## Disclaimer

laravel-rust-wasm is an independent project. It is not an official Laravel product. It is not affiliated with or endorsed by Laravel or the Laravel team. "Laravel" is a trademark of Laravel Holdings Inc.
