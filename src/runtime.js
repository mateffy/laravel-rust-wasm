// Runs a Laravel Rust app, built with `laravel-rust-browser build`, in the browser tab. The Wasmer
// runtime executes the binary in a sandbox, and the service worker sends the requests of the app's
// iframe to the server in that sandbox.
import { Wasmer } from '@wasmer/sdk/browser';

// The terminal colours of the server's log.
const COLOURS = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');

/**
 * Makes sure the page is cross-origin isolated, which the WebAssembly threads need. Static hosts
 * such as GitHub Pages can't send the headers, so the service worker adds them: on the first visit,
 * this installs it and loads the page again. Resolves only when the page is isolated.
 */
export async function ensureIsolated({ serviceWorker = '/wasmer-service-worker.js' } = {}) {
    if (crossOriginIsolated) {
        sessionStorage.removeItem('laravel-rust-browser:reload');
        return;
    }
    if (!('serviceWorker' in navigator) || sessionStorage.getItem('laravel-rust-browser:reload')) {
        throw new Error('This browser does not allow the cross-origin isolation that the WebAssembly threads need.');
    }
    await navigator.serviceWorker.register(serviceWorker, { scope: '/', type: 'module', updateViaCache: 'none' });
    await navigator.serviceWorker.ready;
    sessionStorage.setItem('laravel-rust-browser:reload', '1');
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

/** `setup` entries are argument lists or `{ args, label }`. */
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
 */
export async function startApp({
    bundle,
    env = {},
    setup = [['migrate', '--force']],
    port = 8000,
    serviceWorker = '/wasmer-service-worker.js',
    onStep = () => {},
    onLog = () => {},
}) {
    await ensureIsolated({ serviceWorker });
    const base = new URL(bundle, location.href);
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
        APP_ENV: 'local',
        APP_DEBUG: 'true',
        APP_KEY: appKey(),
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
        sandboxFiles['.env'] = Object.entries(values)
            .map(([key, value]) => `${key}=${JSON.stringify(value)}\n`)
            .join('');
        return wasmer.sandboxes.create({ packages: [pkg], files: sandboxFiles, network: { mode: 'http' } });
    });

    for (const [index, { args }] of normalizeSetup(setup).entries()) {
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
        return { iframe: exposed.createIframe({ title: 'The app' }), url: exposed.url, sandbox };
    });
}
