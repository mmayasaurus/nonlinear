import { join } from 'node:path'
import { ESLint } from 'eslint'
import { expect, test } from 'vitest'

const web = join(import.meta.dirname, '..')

/** What `check` says about these lines, if they stood in this file. */
async function said(file: string, lines: string): Promise<string[]> {
  const [result] = await new ESLint({ cwd: web }).lintText(lines, { filePath: join(web, file) })
  return (result?.messages ?? []).filter(({ ruleId }) => ruleId?.startsWith('no-restricted-') === true).map(({ message }) => message)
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
]

test('nothing but the carrier can use the network', { timeout: 60_000 }, async () => {
  const lines = ways.map((way, i) => `export const way${String(i)} = () => ${way}`).join('\n')
  const refused = await said('src/store/words.ts', lines)
  expect(refused).toHaveLength(ways.length)
  for (const message of refused) expect(message).toContain('useStore()')
  expect(await said('src/store/carrier.ts', lines)).toEqual([])
})
