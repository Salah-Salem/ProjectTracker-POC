import '@testing-library/jest-dom/vitest';
import { afterAll, afterEach, beforeAll, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import { server } from './msw/server';
import { resetState } from './msw/handlers';

vi.mock('next/navigation', async () => (await import('./navigation')).navigationMock);
// No WebSocket server under jsdom: the app's real-time code runs on a controllable fake (tests/signalr.ts).
vi.mock('@microsoft/signalr', async () => await import('./signalr'));

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
  resetState();
  if (typeof window === 'undefined') return; // node-environment tests (BFF)
  window.localStorage.clear();
  document.cookie = 'pt_locale=; Max-Age=0; Path=/';
  document.documentElement.removeAttribute('dir');
  document.documentElement.removeAttribute('lang');
});
afterAll(() => server.close());
