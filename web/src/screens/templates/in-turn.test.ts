import { expect, test } from 'vitest'
import type { IssueShape, TemplateView } from './made-of.ts'
import { saveTemplateInTurn } from './in-turn.ts'
import { emptyShape } from './words.ts'

const template = (id: number, more: Partial<IssueShape> = {}, name = 'Found on the way'): TemplateView => ({
  id, name, default_for: 'agents', used: 0, body: { issue: { ...emptyShape, title: 'First', priority: 3, ...more } },
})
const inIssue = (does: (shape: IssueShape) => IssueShape) => (one: TemplateView): TemplateView =>
  ('issue' in one.body ? { ...one, body: { issue: does(one.body.issue) } } : one)

function slow() {
  const asked: { template: TemplateView; seen: TemplateView; yes: () => void; no: () => void }[] = []
  const save = (next: TemplateView, seen: TemplateView) =>
    new Promise<void>((yes, no) => { asked.push({ template: next, seen, yes, no: () => { no(new Error('No.')) } }) })
  return { asked, save }
}
const turn = () => new Promise((resolve) => setTimeout(resolve, 0))

test('two saves of the same template go one after the other, and the second goes by what the first saved', async () => {
  const { asked, save } = slow()
  const start = template(1)
  const other = template(2, { title: 'Bug' }, 'Bug')
  const first = saveTemplateInTurn('template-1-1', start, inIssue((s) => ({ ...s, title: 'Mine' })), inIssue((s) => ({ ...s, title: 'First' })), save)
  const second = saveTemplateInTurn('template-1-1', start, inIssue((s) => ({ ...s, priority: 2 })), inIssue((s) => ({ ...s, priority: 3 })), save)
  const beside = saveTemplateInTurn('template-1-2', other, inIssue((s) => ({ ...s, priority: 1 })), (one) => one, save)
  await turn()
  // The other template goes out at once, while the second save of template 1 waits.
  expect(asked.map((one) => one.template.id)).toEqual([1, 2])
  asked[0]?.yes()
  await first
  await turn()
  expect(asked).toHaveLength(3)
  expect(asked[2]?.template).toEqual(template(1, { title: 'Mine', priority: 2 }))
  expect(asked[2]?.seen).toEqual(template(1, { title: 'Mine', priority: 3 }))
  asked[2]?.yes()
  await second
  asked[1]?.yes()
  await beside
})

test('a second save of the same field after a remount rebases onto what the first saved, and a fourth waits for the third', async () => {
  const { asked, save } = slow()
  const start = template(1)
  const setTitle = (title: string) => inIssue((s) => ({ ...s, title }))
  const one = saveTemplateInTurn('template-1-1', start, setTitle('A'), setTitle('First'), save)
  const two = saveTemplateInTurn('template-1-1', start, setTitle('B'), setTitle('First'), save)
  const three = saveTemplateInTurn('template-1-1', start, setTitle('C'), setTitle('First'), save)
  await turn()
  asked[0]?.yes()
  await one
  await turn()
  const four = saveTemplateInTurn('template-1-1', start, setTitle('D'), setTitle('First'), save)
  await turn()
  expect(asked).toHaveLength(2)
  expect(asked[1]?.seen).toEqual(template(1, { title: 'A' }))
  asked[1]?.yes()
  await two
  await turn()
  expect(asked).toHaveLength(3)
  expect(asked[2]?.seen).toEqual(template(1, { title: 'B' }))
  asked[2]?.yes()
  await three
  await turn()
  expect(asked).toHaveLength(4)
  expect(asked[3]?.seen).toEqual(template(1, { title: 'C' }))
  asked[3]?.yes()
  await four
})

test('after a no, the next save goes out from the server’s template without the failed change', async () => {
  const { asked, save } = slow()
  const start = template(1)
  const first = saveTemplateInTurn('template-1-1', start, inIssue((s) => ({ ...s, title: 'Mine' })), inIssue((s) => ({ ...s, title: 'First' })), save).catch(() => 'no')
  const second = saveTemplateInTurn('template-1-1', start, inIssue((s) => ({ ...s, priority: 2 })), inIssue((s) => ({ ...s, priority: 3 })), save)
  await turn()
  asked[0]?.no()
  await expect(first).resolves.toBe('no')
  await turn()
  expect(asked[1]?.template).toEqual(template(1, { title: 'First', priority: 2 }))
  expect(asked[1]?.seen).toEqual(start)
  asked[1]?.yes()
  // And it says that it was changed from there, not from what had been drawn meanwhile.
  await expect(second).resolves.toEqual(start)
})

