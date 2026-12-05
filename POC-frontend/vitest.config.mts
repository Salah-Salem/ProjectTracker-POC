import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tsconfigPaths from 'vite-tsconfig-paths';

export default defineConfig({
  plugins: [tsconfigPaths(), react()],
  test: {
    environment: 'jsdom',
    environmentOptions: { jsdom: { url: 'http://localhost:3000/' } },
    env: { PT_API_BASE_URL: 'http://api.test:5112' },
    setupFiles: ['tests/setup.ts'],
    include: ['tests/unit/**/*.test.{ts,tsx}', 'tests/flows/**/*.test.{ts,tsx}'],
    css: false,
    restoreMocks: true,
    server: { deps: { inline: ['next-intl'] } },
  },
});
