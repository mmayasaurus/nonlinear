import { expect, test } from 'vitest'
import { asksFor, fits, namesIn, piecesOf } from './pieces.ts'

const crew = ['agent-a', 'agent-ab', 'Agent', 'agent a', 'Zoë (2)', 'a.b*c']
/** Short to read: a name in «», an issue in ‹›. */
const shown = (text: string, names = crew) => piecesOf(text, names).map((one) => (one.is === 'name' ? `«${one.name}»` : one.is === 'issue' ? `‹${one.text}›` : one.text)).join('')

test('a name is one of those that were handed over, with an @ before it', () => {
  expect(shown('@agent-a have a look at TST-14, please')).toBe('«agent-a» have a look at ‹TST-14›, please')
  expect(shown('Hello @agent-a, @agent-ab and (@Agent).')).toBe('Hello «agent-a», «agent-ab» and («Agent»).')
  expect(shown('agent-a without the sign')).toBe('agent-a without the sign')
  expect(shown('@agent-c isn’t here')).toBe('@agent-c isn’t here')
  expect(shown('@agent-a', [])).toBe('@agent-a')
  expect(shown('@ and @@agent-a', ['', ' '])).toBe('@ and @@agent-a')
})

test('the longer of two names counts, and signs in a name are only signs', () => {
  expect(shown('@agent a is there, @agent b isn’t')).toBe('«agent a» is there, «Agent» b isn’t')
  expect(shown('@Zoë (2) and @a.b*c')).toBe('«Zoë (2)» and «a.b*c»')
  expect(shown('@Zoe\u0308 (2) and @ZOE\u0308 (2)')).toBe('«Zoë (2)» and «Zoë (2)»')
  expect(shown('@Zoë (2)', ['Zoe\u0308 (2)'])).toBe('«Zoe\u0308 (2)»')
  expect(shown('@e\u0302\u0323 and @ệ', ['e\u0323\u0302'])).toBe('«e\u0323\u0302» and «e\u0323\u0302»')
  expect(shown('@Zoe\u0308', ['Zoe'])).toBe('@Zoe\u0308')
  expect(shown('@Zoë\u0301', ['Zoë'])).toBe('@Zoë\u0301')
  expect(piecesOf('@Zoe\u0308 (2) hi', crew).map((one) => one.text).join('')).toBe('@Zoe\u0308 (2) hi')
  expect(shown('@aXbbc')).toBe('@aXbbc')
  expect(shown('@AGENT-A')).toBe('«agent-a»')
})

test('a part of another word is no name', () => {
  for (const text of ['me@agent-a', 'x/@agent-a', '@agent-a-2', '@agent-a.example', '@agent-a/plan', '@agent-abc', '@agent-a_b', 'https://b.example/@agent-a', '@agent-a@host', 'é@agent-a', '𝒳@agent-a']) {
    expect(shown(text, ['agent-a', 'agent-ab']), text).toBe(text)
  }
  // What ends a sentence isn't a part of it.
  for (const end of ['.', ',', '!', '?', ':', ')', '”', '’s', '-', '…', '\n', ' ', '']) {
    expect(shown(`@agent-a${end}`), end).toBe(`«agent-a»${end}`)
  }
})

test('letters that nobody sees, or that only look the same, make no name', () => {
  for (const text of ['@agent\u200b-a', '@\u200bagent-a', '@аgent-a', '@agent\u2010a', '＠agent-a']) expect(shown(text), JSON.stringify(text)).toBe(text)
})

test('an issue is a word of its own', () => {
  expect(shown('TST-14 (TST-9), feature/TST-3, TST-4-x, #TST-5, tst-6 and TST-0')).toBe('‹TST-14› (‹TST-9›), feature/TST-3, TST-4-x, #TST-5, tst-6 and TST-0')
  // In a name it is a part of the name.
  expect(shown('@Whoever has TST-14 and TST-15', ['Whoever has TST-14'])).toBe('«Whoever has TST-14» and ‹TST-15›')
})

test('the pieces are the whole text, whatever it is', () => {
  const bits = ['@', 'agent-a', 'agent-ab', ' ', 'TST-14', '-', '.', '\n', '🎉', 'ب', '<b>', '\u202e', 'é', 'Agent', '2']
  let seed = 7
  const next = (below: number) => (seed = (seed * 48271) % 2147483647) % below
  for (let i = 0; i < 3_000; i++) {
    const text = Array.from({ length: next(14) }, () => bits[next(bits.length)] ?? '').join('')
    const pieces = piecesOf(text, crew)
    expect(pieces.map((one) => one.text).join('')).toBe(text)
    for (const one of pieces) if (one.is === 'name') expect(crew).toContain(one.name)
  }
})

test('a long text of nothing but signs takes no time', () => {
  const began = performance.now()
  piecesOf('@'.repeat(100_000), crew)
  piecesOf('@agent-a'.repeat(20_000), crew)
  piecesOf('A-1'.repeat(30_000), crew)
  // Measured at a few milliseconds. A busy computer gets a hundred times as much.
  expect(performance.now() - began).toBeLessThan(3_000)
})

test('each name once, in the order of the text', () => {
  expect(namesIn('@agent-ab @agent-a and @agent-ab again', crew)).toEqual(['agent-ab', 'agent-a'])
})

test('what is typed behind an @ asks for a name', () => {
  const at = (text: string) => asksFor(text.replace('|', ''), text.indexOf('|'))
  expect(at('@|')).toEqual({ at: 0, typed: '' })
  expect(at('look, @ag|')).toEqual({ at: 6, typed: 'ag' })
  expect(at('@agent a| and more')).toEqual({ at: 0, typed: 'agent a' })
  expect(at('(@ag|)')).toEqual({ at: 1, typed: 'ag' })
  for (const text of ['me@ho|', '@ag|ent', '@one\ntwo|', 'nothing|', '|@agent', `@${'x'.repeat(101)}|`, `@${'🎉'.repeat(101)}|`]) expect(at(text), text).toBeNull()
  expect(at(`@${'🎉'.repeat(100)}|`)).toEqual({ at: 0, typed: '🎉'.repeat(100) })
})

test('a name fits by its beginning, or by that of one of its words', () => {
  for (const typed of ['', 'a', 'AG', 'agent-', 'b']) expect(fits('agent-b', typed), typed).toBe(true)
  for (const typed of ['gent', 'agent-b ', 'x']) expect(fits('agent-b', typed), typed).toBe(false)
  expect(fits('Zoë', 'zoe')).toBe(true)
})
