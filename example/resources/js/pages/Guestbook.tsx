import { Form, Head, Link } from '@inertiajs/react';

interface Entry {
    id: number;
    name: string;
    message: string;
    created_at: string;
}

const input = 'border-3 border-ink bg-white px-3 py-2 font-grotesk text-base outline-none focus:bg-yellow/30';
const label = 'flex flex-col gap-1.5 font-mono text-xs font-bold tracking-wider uppercase';

export default function Guestbook({ entries }: { entries: Entry[] }) {
    return (
        <>
            <Head title="Guestbook" />
            <div className="graph-paper min-h-screen font-grotesk text-ink">
                <header className="border-b-3 border-ink bg-ink text-paper">
                    <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-4 px-4">
                        <span className="inline-flex items-center gap-2 border-2 border-paper bg-violet px-2.5 py-0.5 font-mono text-sm font-bold text-ink">
                            <i className="inline-block size-3 border-3 border-ink" />
                            guestbook
                        </span>
                        <nav className="flex items-center gap-1 font-mono text-xs font-bold tracking-wider uppercase">
                            <span className="hidden px-2 opacity-60 sm:inline">SQLite · in your browser</span>
                            <Link href="/" className="px-2 py-1 hover:bg-yellow hover:text-ink">
                                Home
                            </Link>
                        </nav>
                    </div>
                </header>

                <main className="mx-auto flex max-w-3xl flex-col gap-10 px-4 py-12">
                    <div>
                        <h1 className="text-4xl leading-tight font-bold tracking-tight sm:text-5xl">
                            Sign the{' '}
                            <mark className="border-3 border-ink bg-violet px-1.5 text-ink shadow-[4px_4px_0_#000] [box-decoration-break:clone]">
                                guestbook
                            </mark>
                            .
                        </h1>
                        <p className="mt-4 max-w-xl text-lg">
                            Your entry is stored in a SQLite database in this browser, by the app's own HTTP server.
                        </p>
                    </div>

                    <Form
                        action="/guestbook"
                        method="post"
                        resetOnSuccess
                        className="flex flex-col gap-4 border-3 border-ink bg-white p-5 shadow-[6px_6px_0_#000]"
                    >
                        {({ errors, processing }) => (
                            <>
                                <label className={label}>
                                    Name
                                    <input name="name" maxLength={60} className={input} />
                                    {errors.name && <Error message={errors.name} />}
                                </label>
                                <label className={label}>
                                    Message
                                    <textarea name="message" rows={3} maxLength={500} className={input} />
                                    {errors.message && <Error message={errors.message} />}
                                </label>
                                <button
                                    type="submit"
                                    disabled={processing}
                                    className="self-start border-3 border-ink bg-violet px-5 py-2.5 text-base font-bold shadow-[6px_6px_0_#000] transition hover:translate-x-0.5 hover:translate-y-0.5 hover:shadow-[2px_2px_0_#000] active:translate-x-1.5 active:translate-y-1.5 active:shadow-none disabled:opacity-60"
                                >
                                    Sign the guestbook
                                </button>
                            </>
                        )}
                    </Form>

                    <section>
                        <div className="mb-4 flex items-end justify-between gap-4 border-b-3 border-ink pb-2">
                            <h2 className="text-2xl font-bold">Entries</h2>
                            <span className="font-mono text-xs font-bold uppercase">
                                {entries.length} in the database
                            </span>
                        </div>
                        <ol className="flex flex-col gap-4">
                            {entries.map((entry) => (
                                <li
                                    key={entry.id}
                                    className="grid grid-cols-[52px_minmax(0,1fr)] border-3 border-ink bg-white shadow-[4px_4px_0_#000]"
                                >
                                    <span className="grid place-items-center border-r-3 border-ink bg-paper font-mono text-sm font-bold">
                                        {String(entry.id).padStart(2, '0')}
                                    </span>
                                    <div className="p-4">
                                        <p className="whitespace-pre-line">{entry.message}</p>
                                        <p className="mt-2 font-mono text-xs">
                                            {entry.name} · {new Date(entry.created_at).toLocaleString()}
                                        </p>
                                    </div>
                                </li>
                            ))}
                        </ol>
                    </section>
                </main>
            </div>
        </>
    );
}

function Error({ message }: { message: string }) {
    return (
        <span className="self-start border-2 border-ink bg-red px-2 py-0.5 font-grotesk text-sm font-bold tracking-normal normal-case">
            {message}
        </span>
    );
}
