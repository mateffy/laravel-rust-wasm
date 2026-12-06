import { defineConfig } from 'vite';
import laravelRustWasm from 'laravel-rust-wasm/vite';

// The live demo at laravel-rust-wasm.mateffy.org/demo/ runs the example app (../example). The main
// page of the site is static and doesn't use this.
export default defineConfig({
    base: '/demo/',
    plugins: [laravelRustWasm()],
    server: { port: 5320 },
});
