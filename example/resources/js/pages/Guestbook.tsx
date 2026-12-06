import { Form, Head, Link } from '@inertiajs/react';

interface Entry {
    id: number;
    name: string;
    message: string;
    created_at: string;
}

export default function Guestbook({ entries }: { entries: Entry[] }) {
    return (
        <>
            <Head title="Guestbook" />
            <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-8 px-6 py-12 text-zinc-800">
                <header className="flex items-baseline justify-between gap-4">
                    <h1 className="text-3xl font-semibold tracking-tight">Guestbook</h1>
                    <Link href="/" className="text-sm text-zinc-500 underline underline-offset-4">
                        Home
                    </Link>
                </header>

                <Form action="/guestbook" method="post" resetOnSuccess className="flex flex-col gap-3">
                    {({ errors, processing }) => (
                        <>
                            <label className="flex flex-col gap-1 text-sm font-medium">
                                Name
                                <input
                                    name="name"
                                    maxLength={60}
                                    className="rounded-md border border-zinc-300 px-3 py-2 font-normal"
                                />
                                {errors.name && <span className="text-red-600">{errors.name}</span>}
                            </label>
                            <label className="flex flex-col gap-1 text-sm font-medium">
                                Message
                                <textarea
                                    name="message"
                                    rows={3}
                                    maxLength={500}
                                    className="rounded-md border border-zinc-300 px-3 py-2 font-normal"
                                />
                                {errors.message && <span className="text-red-600">{errors.message}</span>}
                            </label>
                            <button
                                type="submit"
                                disabled={processing}
                                className="self-start rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                            >
                                Sign the guestbook
                            </button>
                        </>
                    )}
                </Form>

                <ol className="flex flex-col gap-4">
                    {entries.map((entry) => (
                        <li key={entry.id} className="rounded-lg border border-zinc-200 p-4">
                            <p className="whitespace-pre-line">{entry.message}</p>
                            <p className="mt-2 text-sm text-zinc-500">
                                {entry.name} · {new Date(entry.created_at).toLocaleString()}
                            </p>
                        </li>
                    ))}
                </ol>
            </main>
        </>
    );
}
