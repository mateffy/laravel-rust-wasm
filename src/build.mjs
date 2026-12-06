// Compiles a Laravel Rust app to WASIX and bundles it for the browser runtime.
//
// The app itself does not change: the build works on a copy in <app>/target/wasm/app. There it
// limits the app to SQLite, adds what WASIX needs to src/main.rs, swaps in the WASIX builds of the
// crates that talk to the operating system, applies the fixes in patches/, and compiles with
// cargo-wasix. The bundle (app.wasm, files.json, manifest.json) goes to the output directory.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const patchDirectory = join(here, '../patches');

/** The defaults, which `laravel-rust-wasm.json` in the app can change. */
export const defaults = {
    // The Cargo features each crate keeps. Drivers other than SQLite don't build for WASIX.
    features: { 'laravel-rust': ['database-sqlite'] },
    // The directories the app reads at runtime. They go into the bundle.
    files: ['public', 'resources/views'],
    // Empty directories the app writes to.
    directories: ['storage/app', 'storage/framework'],
};

// The WASIX builds of the crates that talk to the operating system, from the WASIX registry.
const wasixCrates = {
    tokio: '=1.47.0+wasix.1',
    getrandom03: ['getrandom', '=0.3.3+wasix.1'],
    getrandom02: ['getrandom', '=0.2.15+wasix.1'],
    libc: '=0.2.186+wasix.1',
    bytes: '=1.12.2',
    socket2: '=0.6.0+wasix.1',
    'pin-project-lite': '=0.2.19',
    slab: '=0.4.12',
    memchr: '=2.8.3',
    errno: '=0.3.15',
    'signal-hook-registry': '=1.4.9',
};

// Added to src/main.rs of the copy.
const mainAdditions = `

// Added by laravel-rust-wasm for the WASIX build.
#[cfg(target_os = "wasi")]
mod laravel_rust_browser_wasix {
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

    /// Random bytes for \`getrandom\` (\`getrandom_backend="custom"\`), from WASIX's \`getentropy\`.
    #[unsafe(no_mangle)]
    unsafe extern "Rust" fn __getrandom_v03_custom(dest: *mut u8, len: usize) -> Result<(), getrandom::Error> {
        let buffer = unsafe { std::slice::from_raw_parts_mut(dest, len) };
        for chunk in buffer.chunks_mut(256) {
            if unsafe { libc::getentropy(chunk.as_mut_ptr().cast(), chunk.len()) } != 0 {
                return Err(getrandom::Error::UNSUPPORTED);
            }
        }
        Ok(())
    }
}
`;

function run(command, args, options = {}) {
    console.log(`$ ${command} ${args.join(' ')}`);
    execFileSync(command, args, { stdio: 'inherit', ...options });
}

function readConfig(app) {
    const path = join(app, 'laravel-rust-wasm.json');
    const config = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {};
    return {
        features: { ...defaults.features, ...config.features },
        files: config.files ?? defaults.files,
        directories: config.directories ?? defaults.directories,
    };
}

function copyApp(app, copy) {
    rmSync(copy, { recursive: true, force: true });
    mkdirSync(copy, { recursive: true });
    const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
        cwd: app,
        encoding: 'utf8',
    })
        .split('\n')
        .filter((file) => file && existsSync(join(app, file)) && statSync(join(app, file)).isFile());
    for (const file of files) cpSync(join(app, file), join(copy, file));
    // The built frontend is usually ignored by git.
    if (existsSync(join(app, 'public/build'))) cpSync(join(app, 'public/build'), join(copy, 'public/build'), { recursive: true });
}

/**
 * Path dependencies outside the app, such as `path = "../my-crate"`, point at the same directory
 * from the copy. Paths inside the app stay relative, so the copy builds its own patched files.
 */
