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

The app, its HTTP server, and its SQLite databases run in the tab, compiled to [WASIX](https://wasix.org). After the page loads, no server is involved. Each visitor gets an instance of their own.

```rust
// src/app.rs: the crate goes into the app
.with_providers(|providers| {
    providers.add(laravel_rust_wasm::WasmServiceProvider);
})
```

```js
// main.js: the npm package runs the app in the page
import { startApp } from 'laravel-rust-wasm';

const app = await startApp({ bundle: 'bundle/', persist: true });
document.body.append(app.iframe);   // the app, served from this tab
```

> Status: experimental. The [Wasmer SDK](https://www.npmjs.com/package/@wasmer/sdk) is in alpha, and the WASIX toolchain is behind the newest Rust. Try the [live demo](https://laravel-rust-wasm.mateffy.org/demo/) before you depend on it.

---

## Contents

1. [What it is](#what-it-is)
2. [Requirements](#requirements)
3. [Add the crate to your app](#add-the-crate-to-your-app)
4. [Build the bundle](#build-the-bundle)
5. [Run it in a page](#run-it-in-a-page)
6. [Keep data between visits](#keep-data-between-visits)
7. [Publish](#publish)
8. [How it works](#how-it-works)
9. [Limits](#limits)
10. [Disclaimer](#disclaimer)

---

## What it is

The project has two parts with the same name:

| Part | Where it goes | What it does |
|---|---|---|
| The npm package [`laravel-rust-wasm`](https://www.npmjs.com/package/laravel-rust-wasm) | your build and your page | **A build command** compiles your app to WASIX and writes a bundle: `app.wasm`, `files.json`, and `manifest.json`. **A browser runtime** runs the bundle with the Wasmer SDK, runs setup commands such as migrations, starts the HTTP server, and shows the app in an iframe. A service worker sends the iframe's requests to the server. An optional interface shows the start steps and a console. |
| The crate [`laravel-rust-wasm`](https://crates.io/crates/laravel-rust-wasm) | your app | Applies the settings that the app needs in the browser, and tells app code whether it runs in a tab. On a server, it changes nothing. |

---

## Requirements

- An app that can use SQLite. The drivers for MySQL, PostgreSQL, Redis, and SQS do not build for WASIX.
- [cargo-wasix](https://wasix.org) and wasixcc, to build:

  ```bash
  cargo install cargo-wasix wasixcc
  wasixccenv download-all
  wasixccenv install-executables ~/.cargo/bin
  ```

- A current Chrome, Edge, or Firefox, to run.

---

## Add the crate to your app

The crate `laravel-rust-wasm` goes into the app. Its provider applies the settings that the app needs in the browser, and changes nothing on a server:

```bash
cargo add laravel-rust-wasm
```

```rust
// src/app.rs
.with_providers(|providers| {
    providers.add(laravel_rust_wasm::WasmServiceProvider);
})
```

- In the browser, the provider trusts the forwarded headers of the service worker, so URLs use the page's origin, and removes `X-Frame-Options`, so the page can show the app in an iframe.
- `laravel_rust_wasm::in_browser()` tells app code whether it runs in a tab, such as to skip sending mail.
- On WASIX, the crate provides the symbols that SQLite and `getrandom` need. Without the crate, the build adds them to a copy of `src/main.rs`.

The runtime sets `LARAVEL_RUST_WASM=true` in the app's `.env`, which the provider reads. The [crate's README](https://github.com/mateffy/laravel-rust-wasm/tree/main/crate) has the details.

---

## Build the bundle

1. Build your app's frontend, so that `public/build` exists:

   ```bash
   npm run build
   ```

2. From the root of your app, build the bundle:

   ```bash
   npx laravel-rust-wasm build --out web/public/bundle
   ```

The build works on a copy in `target/wasm/app`. It changes these things in the copy only:

- Laravel Rust keeps only the `database-sqlite` feature.
- Path dependencies outside the app, such as `path = "../my-crate"`, point at the same directory as before.
- `mimalloc` is left out for WASIX, and `src/main.rs` gets the few functions that WASIX needs.
- The crates that talk to the operating system, such as `tokio` and `libc`, come from the [WASIX registry](https://cargo-registry.wasix.org/).
- Three crates get small fixes from `patches/`: `cap-primitives` (file rights), `crossterm` (no terminal), and `symlink` (no symbolic links).

To change the defaults, add `laravel-rust-wasm.json` to your app:

```json
{
    "features": {
        "laravel-rust": ["database-sqlite"],
        "my-crate": ["sqlite"]
    },
    "files": ["public", "resources/views"],
    "directories": ["storage/app", "storage/uploads"]
}
```

| Key | Default | What it is |
|---|---|---|
| `features` | `{ "laravel-rust": ["database-sqlite"] }` | The Cargo features that each crate keeps. |
| `files` | `["public", "resources/views"]` | The directories that the app reads at runtime. They go into the bundle. |
| `directories` | `["storage/app", "storage/framework"]` | Empty directories that the app writes to. |

---

## Run it in a page

1. Install the package in the project of your page, next to Vite:

   ```bash
   npm install laravel-rust-wasm
   ```

2. Add the Vite plugin:

   ```js
   // vite.config.js
   import { defineConfig } from 'vite';
   import laravelRustWasm from 'laravel-rust-wasm/vite';

   export default defineConfig({
       base: '/demo/',
       plugins: [laravelRustWasm()],
   });
   ```

3. Mount the app:

   ```js
   // main.js
   import 'laravel-rust-wasm/ui.css';
   import { mountApp } from 'laravel-rust-wasm/ui';

   mountApp(document.getElementById('app'), {
       bundle: 'bundle/',
       env: { APP_NAME: 'My app', DATABASE_URL: 'sqlite://storage/app/database.sqlite?mode=rwc' },
       setup: [{ args: ['migrate', '--force'], label: 'Create the database' }],
   });
   ```

   Give the container the space of the app, such as `flex: 1; min-height: 0` in a full-height column.

To build your own interface, use `startApp` from `laravel-rust-wasm` instead. It takes the same options and returns `{ iframe, url, sandbox }`, plus `save()` and `forget()` with `persist`.

### Options

| Option | Default | What it is |
|---|---|---|
| `bundle` | | The URL of the bundle directory. |
| `env` | | Values for the app's `.env`. The runtime sets `APP_KEY` (new for each visit), `APP_URL` (the page's origin), `APP_ENV=local`, `SERVER_HOST`, `SERVER_PORT`, and `LOG_LEVEL` (`?log=debug` in the page URL). |
| `setup` | `[['migrate', '--force']]` | Commands that run before the server. Each is a list of arguments, or `{ args, label, once }`. A command with `once` runs only when no saved data was restored, such as `db:seed`. |
| `port` | `8000` | The port of the server in the sandbox. |
| `onStep(name, state, detail)` | | The steps are `download`, `runtime`, `setup:<n>`, and `serve`. |
| `onLog(line)` | | Each line of output. |
| `title`, `intro`, `footnote` | | The text of the start card (`mountApp` only). |
| `persist` | `false` | Keep the app's files in this browser between visits. `true`, or `{ key, paths }`. See [Keep data between visits](#keep-data-between-visits). |
| `onStatus(state, text)` | | `busy`, `ready`, or `error` (`mountApp` only). |

`mountApp` returns `{ toggleConsole(open?) }`.

### Vite plugin options

| Option | Default | What it is |
|---|---|---|
| `rootOutDir` | `<outDir>-root` | Where `vite build` writes the files for the root of the site. |
| `appPaths` | `[]` | Path prefixes of the app that may open in a tab of their own, such as `['/@']` for links to the app. While a page runs the app, the service worker sends them to it. |

---

## Keep data between visits

With `persist`, the data of the app stays in the browser: come back later, and it is still there.

```js
startApp({
    bundle: 'bundle/',
    persist: true,
    setup: [['migrate', '--force'], { args: ['db:seed', '--force'], once: true }],
});
```

- **What is kept.** The files under `paths` (default: `['storage']`), such as the SQLite database, and `APP_KEY`, so sessions and encrypted values stay valid. The service worker keeps the cookies already.
- **When.** After the app has been quiet for a moment after a request, when the tab is hidden, and once after the setup. A save never catches a request half done, and each save replaces the last one in one IndexedDB transaction.
- **Where.** IndexedDB, under `key` (default: the bundle URL). The runtime asks the browser to keep the storage (`navigator.storage.persist()`), but a browser may still clear it.
- **Starting again.** `clearPersisted(key)` from `laravel-rust-wasm` deletes the saved data. While the app runs, call `forget()` of the result of `startApp` instead: it also stops the saving, which would otherwise save the data again when the page reloads.
- **New versions.** A new bundle starts with the saved files. Run `migrate --force` in the setup to bring the database up to date.

---

## Publish

`vite build` writes the page to `dist/` and three files for the root of the site to `dist-root/`:

```
/wasmer-service-worker.js   the service worker
/wasmer-host/host.html      the Wasmer SDK's host document
/wasmer-host/host.js
```

Copy `dist/` to the page's path, such as `/demo/`, and `dist-root/` to the root of the site. Also copy the bundle, if it is not in `public/`.

Static hosts such as GitHub Pages work. You do not need special headers: on the first visit, the page installs the service worker, which adds the cross-origin isolation headers, and loads once more.

---

## How it works

The service worker shares the origin of your site:

- It adds `Cross-Origin-Opener-Policy` and `Cross-Origin-Embedder-Policy` to the page and its Web Workers. The Wasmer runtime needs them for `SharedArrayBuffer`.
- It sends the requests of the app's iframe, and of the paths in `appPaths`, to the server in the sandbox. Every other page of the site goes to the network unchanged.
- It keeps the app's cookies. A service worker does not see the browser's cookies, and the browser ignores `Set-Cookie` on responses that a service worker makes. So sessions, logins, and CSRF protection work.
- It sends `X-Forwarded-Host` and `X-Forwarded-Proto`, so the app builds its URLs on the page's origin. The crate's `WasmServiceProvider` makes Laravel Rust trust them; without the crate, call `middleware.trust_proxies(["*"])`.
- It sends `Sec-Fetch-Site`, from the referrer. Laravel's CSRF check trusts same-origin requests by it.
- It removes `X-Frame-Options` from the app's responses, so the iframe can show the app.

---

## Limits

- **Data in the browser.** Without `persist`, a reload starts with new databases. With it, the data stays in this browser only, and the browser may clear it. Links to the app open only in the same browser, while the tab runs the app.
- **One app per origin.** The service worker serves one app. A second tab, or a reload, replaces the app of the first tab.
- **Download size.** The binary is about 20 MB, about 7 MB compressed. The browser caches it after the first visit.
- **Alpha software.** The Wasmer SDK is in alpha. The WASIX toolchain is behind the newest Rust, so the build skips the app's `rust-version` check.
- **Cookies only in the worker.** JavaScript in the app cannot read cookies with `document.cookie`.

---

## License

MIT

## Disclaimer

laravel-rust-wasm is an independent project. It is not an official Laravel product. It is not affiliated with or endorsed by Laravel or the Laravel team. "Laravel" is a trademark of Laravel Holdings Inc.
