import js from '@eslint/js';
import globals from 'globals';
import tseslint from '@typescript-eslint/eslint-plugin';
import tsparser from '@typescript-eslint/parser';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';

export default [
  { ignores: ['dist', 'coverage', 'node_modules'] },
  js.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      parser: tsparser,
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser },
    },
    plugins: {
      '@typescript-eslint': tseslint,
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...tseslint.configs.recommended.rules,
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true },
      ],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      // MUI 9 no longer resolves theme paths in the `color` prop, and neither TypeScript nor
      // the console says so: the text just falls back to the default colour.
      'no-restricted-syntax': [
        'error',
        {
          selector: "JSXAttribute[name.name='color'] Literal[value=/^text\\./]",
          message:
            'MUI ignores this value. Use color="textSecondary" or sx={{ color: \'text.secondary\' }}.',
        },
        {
          selector: "JSXAttribute[name.name='type'] Literal[value='number']",
          message:
            'The browser changes or drops what it cannot read, without an error. Use NumberField.',
        },
      ],
    },
  },
  {
    // The route table exports a router object, not components; its lazy() page bindings are
    // module-private. eslint-plugin-react-refresh 0.5 started reporting such locals — but this
    // module is never fast-refreshed in isolation (edits trigger a full reload either way).
    files: ['src/router/router.tsx'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },
  {
    files: [
      '**/*.{test,spec}.{ts,tsx}',
      'src/setupTests.ts',
      'src/test/**/*.{ts,tsx}',
    ],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    // Test files + test utils export helpers/fixtures, not just components.
    rules: { 'react-refresh/only-export-components': 'off' },
  },
];
