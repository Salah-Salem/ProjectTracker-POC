'use client';

import { useState, type ReactNode } from 'react';
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { useRouter } from 'next/navigation';
import { ApiError } from 'lib/api/client';
import { StoreProvider, useStoreApis } from 'stores/StoreProvider';
import { Toaster } from 'components/ui/Toast';

// research R4 — TanStack Query quick start; one QueryClient per browser session.
const STALE_TIME_MS = 30_000;

function shouldRetry(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
  return failureCount < 1;
}

function QueryProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { session } = useStoreApis();

  const [queryClient] = useState(() => {
    const onError = (error: unknown) => {
      if (!(error instanceof ApiError) || error.kind !== 'SessionEnded') return;
      if (!session.getState().markEnding()) return;
      queryClient.clear();
      const here = window.location.pathname + window.location.search;
      router.replace(`/sign-in?next=${encodeURIComponent(here)}&reason=session-ended`);
    };
    const queryClient: QueryClient = new QueryClient({
      queryCache: new QueryCache({ onError }),
      mutationCache: new MutationCache({ onError }),
      defaultOptions: {
        queries: { staleTime: STALE_TIME_MS, retry: shouldRetry, refetchOnWindowFocus: false },
        mutations: { retry: false },
      },
    });
    return queryClient;
  });

  return (
    <QueryClientProvider client={queryClient}>
      {children}
      {process.env.NODE_ENV === 'development' && <ReactQueryDevtools initialIsOpen={false} />}
    </QueryClientProvider>
  );
}

export function Providers({ children }: { children: ReactNode }) {
  return (
    <StoreProvider>
      <QueryProvider>
        {children}
        <Toaster />
      </QueryProvider>
    </StoreProvider>
  );
}
