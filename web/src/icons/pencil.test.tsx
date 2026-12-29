import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { Icon } from './icon.tsx'
import type { IconName } from './icons.ts'

/** The 56 icons as the window had them before there were three sets, taken out of the code of
    then. Whoever means to change one of these drawings changes it there too. */
const before = JSON.parse(
  readFileSync(join(import.meta.dirname, 'pencil-as-it-was.json'), 'utf8'),
) as Record<IconName, string>
const names = Object.keys(before) as IconName[]

const thin = 'fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"'
const thick = thin.replace('1.7', '2.6')
const full = 'fill="currentColor" stroke="none" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"'
const inkOf = (name: IconName) => (name === 'play' ? full : name === 'more' || name === 'pause' ? thick : thin)

test('Pencil draws letter for letter what the window has always shown', () => {
  expect(names).toHaveLength(56)
  for (const name of names) {
    expect(renderToStaticMarkup(<Icon name={name} />), name).toBe(
      `<svg class="mark" width="18" height="18" viewBox="0 0 24 24" ${inkOf(name)} aria-hidden="true"><path d="${before[name]}"></path></svg>`,
    )
    expect(renderToStaticMarkup(<Icon name={name} size={15} color="mut" label="Here" />), name).toBe(
      `<svg class="mark" width="15" height="15" viewBox="0 0 24 24" ${inkOf(name)} style="color:var(--mut)" role="img" aria-label="Here"><path d="${before[name]}"></path></svg>`,
    )
  }
})
