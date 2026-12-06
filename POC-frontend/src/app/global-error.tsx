'use client';

import { useEffect } from 'react';
import 'styles/index.css';

/**
 * Last-resort boundary for errors in the root layout itself. It replaces the root layout, so the
 * intl provider and theme script are not available: the text is fixed and bilingual.
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="en">
      <body>
        <title>Something went wrong</title>
        <main role="alert" className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
          <h1 className="text-2xl font-bold text-navy-700">Something went wrong</h1>
          <p className="text-2xl font-bold text-navy-700" dir="rtl" lang="ar">
            حدث خطأ ما
          </p>
          <button
            type="button"
            onClick={() => retry()}
            className="rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-600"
          >
            Try again · حاول مرة أخرى
          </button>
        </main>
      </body>
    </html>
  );
}
