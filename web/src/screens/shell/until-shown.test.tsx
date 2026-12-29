import { useState } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { useUntilShown } from './until-shown.ts'

test('a change waiting to be shown in the history or trash has no place in a backup', () => {
  function Screen() {
    const [data, setData] = useState(0)
    const { done, note, has } = useUntilShown<string>(1, data)
    if (data === 0) {
      note('first', 5)
      expect(has((one) => one === 'first')).toBe(true)
      setData(1)
    } else {
      expect(done).toEqual([])
      expect(has((one) => one === 'first')).toBe(false)
    }
    return null
  }
  renderToStaticMarkup(<Screen />)
})

for (const next of [undefined, 3]) {
  test(`an undo already shown stays over when a different history is asked for at ${String(next)}`, () => {
    function History() {
      const [step, setStep] = useState(0)
      const { done, note, has } = useUntilShown<string>([4, 5, next][step], 0)
      if (step === 0) {
        note('first', 5)
        note('second', 6)
        expect(has((one) => one === 'second')).toBe(true)
      } else if (step === 1) {
        expect(done).toEqual(['second'])
        note('third', 7)
      } else {
        expect(done).toEqual(['second', 'third'])
        expect(has((one) => one === 'first')).toBe(false)
        return null
      }
      setStep(step + 1)
      return null
    }
    renderToStaticMarkup(<History />)
  })
}
