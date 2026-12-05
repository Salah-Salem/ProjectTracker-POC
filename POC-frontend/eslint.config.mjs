import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

// Physical left/right Tailwind classes break the Arabic (RTL) layout; use logical ones instead
// (research R16): ml/mr → ms/me, pl/pr → ps/pe, left/right → start/end, text-left/right →
// text-start/end, rounded-l/r → rounded-s/e, border-l/r → border-s/e.
// An optional variant prefix (md:, dark:, hover:, …) and a negative sign are allowed before the class.
const PHYSICAL =
  '(^|[\\s:!])-?(m[lr]-|p[lr]-|left-|right-|text-(left|right)(\\s|$)|rounded-([lr]|[tb][lr])(-|\\s|$)|border-[lr](-|\\s|$)|space-x-reverse)';
const message =
  'Use logical Tailwind classes (ms/me, ps/pe, start/end, text-start/end, rounded-s/e, border-s/e) so the layout mirrors in Arabic (research R16).';

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      'react/no-unescaped-entities': ['error', { forbid: ['>', '}'] }],
      // Destructuring a prop just to keep it out of `...rest` is intentional.
      '@typescript-eslint/no-unused-vars': ['warn', { ignoreRestSiblings: true }],
      '@typescript-eslint/no-explicit-any': 'error',
      'no-restricted-syntax': [
        'error',
        {
          selector: `JSXAttribute[name.name='className'] Literal[value=/${PHYSICAL}/]`,
          message,
        },
        {
          selector: `JSXAttribute[name.name='className'] TemplateElement[value.raw=/${PHYSICAL}/]`,
          message,
        },
      ],
    },
  },
  {
    // Tooling config files are CommonJS.
    files: ['*.config.js'],
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  globalIgnores([
    '.next/**',
    'out/**',
    'build/**',
    'next-env.d.ts',
    'src/lib/api/schema.d.ts',
    'test-results/**',
    'playwright-report/**',
  ]),
]);
