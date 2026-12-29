import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import type { Ask } from '../wire/Ask.ts'
import { Asked } from './asks.tsx'
import type { Answers, Box } from './props.ts'

const MARKER = 'marker-7f3a9c'
const nothing = () => undefined
const secret: Ask = { id: 'key', name: 'One-time key', form: 'secret', needs: null }

/** As if somebody had handed the secret on by mistake, in every place that a text can go. */
const careless = (box: Box): Answers => ({
  typed: { key: MARKER }, picked: { key: MARKER }, found: { key: [MARKER] }, boxes: { key: box },
  onType: nothing, onPick: nothing, onFolder: nothing, onPaste: nothing,
})

test('a secret that was handed to the page by mistake still doesn’t show, and has no field', () => {
  for (const box of ['empty', 'pasted', 'cleared', 'gone'] as const) {
    const html = renderToStaticMarkup(<Asked ask={secret} answers={careless(box)} />)
    expect(html).toContain('One-time key')
    expect(html).not.toContain(MARKER)
    expect(html).not.toMatch(/<(input|textarea|select)|contenteditable/)
  }
  // The same words in a line do show, so the test looks in the right place.
  expect(renderToStaticMarkup(<Asked ask={{ ...secret, form: 'line' }} answers={careless('empty')} />)).toContain(MARKER)
})

test('all that can be said about a secret is one of four words', () => {
  // @ts-expect-error A text is none of them.
  const box: Box = MARKER
  const html = () => renderToStaticMarkup(<Asked ask={secret} answers={careless(box)} />)
  expect(html).toThrow()
})
