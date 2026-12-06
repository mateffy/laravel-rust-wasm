// Keeps the files that an app writes, such as its SQLite database, between visits. A snapshot of
// the files goes into IndexedDB in one transaction, so a visit restores either the whole last
// snapshot or nothing.

const DATABASE = 'laravel-rust-wasm';
const STORE = 'snapshots';

function open() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DATABASE, 1);
        request.onupgradeneeded = () => request.result.createObjectStore(STORE);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

async function transact(mode, work) {
    const db = await open();
    try {
        return await new Promise((resolve, reject) => {
            const transaction = db.transaction(STORE, mode);
            const request = work(transaction.objectStore(STORE));
            transaction.oncomplete = () => resolve(request?.result);
            transaction.onerror = () => reject(transaction.error);
            transaction.onabort = () => reject(transaction.error);
        });
    } finally {
        db.close();
    }
}

/** The last snapshot under `key`: `{ files, appKey, savedAt }`, or `undefined`. */
export function loadSnapshot(key) {
    return transact('readonly', (store) => store.get(key));
}

export function saveSnapshot(key, snapshot) {
    return transact('readwrite', (store) => store.put(snapshot, key));
}

/** Deletes the saved data of an app, such as for a "Reset" button. Reload the page afterwards. */
export function clearPersisted(key) {
    return transact('readwrite', (store) => store.delete(key));
}

/**
 * The files under `paths` in the sandbox, by path relative to the app. SQLite's shared-memory
 * files (`-shm`) are left out: SQLite rebuilds them.
 */
export async function collectFiles(sandbox, root, paths) {
    const files = {};
    const walk = async (path) => {
        let entries;
        try {
            entries = await sandbox.fs.readDir(`${root}/${path}`);
        } catch {
            return;
        }
        for (const entry of entries) {
            const child = `${path}/${entry.name}`;
            if (entry.kind === 'directory') await walk(child);
            else if (!entry.name.endsWith('-shm')) files[child] = await sandbox.fs.readFile(`${root}/${child}`);
        }
    };
    for (const path of paths) await walk(path.replace(/\/+$/, ''));
    return files;
}

/**
 * Saves after the app was quiet for `delay` ms, so a snapshot never catches a request half done.
 * Saves don't overlap: a request during a save leads to one more save after it.
 */
export function saver(save, delay = 800) {
    let timer;
    let running = Promise.resolve();
    const now = () => {
        clearTimeout(timer);
        running = running.then(save, save);
        return running;
    };
    return {
        soon() {
            clearTimeout(timer);
            timer = setTimeout(now, delay);
        },
        now,
    };
}
