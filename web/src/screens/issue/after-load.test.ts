import { expect, test } from 'vitest'
import { hasWords } from './after-load.ts'

const at = 1_000_000
const comment = (id: number, body: string, more: object = {}) => ({ id, author: 'owner', kind: 'comment', body, outside: false, at, attachment: null, gone_file: null, ...more })
const line = (id: number, text: string, proof: string | null = null) => ({ id, text, met_at: proof === null ? null : at, proof, by: null, attachment: null, gone_file: null })
const issue = {
  title: 'Dye it twice',
  description: 'With indigo.\n',
  comments: [comment(1, 'It smells.'), comment(2, 'An old one.', { at: at - 60_000 }), comment(3, 'By an agent.', { author: 'agent-a' })],
  done_means: [line(4, 'It is blue'), line(5, 'It is dry', 'I felt it.')],
  asks: [{ id: 6, answer: 'Dark' }, { id: 7, answer: null }] as never,
}
const has = (place: string, words: string) => hasWords(issue, { place, words, at })

test('words that were sent are found where they went, and only there', () => {
  for (const [place, words] of [
    ['title', 'Dye it twice'], ['description', 'With indigo.'], ['comment', 'It smells. '], ['check 1700000000000', 'It smells.'], ['new line 2', 'It is blue'],
    ['line 4', 'It is blue'], ['tick 5', 'I felt it.'], ['comment 1', 'It smells.'], ['answer 6', 'Dark'],
  ] as const) {
    expect(has(place, words), place).toBe(true)
    expect(has(place, 'Something else'), place).toBe(false)
  }
})

test('the same words from before, by somebody else or in another line don’t count', () => {
  for (const [place, words] of [
    ['comment', 'An old one.'], ['comment', 'By an agent.'], ['line 5', 'It is blue'], ['tick 4', 'I felt it.'], ['comment 2', 'It smells.'], ['answer 7', 'Dark'], ['touches', 'a.ts'],
  ] as const) expect(has(place, words), `${place}: ${words}`).toBe(false)
})