function outsidePaths(manifest, app) {
    return manifest.replace(/(\bpath\s*=\s*")(\.\.[^"]*)(")/g, (_, start, path, end) => `${start}${resolve(app, path)}${end}`);
}

/** Moves `mimalloc` to non-WASI targets, keeps only the given features, adds the WASIX crates. */
function rewriteManifest(app, copy, config, vendored) {
    const path = join(copy, 'Cargo.toml');
    let manifest = outsidePaths(readFileSync(path, 'utf8'), app);

    for (const [crate, features] of Object.entries(config.features)) {
        const line = new RegExp(`^(${crate} = \\{[^\\n]*features = )\\[[^\\]]*\\]`, 'm');
        manifest = manifest.replace(line, `$1${JSON.stringify(features)}`);
    }

    // mimalloc doesn't build for WASIX. Apps that already keep it to other targets are left alone.
    const nonWasi = `[target.'cfg(not(target_os = "wasi"))'.dependencies]`;
    const dependencies = section(manifest, '[dependencies]');
    const mimalloc = dependencies?.match(/^mimalloc = .*$/m);
    if (mimalloc) {
        manifest = manifest.replace(dependencies, dependencies.replace(`${mimalloc[0]}\n`, ''));
        manifest = addToSection(manifest, nonWasi, [mimalloc[0]]);
    }

    // The shims in main.rs need these. The laravel-rust-wasm crate brings its own shims.
    if (!usesCrate(manifest)) {
        manifest = addToSection(manifest, `[target.'cfg(target_os = "wasi")'.dependencies]`, ['getrandom = "0.4"', 'libc = "0.2"']);
    }
    manifest += '\n# WASIX builds (laravel-rust-wasm)\n[patch.crates-io]\n';
    for (const [key, spec] of Object.entries(wasixCrates)) {
        const [name, version] = Array.isArray(spec) ? spec : [key, spec];
        const pkg = name === key ? '' : `package = "${name}", `;
        manifest += `${key} = { ${pkg}version = "${version}", registry = "wasix" }\n`;
    }
    for (const crate of vendored) manifest += `${crate.replace(/-[0-9][^-]*$/, '')} = { path = "vendor/${crate}" }\n`;
    writeFileSync(path, manifest);

    const config_toml = join(copy, '.cargo/config.toml');
    mkdirSync(dirname(config_toml), { recursive: true });
    const existing = existsSync(config_toml) ? readFileSync(config_toml, 'utf8') : '';
    writeFileSync(config_toml, `${existing}\n[registries.wasix]\nindex = "sparse+https://cargo-registry.wasix.org/"\n`);

    return manifest.match(/^\[package\][^[]*?^name = "([^"]+)"/m)[1];
}

/** The text of the TOML table `header`, up to the next table, or undefined. */
function section(manifest, header) {
    const start = manifest.indexOf(`${header}\n`);
    if (start === -1) return undefined;
    const next = manifest.slice(start + header.length).search(/^\[/m);
    return next === -1 ? manifest.slice(start) : manifest.slice(start, start + header.length + next);
}

/** Adds `lines` to the table `header`, unless their keys are there; creates the table if needed. */
function addToSection(manifest, header, lines) {
    const existing = section(manifest, header);
    if (!existing) return `${manifest.trimEnd()}\n\n${header}\n${lines.join('\n')}\n`;
    const missing = lines.filter((line) => !new RegExp(`^${line.split(' ')[0]} =`, 'm').test(existing));
    return manifest.replace(existing, `${existing.trimEnd()}\n${missing.join('\n')}${missing.length ? '\n' : ''}\n`);
}

/** Whether the app depends on the laravel-rust-wasm crate, which provides the WASIX shims. */
function usesCrate(manifest) {
    return /^laravel-rust-wasm\s*=/m.test(manifest);
}

function rewriteMain(copy) {
    const path = join(copy, 'src/main.rs');
    let main = readFileSync(path, 'utf8');
    if (!/#\[cfg\(not\(target_os = "wasi"\)\)\]\s*#\[global_allocator\]/.test(main)) {
        main = main.replace(/^(\s*)#\[global_allocator\]/m, '$1#[cfg(not(target_os = "wasi"))]\n$1#[global_allocator]');
    }
    // Apps that depend on the laravel-rust-wasm crate, or define the shims themselves, keep theirs.
    const manifest = readFileSync(join(copy, 'Cargo.toml'), 'utf8');
    if (!usesCrate(manifest) && !main.includes('sqlite3_load_extension')) main += mainAdditions;
    writeFileSync(path, main);
}

function vendorPatchedCrates(root, copy) {
    const vendored = readdirSync(patchDirectory).map((file) => file.replace(/\.patch$/, ''));
    run('cargo', ['fetch'], { cwd: root });
    const registry = join(homedir(), '.cargo/registry/src');
    for (const crate of vendored) {
        const source = readdirSync(registry)
            .map((index) => join(registry, index, crate))
            .find((path) => existsSync(path));
        if (!source) throw new Error(`${crate} is not in ~/.cargo/registry. Does the app depend on it?`);
        const target = join(copy, 'vendor', crate);
        cpSync(source, target, { recursive: true });
        run('patch', ['-p2', '-d', target, '-i', join(patchDirectory, `${crate}.patch`)]);
    }
    return vendored;
}

function bundle(copy, binary, out, config) {
    rmSync(out, { recursive: true, force: true });
    mkdirSync(out, { recursive: true });
    cpSync(join(copy, `target/wasm32-wasmer-wasi/release/${binary}.wasm`), join(out, 'app.wasm'));
    const files = {};
    const walk = (dir) => {
        for (const name of readdirSync(dir)) {
            const path = join(dir, name);
            if (statSync(path).isDirectory()) walk(path);
            else files[relative(copy, path)] = readFileSync(path).toString('base64');
        }
    };
    for (const dir of config.files) if (existsSync(join(copy, dir))) walk(join(copy, dir));
    for (const dir of config.directories) files[`${dir}/.keep`] = '';
    writeFileSync(join(out, 'files.json'), JSON.stringify(files));
    // The runtime shows the download progress against the size before compression.
    writeFileSync(join(out, 'manifest.json'), JSON.stringify({ wasmBytes: statSync(join(out, 'app.wasm')).size }));
    return Object.keys(files).length;
}

/** Builds the bundle of the app at `app` into `out`. */
export function build({ app = '.', out = 'dist/laravel-rust-wasm' } = {}) {
    const root = resolve(app);
    const output = resolve(out);
    const copy = join(root, 'target/wasm/app');
    const config = readConfig(root);

    copyApp(root, copy);
    const vendored = vendorPatchedCrates(root, copy);
    const binary = rewriteManifest(root, copy, config, vendored);
    rewriteMain(copy);

    // A lockfile that resolves to the WASIX versions. tokio-util 0.7.16+ needs a newer tokio.
    rmSync(join(copy, 'Cargo.lock'), { force: true });
    run('cargo', ['generate-lockfile'], { cwd: copy });
    run('cargo', ['update', '-p', 'tokio-util', '--precise', '0.7.15'], { cwd: copy });
    run('cargo', ['update', '-p', 'tokio', '--precise', '1.47.0+wasix.1'], { cwd: copy });

    // The WASIX toolchain may be older than the app's `rust-version`.
    run('cargo', ['wasix', 'build', '--release', '--ignore-rust-version'], {
        cwd: copy,
        env: {
            ...process.env,
            RUSTFLAGS: '--cfg getrandom_backend="custom"',
            CARGO_WASIX_NO_REGISTRY_CONFIG: '1',
            CC_wasm32_wasmer_wasi: 'wasixcc',
            AR_wasm32_wasmer_wasi: 'wasixar',
        },
    });

    const count = bundle(copy, binary, output, config);
    console.log(`\nBundled ${binary} (app.wasm) and ${count} files into ${relative(process.cwd(), output) || '.'}`);
}
