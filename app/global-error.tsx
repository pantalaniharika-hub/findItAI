'use client';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en" className="dark">
      <body className="flex min-h-screen items-center justify-center bg-[#090713] p-6 text-white">
        <div className="max-w-md rounded-2xl border border-rose-500/35 bg-[#19142A] p-6 text-center">
          <h2 className="text-lg font-bold">Application Error</h2>
          <p className="mt-2 text-xs text-[#AAA2BD]">{error.message || 'Unexpected failure.'}</p>
          <button
            type="button"
            onClick={reset}
            className="mt-4 rounded-xl bg-[#7945E8] px-4 py-2 text-xs font-semibold text-white"
          >
            Reload Application
          </button>
        </div>
      </body>
    </html>
  );
}
