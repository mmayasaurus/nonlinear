/** @type {import('stylelint').Config} */
export default {
  // Where the names of our colors and fonts are.
  referenceFiles: ['src/theme/*.css'],
  reportNeedlessDisables: true,
  reportDescriptionlessDisables: true,
  rules: {
    // Colors and fonts are named by their job. Only src/theme/ says which ones they are.
    'color-no-hex': true,
    'color-named': 'never',
    'function-disallowed-list': [
      ['rgb', 'rgba', 'hsl', 'hsla', 'hwb', 'lab', 'lch', 'oklab', 'oklch', 'color'],
      { message: 'Name a color by its job, such as var(--ink). See src/theme/themes.css.' },
    ],
    'declaration-property-value-allowed-list': [
      { 'font-family': ['inherit', '/^var\\(--font-[a-z]+\\)$/'], font: ['inherit'] },
      { message: 'Name a font by its job, such as var(--font-app). See src/theme/fonts.css.' },
    ],
    'no-unknown-custom-properties': true,

    // Slips.
    'block-no-empty': true,
    'declaration-block-no-duplicate-properties': true,
    'declaration-property-value-no-unknown': true,
    'no-duplicate-selectors': true,
    'property-no-unknown': true,
    'selector-pseudo-class-no-unknown': true,
    'selector-pseudo-element-no-unknown': true,
    'unit-no-unknown': true,
  },
  overrides: [
    {
      files: ['src/theme/themes.css'],
      rules: { 'color-no-hex': null, 'function-disallowed-list': null },
    },
    {
      files: ['src/theme/fonts.css'],
      rules: { 'declaration-property-value-allowed-list': null },
    },
  ],
}
