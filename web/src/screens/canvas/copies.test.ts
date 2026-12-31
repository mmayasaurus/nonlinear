import { expect, test } from 'vitest'
import { anew } from './copies.ts'
import type { Shape } from './sync.ts'

const shape = (id: string, more: object = {}) => ({ id, type: 'rectangle', version: 3, versionNonce: 1, isDeleted: false, index: 'a1', x: 10, y: 20, ...more }) as unknown as Shape

test('a drawing that comes back takes the place of nothing, and what belongs together stays together', () => {
  const drawn = [
    shape('screen', { type: 'frame' }),
    shape('box', { frameId: 'screen', groupIds: ['g'], boundElements: [{ id: 'words', type: 'text' }, { id: 'arrow', type: 'arrow' }] }),
    shape('words', { type: 'text', containerId: 'box', groupIds: ['g'] }),
    shape('arrow', { type: 'arrow', startBinding: { elementId: 'box', gap: 4 }, endBinding: { elementId: 'elsewhere', gap: 4 } }),
  ]
  const [screen, box, words, arrow] = anew(drawn, { x: 5, y: -5 }, false)
  const ids = [screen, box, words, arrow].map((one) => one?.['id'])
  expect(new Set([...ids, ...drawn.map(({ id }) => id)]).size).toBe(8)
  expect(box).toMatchObject({ frameId: screen?.['id'], x: 15, y: 15, boundElements: [{ id: words?.['id'] }, { id: arrow?.['id'] }] })
  expect(words).toMatchObject({ containerId: box?.['id'], groupIds: box?.['groupIds'] })
  // An ID from another drawing can be that of something else here.
  expect(arrow).toMatchObject({ startBinding: { elementId: box?.['id'], gap: 4 }, endBinding: null })
  // A copy on the same canvas still belongs to what isn't copied.
  expect(anew(drawn.slice(1, 2), { x: 0, y: 0 }, true)[0]).toMatchObject({ frameId: 'screen', boundElements: [] })
})
