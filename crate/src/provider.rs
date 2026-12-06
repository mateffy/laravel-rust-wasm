use laravel::config::{Config, Env, Section};
use laravel::container::Registrar;
use laravel::foundation::ServiceProvider;
use laravel::http::middleware::SecurityHeaders;

/// The settings of the crate. The laravel-rust-wasm runtime sets `LARAVEL_RUST_WASM=true` in the
/// app's `.env` in the browser.
#[derive(Debug, Clone, Section)]
pub struct WasmConfig {
    /// Whether the app runs in a browser tab.
    #[env("LARAVEL_RUST_WASM", default = false)]
    pub browser: bool,
}

/// Applies the settings that an app needs in a browser tab. On a server, it changes nothing.
///
/// In the browser, it:
///
/// - trusts the forwarded headers of the service worker (`trust_proxies(["*"])`), so the app
///   builds its URLs on the page's origin, not on `localhost`;
/// - removes the global `SecurityHeaders` middleware, whose `X-Frame-Options: SAMEORIGIN` would
///   stop the page from showing the app in its iframe.
#[derive(Debug, Default, Clone, Copy)]
pub struct WasmServiceProvider;

impl ServiceProvider for WasmServiceProvider {
    fn config(&self, config: &mut Config, env: &Env) {
        config.discover(env!("CARGO_CRATE_NAME"), env);
    }

    fn register(&self, app: &mut Registrar) {
        if !app.config().section::<WasmConfig>().browser {
            return;
        }
        app.middleware()
            .trust_proxies(["*"])
            .remove::<SecurityHeaders>();
    }
}
