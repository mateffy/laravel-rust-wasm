// The live demo: boots the example app (../example) in this tab.
import { startApp } from 'laravel-rust-wasm';

const screen = document.querySelector('[data-screen]');
const intro = document.querySelector('[data-intro]');
const log = document.querySelector('[data-log]');
const led = document.querySelector('[data-led]');
const address = document.querySelector('[data-address]');
const steps = document.querySelector('[data-steps]');
const LINES = 400;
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
    if (state === 'progress') {
        cell.textContent = `download ${Math.round((detail.received / detail.total) * 100)}%`;
        return;
    }
    cell.dataset.state = state;
    if (state === 'done') {
        done += 1;
        cell.textContent = `${cell.dataset.label} ${detail}`;
        write(`[${done}/5] ${cell.dataset.label} in ${detail}`, 'step');
    }
}

status('busy', 'starting the app in this tab…');
write('$ laravel-rust-wasm boot ./bundle', 'step');

try {
    const { iframe } = await startApp({
        bundle: 'bundle/',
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
            ['db:seed', '--force'],
        ],
        onStep,
        onLog: (line) => write(line),
    });
    intro.remove();
    screen.append(iframe);
    status('ready', 'localhost:8000 · served from this tab');
    write('Ready. Each request of the app appears here.', 'step');
} catch (error) {
    status('error', 'the app did not start');
    write(`error: ${error.message}`, 'err');
    steps.querySelector('[data-state="active"]')?.setAttribute('data-state', 'error');
    const message = document.createElement('p');
    message.className = 'error';
    message.textContent = `The app did not start: ${error.message}`;
    intro.append(message);
}
