import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { withoutOthers } from './canvas-parts.ts'

test('nothing of the canvas names an address of somebody else', () => {
  const from = join(import.meta.dirname, '../node_modules/@excalidraw/excalidraw/dist/prod')
  const files = readdirSync(from, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.js') && !name.startsWith('locales'))
  expect(files.length).toBeGreaterThan(5)
  const all = files.map((name) => withoutOthers(`/dist/prod/${name}`, readFileSync(join(from, name), 'utf8'))).join('\n')
  const named = [...all.matchAll(/(?:https?|wss?):\/\/[^\s"'`)]+/g)].map(([address]) => address)
  expect([...new Set(named)].filter((address) => !/^http:\/\/www\.w3\.org\//.test(address))).toEqual(['https://${t.replace(/^https?:\\/\\//,'])
  // Without `https` in front, too.
  expect(all.match(/.{20}(?:esm\.sh|excalidraw\.com|cloudfunctions\.net|firebase\w*\.com|appspot\.com)/g) ?? []).toEqual([])
})
