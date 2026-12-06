// Runs a Laravel Rust app, built with `laravel-rust-wasm build`, directly in the browser. The Wasmer
// runtime executes the binary in a sandbox, and the service worker sends the requests of the app's
// iframe to the server in that sandbox.
import { Wasmer } from '@wasmer/sdk/browser';

import { clearPersisted, collectFiles, loadSnapshot, saveSnapshot, saver } from './persist.js';

export { clearPersisted };

// The terminal colours of the server's log.
const COLOURS = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');

/**
 * Makes sure the page is cross-origin isolated, which the WebAssembly threads need. Static hosts
 * such as GitHub Pages can't send the headers, so the service worker adds them: on the first visit,
 * this installs it and loads the page again. Resolves only when the page is isolated.
 */
export async function ensureIsolated({ serviceWorker = '/wasmer-service-worker.js' } = {}) {
    if (crossOriginIsolated) {
        sessionStorage.removeItem('laravel-rust-wasm:reload');
        return;
    }
    if (!('serviceWorker' in navigator) || sessionStorage.getItem('laravel-rust-wasm:reload')) {
        throw new Error('This browser does not allow the cross-origin isolation that the WebAssembly threads need.');
    }
    await navigator.serviceWorker.register(serviceWorker, { scope: '/', type: 'module', updateViaCache: 'none' });
    await navigator.serviceWorker.ready;
    sessionStorage.setItem('laravel-rust-wasm:reload', '1');
    location.reload();
    await new Promise(() => {});
}

/** A new key for each visit: nothing secret ships with the page. */
function appKey() {
    const key = crypto.getRandomValues(new Uint8Array(32));
    return `base64:${btoa(String.fromCharCode(...key))}`;
}

async function download(url, expected, onProgress) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    const reader = response.body.getReader();
    const chunks = [];
    let received = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        received += value.length;
        onProgress(received, expected);
    }
    const bytes = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.length;
    }
    return bytes;
}

const fromBase64 = (base64) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));

function lines(text) {
    return text
        .replace(COLOURS, '')
        .split('\n')
        .filter((line) => line.trim());
}

async function pipe(stream, onLog) {
    const decoder = new TextDecoder();
    for await (const chunk of stream) for (const line of lines(decoder.decode(chunk))) onLog(line);
}

/**
 * `setup` entries are argument lists or `{ args, label, once }`. With `once`, the command runs only
 * when no saved data was restored, such as `db:seed`.
 */
export function normalizeSetup(setup) {
    return setup.map((entry) => (Array.isArray(entry) ? { args: entry, label: `app ${entry.join(' ')}` } : entry));
}

/**
 * Starts the app and returns its iframe, not yet attached.
 *
 * - `bundle`: the URL of the bundle directory (app.wasm, files.json, manifest.json).
 * - `env`: values for the app's .env, added to the defaults below.
 * - `setup`: commands that run before the server, such as `['migrate', '--force']`.
 * - `onStep(name, state, detail)`: `name` is `download`, `runtime`, `setup:<n>`, or `serve`;
 *   `state` is `active`, `progress`, or `done`.
 * - `onLog(line)`: each line of output of the commands and the server.
 * - `persist`: keep the files under `paths` (default: `['storage']`), such as the SQLite database,
 *   in this browser between visits. `true`, or `{ key, paths }`; `key` (default: the bundle URL)
 *   names the saved data. APP_KEY is kept too, so sessions and encrypted values stay valid.
 */
