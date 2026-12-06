// An optional user interface for `startApp`: a card with the start steps, then the app filling the
// container, and a console drawer for the output. Import `laravel-rust-wasm/ui.css` with it.
import { normalizeSetup, startApp } from './runtime.js';

const escape = (text) =>
    String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/**
 * Mounts the interface in `root` and starts the app. Takes the options of `startApp`, and:
 *
 * - `title`, `intro` (HTML), `footnote` (HTML): the text of the start card.
 * - `onStatus(state, text)`: `state` is `busy`, `ready`, or `error`.
 *
 * Returns `{ toggleConsole(open?) }`.
 */
export function mountApp(root, options) {
    const setup = normalizeSetup(options.setup ?? [['migrate', '--force']]);
    const steps = [
        ['download', 'Download the app'],
        ['runtime', 'Start the WebAssembly runtime'],
        ...setup.map(({ label }, index) => [`setup:${index}`, label]),
        ['serve', 'Start the HTTP server'],
    ];

    root.classList.add('lrw');
    root.innerHTML = `
        <section class="lrw-boot" aria-live="polite">
            <span class="lrw-sticker">Experimental</span>
            <h1>${options.title ?? 'A Laravel Rust app, <span class="lrw-hl">directly in the browser.</span>'}</h1>
            <p class="lrw-lead">${options.intro ?? 'The app and its HTTP server run here, compiled to WebAssembly.'}</p>
            <ol class="lrw-steps">
                ${steps
                    .map(
                        ([name, label]) => `
                <li data-step="${escape(name)}">
                    <span class="lrw-step-name">${escape(label)}</span><span class="lrw-step-detail"></span>
                    ${name === 'download' ? '<span class="lrw-progress"><span></span></span>' : ''}
                </li>`,
                    )
                    .join('')}
            </ol>
            ${options.footnote ? `<p class="lrw-fineprint">${options.footnote}</p>` : ''}
        </section>
        <div class="lrw-preview"></div>
        <aside class="lrw-console" hidden>
            <div class="lrw-console-bar"><b>Server output</b><button type="button">Close</button></div>
            <pre></pre>
        </aside>`;

    const consoleElement = root.querySelector('.lrw-console');
    const logElement = consoleElement.querySelector('pre');
    const status = options.onStatus ?? (() => {});
    const toggleConsole = (open = consoleElement.hidden) => {
        consoleElement.hidden = !open;
        if (open) logElement.scrollTop = logElement.scrollHeight;
        options.onConsole?.(open);
        return open;
    };
    consoleElement.querySelector('button').addEventListener('click', () => toggleConsole(false));

    const onLog = (line) => {
        const atBottom = logElement.scrollHeight - logElement.scrollTop - logElement.clientHeight < 40;
        logElement.textContent += `${line}\n`;
        if (atBottom) logElement.scrollTop = logElement.scrollHeight;
        options.onLog?.(line);
    };
    const onStep = (name, state, detail) => {
        const element = root.querySelector(`[data-step="${name}"]`);
        if (!element) return;
        const text = element.querySelector('.lrw-step-detail');
        if (state === 'progress') {
            element.querySelector('.lrw-progress span').style.width = `${Math.min(detail.received / detail.total, 1) * 100}%`;
            text.textContent = `${(detail.received / 1e6).toFixed(1)} of ${(detail.total / 1e6).toFixed(1)} MB`;
            return;
        }
        element.dataset.state = state;
        if (detail) text.textContent = detail;
        options.onStep?.(name, state, detail);
    };

    status('busy', 'Starting');
    startApp({ ...options, onLog, onStep })
        .then(({ iframe }) => {
            root.querySelector('.lrw-preview').append(iframe);
            root.classList.add('lrw-running');
            status('ready', 'Running in your browser');
        })
        .catch((error) => {
            console.error(error);
            status('error', 'Stopped');
            root.querySelector('[data-step][data-state="active"]')?.setAttribute('data-state', 'error');
            const message = document.createElement('p');
            message.className = 'lrw-error';
            message.textContent = `${error?.message ?? error} Open the console for details.`;
            root.querySelector('.lrw-boot').append(message);
            onLog(`Failed: ${error?.stack ?? error}`);
            toggleConsole(true);
        });

    return { toggleConsole };
}
