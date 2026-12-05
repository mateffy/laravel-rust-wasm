#!/usr/bin/env node
import { parseArgs } from 'node:util';

import { build } from '../src/build.mjs';

const usage = `Usage: laravel-rust-browser build [--app <dir>] [--out <dir>]

Compiles the Laravel Rust app in --app (default: .) to WASIX and writes the bundle
(app.wasm, files.json, manifest.json) to --out (default: dist/laravel-rust-browser).

Needs cargo-wasix and wasixcc:
  cargo install cargo-wasix wasixcc
  wasixccenv download-all
  wasixccenv install-executables ~/.cargo/bin`;

const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { app: { type: 'string' }, out: { type: 'string' }, help: { type: 'boolean', short: 'h' } },
});

if (values.help || positionals[0] !== 'build') {
    console.log(usage);
    process.exit(values.help ? 0 : 1);
}

try {
    build({ app: values.app, out: values.out });
} catch (error) {
    console.error(error.message);
    process.exit(1);
}