test('somebody else’s change to another field still clashes instead of being written over', async () => {
  const { asked, save } = slow()
  // Somebody else already set priority to 1 before this line began, while the picker opened at 3.
  const latest = template(1, { priority: 1 })
  const first = saveTemplateInTurn('template-1-1', latest, inIssue((s) => ({ ...s, title: 'Mine' })), inIssue((s) => ({ ...s, title: 'First' })), save)
  const second = saveTemplateInTurn('template-1-1', latest, inIssue((s) => ({ ...s, priority: 4 })), inIssue((s) => ({ ...s, priority: 3 })), save)
  await turn()
  asked[0]?.yes()
  await first
  await turn()
  // `seen` keeps priority 3 so the server refuses to overwrite priority 1.
  expect(asked[1]?.seen).toEqual(template(1, { title: 'Mine', priority: 3 }))
  expect(asked[1]?.template).toEqual(template(1, { title: 'Mine', priority: 4 }))
  asked[1]?.yes()
  await second
})

test('the same change twice goes out once', async () => {
  const { asked, save } = slow()
  const start = template(1)
  const both = [
    saveTemplateInTurn('template-1-1', start, inIssue((s) => ({ ...s, title: 'Mine' })), inIssue((s) => ({ ...s, title: 'First' })), save),
    saveTemplateInTurn('template-1-1', start, inIssue((s) => ({ ...s, title: 'Mine' })), inIssue((s) => ({ ...s, title: 'First' })), save),
  ]
  await turn()
  asked[0]?.yes()
  await Promise.all(both)
  expect(asked).toHaveLength(1)
})

test('a third edit queued after the first succeeds rebases onto the second save instead of restoring the first', async () => {
  const { asked, save } = slow()
  const start = template(1)
  const setTitle = (title: string) => inIssue((s) => ({ ...s, title }))
  const one = saveTemplateInTurn('template-1-1', start, setTitle('A'), setTitle('First'), save)
  const two = saveTemplateInTurn('template-1-1', start, setTitle('B'), setTitle('First'), save)
  await turn()
  expect(asked).toHaveLength(1)
  expect(asked[0]?.seen).toEqual(template(1, { title: 'First' }))
  asked[0]?.yes()
  await one
  await turn()
  // The first save succeeded, so the draft's `from` is now 'A' while the second save ('B') is pending.
  const afterOne = template(1, { title: 'A' })
  const three = saveTemplateInTurn('template-1-1', afterOne, setTitle('C'), setTitle('A'), save)
  await turn()
  expect(asked).toHaveLength(2)
  expect(asked[1]?.seen).toEqual(template(1, { title: 'A' }))
  asked[1]?.yes()
  await two
  await turn()
  expect(asked).toHaveLength(3)
  expect(asked[2]?.seen).toEqual(template(1, { title: 'B' }))
  expect(asked[2]?.template).toEqual(template(1, { title: 'C' }))
  asked[2]?.yes()
  await three
})

test('when the second of three queued saves is refused, the third still goes on from the first', async () => {
  const { asked, save } = slow()
  const start = template(1)
  const setTitle = (title: string) => inIssue((s) => ({ ...s, title }))
  const setPriority = (priority: number) => inIssue((s) => ({ ...s, priority }))
  const one = saveTemplateInTurn('template-1-1', start, setTitle('A'), setTitle('First'), save)
  const two = saveTemplateInTurn('template-1-1', start, setPriority(2), setPriority(3), save).catch(() => 'no')
  const three = saveTemplateInTurn('template-1-1', start, setTitle('C'), setTitle('First'), save)
  await turn()
  asked[0]?.yes()
  await one
  await turn()
  expect(asked[1]?.template).toEqual(template(1, { title: 'A', priority: 2 }))
  asked[1]?.no()
  await expect(two).resolves.toBe('no')
  await turn()
  expect(asked[2]?.template).toEqual(template(1, { title: 'C', priority: 3 }))
  expect(asked[2]?.seen).toEqual(template(1, { title: 'A', priority: 3 }))
  asked[2]?.yes()
  await three
})

test('a second change of who gets a template by default goes by the defaults that the first one left', async () => {
  const sent: [string, [number, string][]][] = []
  const waits: (() => void)[] = []
  const save = (next: TemplateView, _seen: TemplateView, old: readonly TemplateView[]) => {
    sent.push([next.default_for, old.map((one) => [one.id, one.default_for])])
    return new Promise<void>((yes) => { waits.push(yes) })
  }
  const start: TemplateView = { ...template(1), default_for: 'nobody' }
  const both: TemplateView = { ...template(2, {}, 'Old'), default_for: 'both' }
  const change = (to: TemplateView['default_for']) =>
    saveTemplateInTurn('template-1-1', start, (one) => ({ ...one, default_for: to }), () => start, save, [both])
  // All of these were asked while the page still showed the other one as the default for both.
  const all = [change('owner'), change('both'), change('agents')]
  for (const i of [0, 1, 2]) {
    await turn()
    waits[i]?.()
    await all[i]
  }
  expect(sent).toEqual([['owner', [[2, 'both']]], ['both', [[2, 'agents']]], ['agents', []]])
})
