//! The provider changes the app only in the browser.

use laravel::foundation::ApplicationBuilder;
use laravel::testing::prelude::*;
use laravel_rust_wasm::{WasmServiceProvider, in_browser};

fn configure() -> ApplicationBuilder {
    Application::configure()
        .for_testing(env!("CARGO_MANIFEST_DIR"))
        .with_providers(|providers| {
            providers.add(WasmServiceProvider);
        })
        .with_routing(|routing, _| {
            routing.web(|route| {
                route.get(
                    "/where",
                    async || if in_browser() { "browser" } else { "server" },
                );
                route.get("/url", async || laravel::url::to("/guestbook"));
            });
        })
}

fn on_a_server() -> Application {
    configure().create()
}

fn in_a_tab() -> Application {
    configure()
        .with_envs([("LARAVEL_RUST_WASM", "true")])
        .create()
}

#[laravel::test(app = on_a_server)]
async fn on_a_server_nothing_changes(app: Application) {
    let response = app
        .get("/where")
        .header("x-forwarded-host", "example.com")
        .await;

    response.assert_ok().assert_see("server");
    assert_eq!(response.header("x-frame-options"), Some("SAMEORIGIN"));
    app.get("/url")
        .header("x-forwarded-host", "example.com")
        .await
        .assert_dont_see("example.com");
}

#[laravel::test(app = in_a_tab)]
async fn in_a_tab_the_app_can_be_framed_and_uses_the_page_origin(app: Application) {
    let response = app.get("/where").await;

    response.assert_ok().assert_see("browser");
    assert_eq!(response.header("x-frame-options"), None);
    app.get("/url")
        .header("x-forwarded-host", "laravel-rust-wasm.mateffy.org")
        .header("x-forwarded-proto", "https")
        .await
        .assert_see("https://laravel-rust-wasm.mateffy.org/guestbook");
}

fn without_the_provider() -> Application {
    Application::configure()
        .for_testing(env!("CARGO_MANIFEST_DIR"))
        .with_envs([("LARAVEL_RUST_WASM", "true")])
        .create()
}

#[laravel::test(app = without_the_provider)]
#[allow(clippy::unused_async, reason = "the test macro takes async tests")]
async fn without_the_provider_the_app_is_not_in_a_browser(_app: Application) {
    assert!(!in_browser());
}
