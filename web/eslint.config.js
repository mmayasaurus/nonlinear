import js from '@eslint/js'
import { defineConfig, globalIgnores } from 'eslint/config'
import reactHooks from 'eslint-plugin-react-hooks'
import tseslint from 'typescript-eslint'

export default defineConfig(
  globalIgnores(['dist/', 'test-results/', 'playwright-report/']),
  { linterOptions: { reportUnusedDisableDirectives: 'error' } },
  {
    files: ['**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}'],
    extends: [js.configs.recommended, tseslint.configs.strictTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      // Every promise says what happens when it fails. `void` in front doesn't.
      '@typescript-eslint/no-floating-promises': ['error', { ignoreVoid: false }],
      // TypeScript looks for unknown names, in JavaScript too, and knows the browser's.
      'no-undef': 'off',
    },
  },
  {
    // The page itself: no printing left behind, and React's own rules.
    files: ['src/**'],
    extends: [reactHooks.configs.flat.recommended],
    rules: { 'no-console': 'error' },
  },
)
