import js from '@eslint/js'
import { defineConfig, globalIgnores } from 'eslint/config'
import reactHooks from 'eslint-plugin-react-hooks'
import tseslint from 'typescript-eslint'
import { colors } from './src/theme/palettes.ts'

// Colors and fonts are named by their job, see src/theme/. stylelint sees to that in style
// sheets, and this in what a component says itself.
const isColor = String.raw`/#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})\b|\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/i`
const byJob = String.raw`/^(var\(--|color-mix\(|(none|inherit|transparent|currentColor|${colors.join('|')})$)/`
const styled =
  '/^(color|background|backgroundColor|border|borderColor|boxShadow|fill|font|fontFamily|outline|outlineColor|stroke|textDecorationColor)$/'
const message = 'Name a color or a font by its job, such as var(--ink). See src/theme/.'
const noColorOrFont = [
  { selector: `Literal[value=${isColor}]`, message },
  { selector: `TemplateElement[value.raw=${isColor}]`, message },
  { selector: `Property[key.name=${styled}] > Literal:not([value=${byJob}])`, message },
  { selector: `JSXAttribute[name.name=/^(fill|stroke)$/] > Literal:not([value=${byJob}])`, message },
]

export default defineConfig(
  globalIgnores(['dist/', 'test-results/', 'playwright-report/']),
  { linterOptions: { reportUnusedDisableDirectives: 'error' } },
  {
    files: ['**/*.{ts,tsx,js}'],
    extends: [js.configs.recommended, tseslint.configs.strictTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    // Every promise says what happens when it fails. `void` in front doesn't.
    rules: { '@typescript-eslint/no-floating-promises': ['error', { ignoreVoid: false }] },
  },
  {
    // The page itself: no printing left behind, and React's own rules.
    files: ['src/**'],
    extends: [reactHooks.configs.flat.recommended],
    rules: { 'no-console': 'error', 'no-restricted-syntax': ['error', ...noColorOrFont] },
  },
  {
    // Where the names get their colors and fonts. And a portrait is a picture, with colors
    // of its own in every theme.
    files: ['src/theme/**', 'src/icons/portraits.tsx', 'src/**/*.test.{ts,tsx}'],
    rules: { 'no-restricted-syntax': 'off' },
  },
)
