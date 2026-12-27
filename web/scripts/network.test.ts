import { join } from 'node:path'
import { ESLint } from 'eslint'
import { expect, test } from 'vitest'

const web = join(import.meta.dirname, '..')

/** What `check` says about these lines, if they stood in this file: for each line that it
    refuses, why. One line can be refused for two reasons, and the first one is given. */
async function said(file: string, lines: string): Promise<string[]> {
  const [result] = await new ESLint({ cwd: web }).lintText(lines, { filePath: join(web, file) })
  const refused = (result?.messages ?? []).filter(({ ruleId }) => ruleId?.startsWith('no-restricted-') === true)
  return [...new Map(refused.reverse().map(({ line, message }) => [line, message])).values()]
}

const ways = [
  "fetch('/v1/call')",
  "window.fetch('/v1/call')",
  "globalThis.fetch('/v1/call')",
  "new EventSource('/v1/changes')",
  'new XMLHttpRequest()',
  "new WebSocket('ws://127.0.0.1')",
  "new window.WebSocket('ws://127.0.0.1')",
  "navigator.sendBeacon('/v1/call')",
  // Through another window of the same page, and in a program beside it.
  "parent.fetch('/v1/call')",
  "top?.fetch('/v1/call')",
  "document.defaultView?.fetch('/v1/call')",
  "window.parent.fetch('/v1/call')",
  "new Worker('/assets/other.js')",
  "new SharedWorker('/assets/other.js')",
  "new window.Worker('/assets/other.js')",
]

/** Where a browser keeps things. Nothing of the owner's is kept there. */
const places = [
  "localStorage.setItem('a', 'b')",
  "window.localStorage.getItem('a')",
  "sessionStorage.setItem('a', 'b')",
  "globalThis.sessionStorage.getItem('a')",
  "indexedDB.open('a')",
  "window.indexedDB.open('a')",
  "caches.open('a')",
  'document.cookie',
]

test('nothing but the carrier can use the network', { timeout: 60_000 }, async () => {
  const lines = ways.map((way, i) => `export const way${String(i)} = () => ${way}`).join('\n')
  const refused = await said('src/store/words.ts', lines)
  expect(refused).toHaveLength(ways.length)
  for (const message of refused) expect(message).toContain('useStore()')
  expect(await said('src/store/carrier.ts', lines)).toEqual([])
})

test('nothing is kept in the browser, not by the carrier either', { timeout: 60_000 }, async () => {
  const lines = places.map((place, i) => `export const place${String(i)} = () => ${place}`).join('\n')
  for (const file of ['src/store/words.ts', 'src/store/carrier.ts']) {
    const refused = await said(file, lines)
    expect(refused, file).toHaveLength(places.length)
    for (const message of refused) expect(message).toContain('usePref')
  }
})
