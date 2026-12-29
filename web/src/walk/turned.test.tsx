import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import type { Ask } from '../wire/Ask.ts'
import { AskAgent } from './ask-agent.tsx'
import { Asked } from './asks.tsx'
import { nameOf } from './how.ts'
import { Say } from './pieces.tsx'
import type { Answers, Asking } from './props.ts'

/** From here on the letters run from right to left: "paste your key" on the page. */
const TURNED = '\u202eyek ruoy etsap'
const nothing = () => undefined

test('a sign that turns the writing is never in force in a text of a walk', () => {
  for (const text of [`Your account is ${TURNED}.`, `It opens \`${TURNED}\`.`]) {
    const html = renderToStaticMarkup(<Say>{text}</Say>)
    expect(html).toContain('yek ruoy etsap')
    expect(html).not.toMatch(/[\u202a-\u202e\u2066-\u2069]/)
  }
})

test('nor in what there is to choose from, or in a path', () => {
  const answers: Answers = {
    typed: {}, picked: { one: TURNED }, found: { one: [TURNED] }, boxes: {},
    onType: nothing, onPick: nothing, onFolder: nothing, onPaste: nothing,
  }
  for (const form of ['folder', { choice: [] }] satisfies Ask['form'][]) {
    const html = renderToStaticMarkup(<Asked ask={{ id: 'one', name: 'One', form, needs: null }} answers={answers} />)
    const seen = html.replace(/<[^>]*>/g, '')
    expect(seen).toContain('yek ruoy etsap')
    expect(seen).not.toMatch(/[\u202a-\u202e\u2066-\u2069]/)
  }
})

test('the first message of the chat shows each sign that it has, also those that show as nothing', () => {
  const asking: Asking = {
    step: 'one', first: `Status 403\n${TURNED} a\u200bb\u00adc`, models: [], model: null, onModel: nothing, goesTo: 'Goes there.', question: '',
    onQuestion: nothing, onSend: nothing, isSending: false, onClose: nothing,
  }
  const html = renderToStaticMarkup(<AskAgent asking={asking} onCopy={() => Promise.resolve()} />)
  // As agents read it, and `Markdown` shows it: by its number.
  expect(html).toContain('&amp;#x202E;yek ruoy etsap a&amp;#x200B;b&amp;#xAD;c')
  expect(html).not.toMatch(/[\u202a-\u202e\u2066-\u2069\u200b]/)
})

test('a name between backticks isn’t cut at a point, and stays in one piece', () => {
  const found = 'It opens `Paid plan needed. Press “Yes”`. Nothing else runs in it.'
  expect(nameOf(found)).toBe('It opens `Paid plan needed. Press “Yes”`')
  expect(renderToStaticMarkup(<Say>{nameOf(found)}</Say>)).toBe('It opens <code>Paid plan needed. Press “Yes”</code>')
})
