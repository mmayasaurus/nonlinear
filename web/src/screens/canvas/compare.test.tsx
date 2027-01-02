import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import type { CanvasRow } from '../../wire/CanvasRow.ts'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import { Compare, type Comparing } from './compare.tsx'
import { pickedSaid } from './versions.ts'

const row: CanvasRow = {
  id: 7, of: { issue: 'TST-1' }, title: 'Sign in', change: 4, at: 0, who: [], things: 1, picked_issue: null, project: 1, links: [],
  picked: { thing: 1, name: 'Big', why: 'Hard to get wrong.', kept: { change: 2, version: 1, size: [390, 800], dark: false } },
  picked_now: { changed: true, gone: false, version: 2 },
}
const thing: CanvasThing = { id: 'a', n: 1, name: 'Big', body: { type: 'frame' }, whole: true, by: 'agent-a', change: 4, gone: false, screen: { html: 2, version: 2, by: 'agent-a', waits_for: null } }
const never = () => new Promise<never>(() => undefined)
const nothing = () => undefined
const show = (comparing: Comparing) => renderToStaticMarkup(
  <Compare {...{ comparing, canvas: row, things: [thing] }} parent={undefined} changes={[]} change={4} screens={new Map()} customOf={nothing} look={null}
    drafting={{ drafts: {}, write: nothing, putAway: nothing, throwAway: nothing }} getScreen={never} getCanvas={never} getPicture={never}
    onCompare={nothing} onPick={nothing} onRestore={never} onBringBack={never} onMark={nothing} onClose={nothing} returnTo={() => null} off={undefined} readOnly={undefined} />)

test('a pick never goes along with a newer version, and an old one doesn’t guess its version', () => {
  expect(pickedSaid(true, row)).toBe(', version 1 picked')
  expect(pickedSaid(true, { ...row, picked_now: { changed: false, gone: false, version: 1 } })).toBe(', picked')
  expect(pickedSaid(true, { ...row, picked: { thing: 1, name: 'Big', why: '' } })).toBe(', picked, version unknown')
  expect(pickedSaid(false, row)).toBe('')
  const both = show({ what: 'screens', from: { thing: 1, version: 1, asPicked: true }, to: { thing: 1, version: 2 } })
  expect(both).toContain('Changed since you picked it')
  expect(both).toContain('You picked version 1: Hard to get wrong.')
  expect(show({ what: 'canvas', from: 3, to: null, said: { who: 'agent-a', text: 'Both are taller.' } })).toContain('Both are taller.')
})
