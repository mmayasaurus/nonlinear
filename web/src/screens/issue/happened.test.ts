import { describe, expect, it } from 'vitest'
import type { AskView } from '../../wire/AskView.ts'
import type { CommentView } from '../../wire/CommentView.ts'
import type { Handoff } from '../../wire/Handoff.ts'
import type { HistoryLine } from '../../wire/HistoryLine.ts'
import { pastInWords } from '../history/past.ts'
import { sentence, whatHappened } from './happened.ts'

const noon = new Date(2026, 11, 26, 12).getTime()
const MINUTE = 60_000
let event = 0
const line = (what: string, more: Partial<HistoryLine> = {}): HistoryLine => ({
  event: ++event, at: noon, by: 'agent-a', by_person: false, issue: 'TST-14', what, before: null, after: null, can_undo: false, outside: false, step: null, together: 0, undone: false, undone_by: null, why_not: null, imported: false, ...more,
})
const comment = (more: Partial<CommentView> = {}): CommentView => ({
  id: 1, author_is_person: false, check_mark: null, author: 'agent-a', kind: 'comment', body: 'Halfway there', outside: false, at: noon, attachment: null, gone_file: null, ...more,
})
const ask: AskView = {
  id: 7, issue: 'TST-14', crew: 'agent-a', question: 'May it?', choices: [], pick: null, reason: null, meanwhile: null,
  asked_at: noon, answer: null, answered_at: null, reported_by: null, reopened_at: null, closed_itself: false,
}
const handoff: Handoff = {
  tried: 'Twice', works: '', next: '', branch: null, reason: null, automatic: false, at: noon, by: 'agent-a', last_heard: null,
}
const nothing = { comments: [], asks: [], handoffs: [] }
const flat = (...given: Parameters<typeof whatHappened>) => whatHappened(...given).flatMap(({ all }) => all)

describe('what happened', () => {
  it('goes from the oldest to the newest, day by day', () => {
    const days = whatHappened(
      { ...nothing, comments: [comment({ at: noon + MINUTE })] },
      [line('claim.start', { at: noon + 2 * MINUTE }), line('issue.create', { at: noon - 24 * 60 * MINUTE, by: 'owner' })],
    )
    expect(days.map(({ day, all }) => [day, all.map(({ is }) => is)])).toEqual([
      ['2026-12-25', ['change']],
      ['2026-12-26', ['comment', 'change']],
    ])
  })

  it('keeps the order of what came at the same moment', () => {
    const said = flat(nothing, [line('issue.label', { after: 'Small' }), line('claim.start')])
    expect(said.map((one) => (one.is === 'change' ? one.says : ''))).toEqual([
      'agent-a claimed it',
      'agent-a added the label “Small”',
    ])
  })

  it('shows a comment, a question and a handoff once, not again as an event', () => {
    const all = flat(
      { comments: [comment({ at: noon + 1 })], asks: [{ ...ask, asked_at: noon + 2 }], handoffs: [{ ...handoff, at: noon + 3 }] },
      [
        line('handoff.add', { at: noon + 3 }),
        line('claim.end', { at: noon + 3, before: 'agent-a', after: 'Let go' }),
        line('ask.new', { at: noon + 2 }),
        line('comment.add', { at: noon + 1 }),
      ],
    )
    expect(all.map(({ is }) => is)).toEqual(['comment', 'ask', 'handoff'])
  })

  it('still says that there was a handoff if it isn’t among the last ones', () => {
    expect(flat(nothing, [line('handoff.add')])).toMatchObject([{ says: 'agent-a left a handoff' }])
  })

  it('shows the words of a check once, and says what they did', () => {
    const at = noon + 5
    const back = flat(
      { ...nothing, comments: [comment({ author: 'owner', at })], handoffs: [{ ...handoff, by: 'owner', at }] },
      [line('check.fail', { at, by: 'owner' })],
    )
    expect(back).toMatchObject([{ is: 'comment', title: 'You sent it back' }])
  })

  it('shows where a check came from without saying the work was accepted', () => {
    const proof = comment({ kind: 'proof', check_mark: 'from the same run as the work' })
    const pass = line('check.pass')
    const title = 'agent-a checked it (from the same run as the work)'
    expect(flat({ ...nothing, comments: [proof] }, [pass])).toMatchObject([{ title }])
    expect(flat({ ...nothing, comments: [proof] }, [])).toMatchObject([{ title }])
    expect(sentence(pass)).toBe('agent-a checked it, and it works')
  })

  it('an imported pass and an undo at the same time as a comment both keep their own lines', () => {
    const events = [line('check.wait', { by: 'owner' }), line('check.pass', { imported: true })]
    expect(flat({ ...nothing, comments: [comment({})] }, events)).toMatchObject([
      { says: 'The import records a check by agent-a' },
      { says: 'You changed whether the check waits for you' },
      { is: 'comment', title: null },
    ])
  })

  it('leaves out what only keeps the books, but nothing that it doesn’t know', () => {
    const all = flat(nothing, [line('something.new'), line('claim.told'), line('issue.order')])
    expect(all).toMatchObject([{ says: 'agent-a changed something else. It stands in the history' }])
  })

  it('keeps the mark of what somebody outside wrote', () => {
    const change = line('issue.title', { before: 'A…', after: 'B', outside: true, more_text: true })
    const [one] = flat(nothing, [change])
    expect(one).toMatchObject({ outside: true, byPerson: false, texts: change.event })
    expect(flat(nothing, [line('issue.title', { by_person: true, imported: true })])).toMatchObject([{ byPerson: true, outside: false }])
  })
})

