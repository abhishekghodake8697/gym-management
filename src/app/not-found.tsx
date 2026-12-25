import Link from 'next/link';

export default function NotFoundPage() {
  return (
    <main className="flex min-h-[100dvh] items-center justify-center px-4">
      <div className="glass-card max-w-md p-8 text-center">
        <p className="text-xs font-semibold uppercase tracking-widest text-teal-300">
          404
        </p>
        <h1 className="mt-2 text-2xl font-bold text-white">Page not found</h1>
        <p className="mt-2 text-sm text-slate-400">
          The page you requested does not exist or has been moved.
        </p>
        <Link
          href="/"
          className="btn-primary mt-6 inline-flex items-center px-5 py-2.5 text-sm"
        >
          Back to Dashboard
        </Link>
      </div>
    </main>
  );
}
