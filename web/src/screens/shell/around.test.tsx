import { useState } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { Around, useKept } from './around.ts'
import { placeOf } from './places.ts'

for (const [next, instead, wanted] of [
  ['list', false, 'TST-3'],
  ['new', false, 'nothing'],
  ['replacement', true, 'TST-2'],
] as const) {
  test(`the same screen reads the marked line of each visit: ${next}`, () => {
    const around = { entry: 'board', instead: false, takeKeys: () => () => undefined, isBuilt: () => true, team: undefined }
    placeOf('board').own.set('marked', 'TST-2')
    placeOf('list').own.set('marked', 'TST-3')
    function Screen() {
      const [first, setFirst] = useState(true)
      const [marked] = useKept('marked', 'nothing')
      if (first) {
        expect(marked).toBe('TST-2')
        // Draw this same screen again, before the window moves a replaced entry.
        around.entry = next
        around.instead = instead
        setFirst(false)
      }
      return marked
    }
    expect(renderToStaticMarkup(<Around value={around}><Screen /></Around>)).toBe(wanted)
  })
}
