# laravel-rust-wasm (crate)

The Rust side of [laravel-rust-wasm](https://laravel-rust-wasm.mateffy.org), which runs a [Laravel Rust](https://laravel.com/rust/docs) app in a browser tab. The npm package of the same name builds the app and runs it in the browser. This crate goes into the app.

```toml
# Cargo.toml
[dependencies]
laravel-rust-wasm = "0.1"
```

```rust
// src/app.rs
.with_providers(|providers| {
    providers.add(laravel_rust_wasm::WasmServiceProvider);
})
```

## What it does

| Part | What it does |
|---|---|
| `WasmServiceProvider` | In the browser, it trusts the forwarded headers of the service worker (`trust_proxies(["*"])`), so the app builds its URLs on the page's origin. It also removes the global `SecurityHeaders` middleware, whose `X-Frame-Options: SAMEORIGIN` would stop the page from showing the app in its iframe. On a server, it changes nothing, so register it unconditionally. |
| `in_browser()` | Whether the app runs in a browser tab. Use it to change what doesn't work there, such as sending mail or calling other services. `false` when the provider is not registered. |
| WASIX shims | On `target_os = "wasi"` only: `sqlite3_load_extension`, which sqlx links but SQLite for WebAssembly doesn't have, and the custom backend of `getrandom`, from WASIX's `getentropy`. |

The runtime of the npm package sets `LARAVEL_RUST_WASM=true` in the app's `.env`. The provider reads it as `WasmConfig::browser`.

When the app depends on this crate, `laravel-rust-wasm build` no longer adds the shims to `src/main.rs`.

## Example

```rust
use laravel_rust_wasm::in_browser;

pub async fn store(Valid(input): Valid<NewEntry>) -> laravel::Result<Redirect> {
    let entry = create!(Entry { ..input }).await?;

    // The tab can't reach a mail server.
    if !in_browser() {
        mail::to("team@example.com").send(NewEntryMail { entry }).await?;
    }

    Ok(redirect!(index))
}
```

## License

MIT
