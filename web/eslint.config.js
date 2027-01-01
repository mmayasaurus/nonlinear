import js from '@eslint/js'
import { defineConfig, globalIgnores } from 'eslint/config'
import reactHooks from 'eslint-plugin-react-hooks'
import tseslint from 'typescript-eslint'
import { colors } from './src/theme/palettes.ts'

// Colors and fonts are named by their job, see src/theme/. stylelint sees to that in style
// sheets, and this in what a component says itself.
const isColor = String.raw`/#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})\b|\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/i`
const byJob = String.raw`/^(var\(--|color-mix\(|(none|inherit|transparent|currentColor|${colors.join('|')})$|.*var\(--)/`
const styled =
  '/^(color|background|backgroundColor|border|borderColor|boxShadow|fill|font|fontFamily|outline|outlineColor|stroke|textDecorationColor)$/'
const message = 'Name a color or a font by its job, such as var(--ink). See src/theme/.'
const noColorOrFont = [
  { selector: `Literal[value=${isColor}]`, message },
  { selector: `TemplateElement[value.raw=${isColor}]`, message },
  { selector: `Property[key.name=${styled}] > Literal:not([value=${byJob}])`, message },
  { selector: `JSXAttribute[name.name=/^(fill|stroke)$/] > Literal:not([value=${byJob}])`, message },
]

// WebKit's Tab passes by plain links and buttons, unless a setting of the Mac says
// otherwise. Those of React Aria are always reached.
const plain = {
  selector: 'JSXOpeningElement[name.name=/^(a|button|input|textarea|select)$/]',
  message: 'Use a part from src/parts/, or one of React Aria. Tab passes by a plain one.',
}

// WebKit takes seconds for a few hundred titles of odd letters, and anybody can write a title.
const inWords = String.raw`:not([openingElement.name.name=/^(Words|Found|Title)$/])`
const bareTitle = {
  selector: `:matches(JSXElement${inWords}, JSXFragment) > JSXExpressionContainer > :matches(Identifier[name=title], MemberExpression[property.name=title], ChainExpression[expression.property.name=title])`,
  message: 'Show a title in <Title>, from src/parts/title.tsx, or in <Words> or <Found>.',
}

// Everything goes to the server and comes from it through one object, which is also the only
// one that has the key. The phone gets another one later, and every screen stays as it is.
const network = ['fetch', 'EventSource', 'XMLHttpRequest', 'WebSocket', 'WebTransport', 'Worker', 'SharedWorker']
/** Other ways to the same things: another window of the page, and all that a window is called. */
const windows = ['window', 'globalThis', 'self', 'parent', 'top', 'frames', 'opener']
const throughTheCarrier = 'Ask through the store: useStore() from src/store/hooks.tsx. See AGENTS.md.'
// Nothing of the owner's is kept in the browser: it is another one on the phone, and WebKit
// clears it when it likes.
const storage = ['localStorage', 'sessionStorage', 'indexedDB', 'caches', 'cookieStore']
const inTheDatabase = 'Nothing is kept in the browser. A choice goes into usePref and a text into useDrafts, from src/store/hooks.tsx. See AGENTS.md.'
const noStorage = {
  globals: storage.map((name) => ({ name, message: inTheDatabase })),
  properties: [
    ...storage.flatMap((property) => windows.map((object) => ({ object, property, message: inTheDatabase }))),
    { object: 'document', property: 'cookie', message: inTheDatabase },
  ],
}
/** @type {import('eslint').Linter.RulesRecord} */
const onlyNoStorage = {
  'no-restricted-globals': ['error', ...noStorage.globals],
  'no-restricted-properties': ['error', ...noStorage.properties],
}
/** @param {string[]} names @returns {import('eslint').Linter.RulesRecord} */
const noneOf = (names) => ({
  'no-restricted-globals': [
    'error',
    ...names.map((name) => ({ name, message: throughTheCarrier })),
    // The window above this one, which has the same things.
    ...['parent', 'top', 'frames', 'opener'].map((name) => ({ name, message: throughTheCarrier })),
    ...noStorage.globals,
  ],
  'no-restricted-properties': [
    'error',
    ...network.flatMap((property) => windows.map((object) => ({ object, property, message: throughTheCarrier }))),
    ...['parent', 'top', 'frames', 'opener'].flatMap((property) =>
      ['window', 'globalThis', 'self'].map((object) => ({ object, property, message: throughTheCarrier })),
    ),
    { object: 'document', property: 'defaultView', message: throughTheCarrier },
    { object: 'navigator', property: 'serviceWorker', message: throughTheCarrier },
    { property: 'sendBeacon', message: throughTheCarrier },
    ...noStorage.properties,
  ],
})
const noNetwork = noneOf(network)

