import { expect, test } from 'vitest'
import { inMode } from './mode.ts'

test('a screen goes by the mode that was chosen for it', () => {
  const css = '@media (PREFERS-color-scheme: Dark) and (width > 9px){a{color:red}}'
  expect(inMode(css, 'dark')).toContain('(min-width: 0px) and')
  expect(inMode(css, 'light')).toContain('(max-width: 0px) and')
})
