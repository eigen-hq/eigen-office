import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/** Across features only the public API (`@/features/<f>`, its `index.ts`) may be imported. */
const DEEP_FEATURE_IMPORT = {
  group: ['@/features/*/**'],
  message: 'Import another feature only via its public API: `@/features/<feature>` (index.ts).',
};
/** `app/` is wiring only; nothing below it may depend on it. */
const APP_IMPORT = {
  group: ['@/app', '@/app/**'],
  message: '`app/` is wiring only – move what you need to lib/, components/, hooks/ or shell/.',
};

export default tseslint.config(
  {
    ignores: [
      '**/dist',
      '**/.astro',
      '**/node_modules',
      '**/.data',
      'e2e/.results',
      'e2e/.report',
      'e2e/.shots',
      'apps/api/drizzle',
      'figma-scripts',
      // The desktop app's stage: a copy of the API and the built web app.
      'desktop/build',
      'desktop/generated',
      '.claude',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
      eqeqeq: ['error', 'smart'],
      'no-console': ['warn', { allow: ['warn', 'error', 'info'] }],
    },
  },
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      // Route modules export `Component` by React Router convention.
      'react-refresh/only-export-components': ['warn', { allowExportNames: ['Component'] }],
    },
  },
  // The service worker: a plain script of its own, run by the browser beside the app.
  {
    files: ['apps/web/public/sw.js'],
    languageOptions: { globals: globals.serviceworker },
  },
  // The theme set before the first paint: a plain browser script of its own.
  {
    files: ['apps/web/public/theme-init.js'],
    languageOptions: { globals: globals.browser },
  },
  // Import boundaries of the web app (apps/web/design-system.md §11).
  {
    files: ['apps/web/src/features/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [DEEP_FEATURE_IMPORT, APP_IMPORT] }],
    },
  },
  {
    files: ['apps/web/src/app/**/*.{ts,tsx}'],
    // The router imports the route pages directly, so each keeps its own lazy chunk.
    ignores: ['apps/web/src/app/router.tsx'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [DEEP_FEATURE_IMPORT] }],
    },
  },
  {
    files: ['apps/web/src/shell/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [DEEP_FEATURE_IMPORT, APP_IMPORT] }],
    },
  },
  {
    files: [
      'apps/web/src/components/**/*.{ts,tsx}',
      'apps/web/src/hooks/**/*.{ts,tsx}',
      'apps/web/src/lib/**/*.{ts,tsx}',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            APP_IMPORT,
            {
              group: ['@/features', '@/features/**', '@/shell', '@/shell/**'],
              message:
                'components/, hooks/ and lib/ are app-wide building blocks and never import features or the shell.',
            },
          ],
        },
      ],
    },
  },
  // A menu by a right click opens held on touch too: only `useRowMenu` has both (CLAUDE.md).
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    ignores: ['apps/web/src/hooks/use-row-menu.ts', 'apps/web/src/components/ui/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...[
          "JSXAttribute[name.name='onContextMenu']",
          "ObjectExpression > Property[key.name='onContextMenu']",
          "CallExpression[callee.property.name='addEventListener'][arguments.0.value='contextmenu']",
          "ImportSpecifier[imported.name='ContextMenuTrigger']",
          "ImportSpecifier[imported.name='useLongPress']",
        ].map((selector) => ({
          selector,
          message:
            'A right click alone leaves touch without the menu: spread what `useRowMenu` / `useRowMenus` (`@/hooks/use-row-menu`) returns – right click, Shift+F10 and holding a finger in one.',
        })),
      ],
    },
  },
  {
    files: ['apps/api/**/*.ts', 'packages/**/*.ts', '*.config.{js,ts}'],
    languageOptions: { globals: globals.node },
  },
  // Desktop app: Electron's main process and its build scripts run on Node.
  {
    files: ['desktop/**/*.mjs'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['desktop/**/*.cjs'],
    languageOptions: { globals: globals.node, sourceType: 'commonjs' },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  // Playwright: Node, plus the browser inside `page.evaluate`.
  {
    files: ['e2e/**/*.ts'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
);