export async function startApp({
    bundle,
    env = {},
    setup = [['migrate', '--force']],
    port = 8000,
    serviceWorker = '/wasmer-service-worker.js',
    onStep = () => {},
    onLog = () => {},
    persist = false,
}) {
    await ensureIsolated({ serviceWorker });
    const base = new URL(bundle, location.href);
    const persistence = persist && {
        key: persist.key ?? base.href,
        paths: persist.paths ?? ['storage'],
    };
    const saved = persistence ? await loadSnapshot(persistence.key).catch(() => undefined) : undefined;
    if (saved) onLog(`Restored the data saved on ${new Date(saved.savedAt).toLocaleString()}.`);
    const timed = (name, work) => {
        const started = performance.now();
        onStep(name, 'active');
        return work().then((result) => {
            onStep(name, 'done', `${((performance.now() - started) / 1000).toFixed(1)} s`);
            return result;
        });
    };

    const [wasm, files] = await timed('download', async () => {
        const manifest = await (await fetch(new URL('manifest.json', base))).json();
        return Promise.all([
            download(new URL('app.wasm', base), manifest.wasmBytes, (received, total) =>
                onStep('download', 'progress', { received, total }),
            ),
            fetch(new URL('files.json', base)).then((response) => response.json()),
        ]);
    });
    onLog(`Downloaded ${(wasm.length / 1e6).toFixed(1)} MB of WebAssembly.`);

    const values = {
        // The laravel-rust-wasm crate reads it: `in_browser()` and the browser settings.
        LARAVEL_RUST_WASM: 'true',
        APP_ENV: 'local',
        APP_DEBUG: 'true',
        APP_KEY: saved?.appKey ?? appKey(),
        // The service worker forwards the page's origin, so the app builds its URLs on it.
        APP_URL: location.origin,
        SERVER_HOST: '0.0.0.0',
        SERVER_PORT: String(port),
        // `?log=debug` shows more of the server's log.
        LOG_LEVEL: new URLSearchParams(location.search).get('log') ?? 'info',
        ...env,
    };

    const sandbox = await timed('runtime', async () => {
        const wasmer = new Wasmer();
        const pkg = await wasmer.packages.create({ modules: { app: wasm }, commands: { app: { module: 'app' } } });
        const sandboxFiles = Object.fromEntries(Object.entries(files).map(([path, data]) => [path, fromBase64(data)]));
        Object.assign(sandboxFiles, saved?.files);
        sandboxFiles['.env'] = Object.entries(values)
            .map(([key, value]) => `${key}=${JSON.stringify(value)}\n`)
            .join('');
        return wasmer.sandboxes.create({ packages: [pkg], files: sandboxFiles, network: { mode: 'http' } });
    });

    for (const [index, { args, once }] of normalizeSetup(setup).entries()) {
        if (once && saved) {
            onLog(`$ app ${args.join(' ')}   (skipped: the saved data was restored)`);
            onStep(`setup:${index}`, 'done', 'skipped');
            continue;
        }
        await timed(`setup:${index}`, async () => {
            onLog(`$ app ${args.join(' ')}`);
            const output = await sandbox.command('app', args, { cwd: '/workspace' }).run({ check: false });
            for (const line of lines(output.stdout.text() + output.stderr.text())) onLog(line);
            if (output.exitCode !== 0) throw new Error(`app ${args[0]} exited with ${output.exitCode}.`);
        });
    }

    return timed('serve', async () => {
        onLog('$ app   (the HTTP server)');
        const server = await sandbox.command('app', [], { cwd: '/workspace' }).spawn({ stdout: 'pipe', stderr: 'pipe' });
        pipe(server.stdout, onLog).catch(() => {});
        pipe(server.stderr, onLog).catch(() => {});
        await sandbox.ports.wait(port, { timeoutMs: 120_000 });
        const exposed = await sandbox.ports.expose(port, { serviceWorker: location.origin });
        const kept = persistence ? keep(sandbox, persistence, values.APP_KEY, onLog) : {};
        return { iframe: exposed.createIframe({ title: 'The app' }), url: exposed.url, sandbox, ...kept };
    });
}

/**
 * Saves the app's files after each burst of requests and when the page is hidden, and once right
 * away, so the setup's result is kept. Returns `save()`, which saves now, and `forget()`, which
 * stops saving and deletes the saved data, such as for a "Reset" button before a reload.
 */
function keep(sandbox, { key, paths }, appKey, onLog) {
    let stopped = false;
    const save = async () => {
        if (stopped) return;
        try {
            const files = await collectFiles(sandbox, '/workspace', paths);
            await saveSnapshot(key, { files, appKey, savedAt: Date.now() });
        } catch (error) {
            onLog(`Saving the data failed: ${error.message}`);
        }
    };
    const timer = saver(save);
    navigator.storage?.persist?.().catch(() => {});
    navigator.serviceWorker?.addEventListener('message', (event) => {
        if (event.data?.type === 'laravel-rust-wasm:response') timer.soon();
    });
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') timer.now();
    });
    timer.now();
    return {
        save: timer.now,
        async forget() {
            stopped = true;
            await timer.now();
            await clearPersisted(key);
        },
    };
}