describe('one change', () => {
  it.each([
    [line('issue.priority', { by: 'owner', before: 'High', after: 'Urgent' }), 'You changed the priority from High to Urgent'],
    [line('issue.due_on', { by: 'owner', after: '2026-12-28' }), 'You set the due date to December 28'],
    [line('issue.area', { before: 'Claims' }), 'agent-a took away the area, which was Claims'],
    [line('issue.label', { before: 'Big', after: 'Small' }), 'agent-a added the label “Small”, and took off the label “Big”'],
    [line('issue.owners', { by: 'owner', after: 'owner, agent-b' }), 'You added as an owner: you, agent-b'],
    [line('claim.end', { by: 'owner', before: 'agent-a', after: 'The owner ended it' }), 'You ended agent-a’s claim'],
    [line('claim.end', { by: 'system', before: 'agent-a', after: 'Nothing was heard for too long' }), 'agent-a’s claim ended. Nothing was heard for too long'],
    [line('issue.stuck', { after: 'It stops' }), 'agent-a said that it is stuck: “It stops”'],
    [line('issue.flag', { by: 'owner', after: 'Flagged' }), 'You put your flag on it'],
    [line('proof.add', { after: 'Line 2: 200 at once' }), 'agent-a showed that a line works. Line 2: 200 at once'],
    [line('issue.proof_level', { by: 'owner', after: 'agent' }), 'You chose who checks it: another agent'],
  ])('is one sentence', (given, says) => {
    expect(sentence(given)).toBe(says)
  })
})

it('what this page has no sentence of its own for is said as the history says it', () => {
  for (const what of ['pull.new', 'pull.change', 'attachment.trash', 'comment.put_back', 'issue.not_related']) {
    const one = line(what, { by: 'owner' })
    expect(sentence(one), what).toBe(pastInWords(one))
  }
  expect(sentence(line('pull.new', { by: 'system' }))).toBe('Nonlinear saw a new pull request')
})

it('a file that came with a comment isn’t said twice, also when it is gone', () => {
  const added = line('attachment.add', { after: 'film.mov' })
  const said = (one: CommentView) => whatHappened({ comments: [one], asks: [], handoffs: [] }, [added]).flatMap(({ all }) => all.map(({ is }) => is))
  expect(said(comment({ gone_file: { id: 1, removed: false } }))).toEqual(['comment'])
  expect(said(comment())).toEqual(['change', 'comment'])
})

describe('a talk of two agents about the issue', () => {
  const said = (id: number, at: number) => ({ id: { message: id }, by: 'agent-a', at, text: 'Is it done?', outside: false })
  const talk = (...all: ReturnType<typeof said>[]) => ({ room: { pair: [1, 5] as [number, number] }, between: ['agent-a', 'agent-e'] as [string, string], said: all })

  it('stands once, where its last word was said', () => {
    const early = comment({ id: 1, at: noon })
    const late = comment({ id: 2, at: noon + 10 * MINUTE })
    const all = flat({ ...nothing, comments: [early, late] }, [], [talk(said(1, noon - MINUTE), said(2, noon + 5 * MINUTE))])
    expect(all.map((one) => one.is)).toEqual(['comment', 'talk', 'comment'])
  })

  it('isn’t there as long as nothing was said', () => {
    expect(flat(nothing, [], [talk()])).toEqual([])
  })
})

it('an imported assignment line has clear words', () => {
  const assigned = line('assigned', { by: 'system', after: '“person-a” (from outside)', imported: true, outside: true })
  expect(sentence(assigned)).toBe('Assigned to “person-a” (from outside) before the import')
})