// A text shows what it asked the window about: the title of an issue, for one. All of that is
// asked in one place and counted there, so that no text can show much more than was written.
const askedWhileDrawn = {
  selector: 'CallExpression[callee.name=useLinks]:not(FunctionDeclaration[id.name=useKnown] CallExpression)',
  message: 'A part of a text asks the window nothing while it is drawn. Ask in useKnown, where it is counted, or take useOpenLink.',
}

// So a part shows nothing that it is given without it, not even a label: a field can have a
// name that somebody gave it. `MenuItem` puts its own words into it.
const bareText = {
  selector: String.raw`JSXElement:not([openingElement.name.name=/^(Words|AnyWords|Found|MenuItem)$/]) > JSXExpressionContainer > Identifier[name=/^(about|actions|answers|below|end|error|foot|head|hint|key|keys|label|lead|name|note|off|pick|right|sub|text)$/]`,
  message: 'Show it in <AnyWords>, from src/parts/any-words.tsx, and put the place into src/gallery/any-parts.tsx.',
}

export default defineConfig(
  globalIgnores(['dist/', 'dist-phone/', 'no-mermaid/', 'test-results/', 'playwright-report/']),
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
    rules: { 'no-console': 'error', 'no-restricted-syntax': ['error', ...noColorOrFont, plain, bareTitle] },
  },
  {
    files: ['src/**'],
    ignores: ['src/store/carrier.ts', 'src/**/*.test.{ts,tsx}'],
    rules: noNetwork,
  },
  {
    files: ['src/store/carrier.ts'],
    rules: onlyNoStorage,
  },
  {
    // The map and long page counts run in local workers so that typing never waits for them.
    // Only these hooks start them. What runs in there keeps to the rules above.
    files: ['src/screens/map/use-map.ts', 'src/screens/docs/use-count.ts'],
    rules: noneOf(network.filter((name) => name !== 'Worker')),
  },
  {
    // One file knows the router, so that another one can take its place without any screen
    // noticing. What a screen needs of an address it gets from that file.
    files: ['src/**'],
    ignores: ['src/screens/shell/router.tsx'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [{ name: 'react-router', message: 'Take what you need of an address from src/screens/shell/router.tsx. See AGENTS.md.' }],
          patterns: [{ group: ['react-router/*'], message: 'Take what you need of an address from src/screens/shell/router.tsx. See AGENTS.md.' }],
        },
      ],
    },
  },
  {
    files: ['src/parts/**', 'src/icons/**'],
    // One says only words of ours, and the other sees to its texts by itself.
    ignores: ['src/parts/day-pick.tsx', 'src/parts/markdown.tsx'],
    rules: { 'no-restricted-syntax': ['error', ...noColorOrFont, plain, bareTitle, bareText] },
  },
  {
    files: ['src/parts/markdown.tsx'],
    rules: { 'no-restricted-syntax': ['error', ...noColorOrFont, plain, bareTitle, askedWhileDrawn] },
  },
  {
    files: ['src/gallery/**'],
    rules: { 'no-restricted-syntax': ['error', ...noColorOrFont, bareTitle] },
  },
  {
    // Where the names get their colors and fonts. And a portrait is a picture, with colors
    // of its own in every theme.
    files: ['src/theme/**', 'src/icons/portraits.tsx', 'src/**/*.test.{ts,tsx}'],
    rules: { 'no-restricted-syntax': 'off' },
  },
)
