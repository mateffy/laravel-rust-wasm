// A Vite plugin for pages that run an app with laravel-rust-browser.
//
// The service worker serves the app at the root of the origin, so it and the SDK's host document
// live at the root of the site, not under the page's `base`:
//
//   /wasmer-service-worker.js   the service worker, with the page's base path filled in
//   /wasmer-host/host.html      the SDK's host document (the SDK asks for /.wasmer/host.html, which
//   /wasmer-host/host.js        static hosts such as GitHub Pages don't deploy, so the path changes)
//
// In development, the plugin serves these files. `vite build` writes them to `rootOutDir`
// (default: <outDir>-root); copy them to the root of the site.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const site = join(here, '../site');
const HOST_PATH = '/wasmer-host/';

function sdkDirectory() {
    return dirname(createRequire(import.meta.url).resolve('@wasmer/sdk'));
}

/** The files at the root of the site, by path. */
function rootFiles(base, appPaths) {
    return {
        'wasmer-service-worker.js': readFileSync(join(site, 'wasmer-service-worker.js'), 'utf8')
            .replace('__PAGE_PATH__', base)
            .replace('__APP_PATHS__', JSON.stringify(appPaths)),
        'wasmer-host/host.html': readFileSync(join(site, 'wasmer-host/host.html'), 'utf8'),
        'wasmer-host/host.js': readFileSync(join(sdkDirectory(), 'service-worker-host.js'), 'utf8').replace(
            /\/\/# sourceMappingURL=.*$/m,
            '',
        ),
    };
}

/** Vite copies some SDK modules as they are, but not the files they import by name. */
function copySdkFiles(assets) {
    const sdk = sdkDirectory();
    for (const file of readdirSync(assets).filter((name) => name.startsWith('browser-worker'))) {
        for (const [, name] of readFileSync(join(assets, file), 'utf8').matchAll(/["']\.\/([\w-]+\.js)["']/g)) {
            cpSync(join(sdk, name), join(assets, name));
        }
    }
    const snippets = join(sdk, '../pkg/snippets');
    if (existsSync(snippets)) cpSync(snippets, join(assets, 'snippets'), { recursive: true });
}

/**
 * - `rootOutDir`: where `vite build` writes the files for the root of the site.
 * - `appPaths`: path prefixes of the app that may open in a tab of their own, such as `['/@']` for
 *   shared links. While a page runs the app, the service worker sends them to it.
 */
export default function laravelRustBrowser({ rootOutDir, appPaths = [] } = {}) {
    let config;
    return {
        name: 'laravel-rust-browser',
        config: (userConfig) => ({
            optimizeDeps: { exclude: ['@wasmer/sdk', 'laravel-rust-browser'] },
            // The SDK's files may be outside the project, such as when this package is linked.
            server: {
                fs: { allow: [resolve(userConfig.root ?? process.cwd()), resolve(here, '..'), resolve(sdkDirectory(), '..')] },
            },
        }),
        configResolved(resolved) {
            config = resolved;
        },
        transform(code, id) {
            if (id.includes('@wasmer/sdk/dist/index.js')) {
                return code.replace('"/.wasmer/host.html"', `"${HOST_PATH}host.html"`);
            }
        },
        configureServer(server) {
            server.middlewares.use((request, response, next) => {
                const path = request.url.split('?')[0].slice(1);
                const file = rootFiles(config.base, appPaths)[path];
                if (file === undefined) return next();
                response.setHeader('Content-Type', path.endsWith('.html') ? 'text/html' : 'text/javascript');
                response.end(file);
            });
        },
        writeBundle(options) {
            const outDir = options.dir ?? resolve(config.root, config.build.outDir);
            const assets = join(outDir, config.build.assetsDir);
            if (existsSync(assets)) copySdkFiles(assets);
            const root = rootOutDir ? resolve(config.root, rootOutDir) : `${outDir}-root`;
            for (const [path, contents] of Object.entries(rootFiles(config.base, appPaths))) {
                mkdirSync(dirname(join(root, path)), { recursive: true });
                writeFileSync(join(root, path), contents);
            }
            config.logger.info(`laravel-rust-browser: copy ${root} to the root of the site.`);
        },
    };
}
