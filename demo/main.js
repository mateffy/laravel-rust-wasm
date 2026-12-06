// The live demo: boots the example app (../example) in the browser.
import './fonts.css';
import { clearPersisted, startApp } from 'laravel-rust-wasm';

const screen = document.querySelector('[data-screen]');
const intro = document.querySelector('[data-intro]');
const log = document.querySelector('[data-log]');
const led = document.querySelector('[data-led]');
const address = document.querySelector('[data-address]');
const steps = document.querySelector('[data-steps]');
const LINES = 400;
const BUNDLE = 'bundle/';
const reset = document.querySelector('[data-reset]');
const cardSteps = document.querySelector('[data-card-steps]');
const consoleToggle = document.querySelector('[data-console-toggle]');
let done = 0;

for (const cell of steps.children) cell.dataset.label = cell.textContent;

function write(text, kind) {
    if (log.dataset.fresh !== 'no') {
        log.textContent = '';
        log.dataset.fresh = 'no';
    }
    const line = document.createElement('span');
    if (kind) line.className = kind;
    line.textContent = `${text}\n`;
    log.append(line);
    while (log.childNodes.length > LINES) log.firstChild.remove();
    log.scrollTop = log.scrollHeight;
}

function status(state, text) {
    led.dataset.state = state;
    address.textContent = text;
}

function onStep(name, state, detail) {
    const cell = steps.querySelector(`[data-step="${name}"]`);
    const item = cardSteps.querySelector(`[data-step="${name}"]`);
    if (state === 'progress') {
        const percent = `${Math.round((detail.received / detail.total) * 100)}%`;
        cell.textContent = `download ${percent}`;
        item.lastElementChild.textContent = percent;
        return;
    }
    cell.dataset.state = state;
    item.dataset.state = state;
    item.lastElementChild.textContent = state === 'done' ? detail : state === 'active' ? '…' : '';
    if (state === 'done') {
        done += 1;
        cell.textContent = `${cell.dataset.label} ${detail}`;
        write(`[${done}/5] ${cell.dataset.label} in ${detail}`, 'step');
    }
}

// The console and the steps bar are shown at first; the header button hides them.
consoleToggle.addEventListener('click', () => {
    const shown = consoleToggle.getAttribute('aria-pressed') !== 'true';
    consoleToggle.setAttribute('aria-pressed', String(shown));
    document.body.dataset.console = shown ? 'on' : 'off';
});

// Before the app runs, there is nothing to stop; once it runs, `app.forget()` also stops its saving.
let app;
reset.addEventListener('click', async () => {
    if (!confirm('Delete the data of the demo in this browser, and start again?')) return;
    await (app ? app.forget() : clearPersisted(new URL(BUNDLE, location.href).href));
    location.reload();
});

status('busy', 'starting the app in your browser…');
write('$ laravel-rust-wasm boot ./bundle', 'step');

try {
    app = await startApp({
        bundle: BUNDLE,
        // The guestbook stays in this browser between visits.
        persist: true,
        env: {
            APP_NAME: 'Laravel',
            DB_CONNECTION: 'sqlite',
            DATABASE_URL: 'sqlite://storage/app/database.sqlite?mode=rwc',
            SESSION_DRIVER: 'database',
            CACHE_STORE: 'database',
            QUEUE_CONNECTION: 'sync',
        },
        setup: [
            ['migrate', '--force'],
            { args: ['db:seed', '--force'], label: 'app db:seed --force', once: true },
        ],
        onStep,
        onLog: (line) => write(line),
    });
    intro.remove();
    // The demo opens on the guestbook; its Home link leads to the starter's welcome page.
    app.iframe.src = new URL('guestbook', app.url).href;
    screen.append(app.iframe);
    status('ready', 'localhost:8000 · served from your browser');
    write('Ready. Each request of the app appears here. Your data stays in this browser.', 'step');
} catch (error) {
    status('error', 'the app did not start');
    write(`error: ${error.message}`, 'err');
    steps.querySelector('[data-state="active"]')?.setAttribute('data-state', 'error');
    cardSteps.querySelector('[data-state="active"]')?.setAttribute('data-state', 'error');
    const message = document.createElement('p');
    message.className = 'error';
    message.textContent = `The app did not start: ${error.message}`;
    intro.append(message);
}
