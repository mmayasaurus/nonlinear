import { useState } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { useFirstName } from './at-message.tsx'

test('a chapter that another window renamed is refused once, and then its name was seen', () => {
  const sent: string[] = []
  function Editor() {
    const [step, setStep] = useState(0)
    // It was called “One” when the editor opened. Another window names it “Two”.
    const { was, seen } = useFirstName(step === 0 ? 'One' : 'Two', undefined, step === 2)
    if (step > 0 && step < 4) sent.push(was)
    if (step === 2) seen()
    if (step < 4) setStep(step + 1)
    return null
  }
  renderToStaticMarkup(<Editor />)
  expect(sent).toEqual(['One', 'Two', 'Two'])
})
