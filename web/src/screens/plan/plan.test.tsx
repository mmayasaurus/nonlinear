import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { draftAfter, type Draft, type Drafting } from '../../parts/drafts.ts'
import type { ChatDoes } from '../chats/props.ts'
import { accounts, models, more } from '../../gallery/chats-samples.ts'
import { goal, leadSamples, live, notes as sampleNotes, plan as samplePlan, running, shown as sampleShown } from '../../gallery/lead-samples.ts'
import { known } from '../../gallery/made-up.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import { AskAbout } from './beside.tsx'
import { PlanFrame, Tell } from './frame.tsx'
import type { NotesTaken, RunningPiece } from './made-of.ts'
import { PlanRuns } from './plan-runs.tsx'
import { PlanWaits } from './plan-waits.tsx'
import { ABOUT, Talk } from './talk.tsx'
import { leadName, noteDraft } from './words.ts'

// Capture button presses so we can drive Notes submission without a DOM.
const pressed: Record<string, () => void> = {}
vi.mock('../../parts/button.tsx', async (original) => {
  const real = await original<typeof import('../../parts/button.tsx')>()
  return {
    ...real,
    Button: (props: Parameters<typeof real.Button>[0]) => {
      if ('onPress' in props && typeof props.onPress === 'function' && typeof props.children === 'string') {
        pressed[props.children] = props.onPress as () => void
      }
      return real.Button(props)
    },
  }
})

// Provide a minimal matchMedia for yes.tsx's module-level media query in Node.
vi.hoisted(() => {
  if (typeof globalThis.window === 'undefined') {
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        matchMedia: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }),
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      },
    })
  }
})

const { Notes } = await import('./notes.tsx')
const { shownKey, Yes } = await import('./yes.tsx')

const nothing = () => undefined
const lead = leadName({ shown_name: 'agent-e' })
const crew: CrewView[] = [
  ...known.crew,
  { id: 6, name: 'agent-f', family: 'model', portrait: 'skein-red', strengths: '', account: 'Codex', teams: [], teams_in_trash: [], on_shift: true },
].map((one, i) => ({ ...one, account: ['Claude, account 1', 'Claude, account 2', 'Codex', 'GLM', 'Codex', 'Codex'][i] ?? null }))

function makeDrafts(first: Readonly<Record<string, string>> = {}): Drafting & { takeOut: (name: string, sent: string) => void } {
  let drafts: Record<string, Draft> = Object.fromEntries(Object.entries(first).map(([name, text]) => [name, { from: '', text }]))
  const writing = {
    get drafts() { return drafts },
    write(name: string, text: string) { drafts = { ...drafts, [name]: { from: drafts[name]?.from ?? '', text } } },
    putAway(name: string, sent: string) {
      const left = draftAfter(drafts[name], sent)
      if (left) drafts = { ...drafts, [name]: left }
      else writing.throwAway(name)
    },
    takeOut(name: string, sent: string) { writing.putAway(name, sent) },
    throwAway(name: string) { drafts = Object.fromEntries(Object.entries(drafts).filter(([key]) => key !== name)) },
  }
  return writing
}

const dummyDoes: ChatDoes = {
  onSay: nothing, onStop: nothing, onGoOn: nothing, onAskAgain: nothing, onOlder: nothing, onAddFiles: nothing,
  onLeaveOut: nothing, onRename: nothing, onTune: nothing, onUsual: nothing, onMoney: nothing, onOtherModel: nothing,
  onAskToo: nothing, onMakeIssue: nothing, onTrash: nothing, onSignIn: nothing,
}

// ---------------------------------------------------------------- 5092933389: unticked note drafts

test('submitting notes puts away drafts only for ticked notes and keeps every word of unticked notes', () => {
  const writing = makeDrafts({
    [noteDraft(sampleNotes.offer, 'title', '1')]: 'Keep folded columns',
    [noteDraft(sampleNotes.offer, 'title', '7')]: 'Keep unticked wording intact',
    [noteDraft(sampleNotes.offer, 'tick', '7')]: 'no',
  })
  let made: NotesTaken = []
  let confirm: () => void = nothing
  renderToStaticMarkup(
    <Notes
      notes={sampleNotes}
      lead={lead}
      face={null}
      project="Claims and status"
      writing={writing}
      sending={undefined}
      off={undefined}
      onMake={(taken, then) => {
        made = taken
        confirm = then
      }}
      onNotNow={nothing}
      onTalk={nothing}
    />,
  )
  const submit = pressed['Make these 5']
  expect(submit).toBeTypeOf('function')
  submit?.()
  expect(made.map(({ key }) => key)).toEqual(['1', '2', '3', '4', '6'])
  confirm()
  // The ticked note's title draft was sent and put away.
  expect(writing.drafts[noteDraft(sampleNotes.offer, 'title', '1')]).toBeUndefined()
  // The unticked note wasn't sent, so its title draft keeps every word.
  expect(writing.drafts[noteDraft(sampleNotes.offer, 'title', '7')]?.text).toBe('Keep unticked wording intact')
})

// ---------------------------------------------------------------- nit 3: Notes aria-describedby

test('a truncated note sentence puts the describedby id on the sentence text, not on Show all of it', () => {
  const [first] = sampleNotes.found
  if (!first) throw new Error('missing sample note')
  const longNotes = {
    ...sampleNotes,
    found: [{ ...first, sentence: 'Please do it. '.repeat(100).trim() }],
  }
  const html = renderToStaticMarkup(
    <Notes
      notes={longNotes}
      lead={lead}
      face={null}
      project="Claims and status"
      writing={makeDrafts()}
      sending={undefined}
      off={undefined}
      onMake={nothing}
      onNotNow={nothing}
      onTalk={nothing}
    />,
  )
  const describedBy = html.match(/<textarea[^>]*aria-describedby="([^"]+)"/)?.[1]?.split(/\s+/).at(-1)
  expect(describedBy).toBeTruthy()
  // The id must be on the .lead-long span, not on the outer <p> that also holds "Show all of it".
  expect(html).toContain('Show all of it')
  const escaped = (describedBy ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  expect(html).toMatch(new RegExp(`<span[^>]*id="${escaped}"[^>]*class="lead-long"|<span[^>]*class="lead-long"[^>]*id="${escaped}"`))
  expect(html).not.toMatch(new RegExp(`<p[^>]*id="${escaped}"`))
})

// ---------------------------------------------------------------- qodo 2: PlanWaits with at_once === null

test('a plan with no concurrency limit still names every first-wave agent in the waiting bar', () => {
  const unlimited = {
    ...samplePlan,
    at_once: null,
    pieces: samplePlan.pieces.slice(0, 3).map((one, i) => ({ ...one, after: [], who: ([2, 3, 4] as const)[i] ?? 2 })),
  }
  const html = renderToStaticMarkup(
    <PlanWaits
      goal={{ ...goal, state: 'waits_for_yes' }}
      plan={unlimited}
      lead={lead}
      face={null}
      crew={crew}
      ownerName="Owner"
      saving={{}}
      off={undefined}
      onWho={nothing}
      onWrite={nothing}
      onLook={nothing}
      onAdd={nothing}
      onNotNow={nothing}
      onTalk={nothing}
    />,
  )
  expect(html).toContain('agent-b, agent-c and agent-d')
})

// ---------------------------------------------------------------- qodo 5: PlanRuns progress bar

test('the progress bar marks each step by its own proven state, not by count from the left', () => {
  const [zero, one, two, three] = running
  if (!zero || !one || !two || !three) throw new Error('missing sample pieces')
  const pieces: RunningPiece[] = [
    { ...one, issue: 'TST-1', state: { works: { since: 1 } } },
    { ...two, issue: 'TST-2', state: { works: { since: 2 } } },
    { ...zero, issue: 'TST-3', state: { proven: { at: 3 } } },
    { ...three, issue: 'TST-4', state: 'waits_for_merge' },
  ]
  const html = renderToStaticMarkup(
    <PlanRuns
      goal={{ ...goal, state: 'running' }}
      pieces={pieces}
      since={1}
      lead={lead}
      face={null}
      crew={crew}
      ownerName="Owner"
      saving={{}}
      off={undefined}
      onPause={nothing}
      onGoOn={nothing}
      onStop={nothing}
      onWrite={nothing}
      onTalk={nothing}
    />,
  )
  const bar = html.match(/<span class="lead-far-bar"[^>]*>((?:<span[^>]*><\/span>)+)<\/span>/)?.[1] ?? ''
  const segments = [...bar.matchAll(/<span([^>]*)><\/span>/g)].map(([, attrs]) => (attrs ?? '').includes('data-done="true"'))
  expect(segments).toEqual([false, false, true, true])
})

// ---------------------------------------------------------------- nit 1: AskAbout aria-controls + Talk id

test('AskAbout references the Talk panel via aria-controls only while it is open', () => {
  const closed = renderToStaticMarkup(<AskAbout isOpen={false} panelId="lead-talk-panel" onPress={nothing} />)
  expect(closed).toContain('aria-expanded="false"')
  expect(closed).not.toContain('aria-controls')

  const open = renderToStaticMarkup(<AskAbout isOpen panelId="lead-talk-panel" onPress={nothing} />)
  expect(open).toContain('aria-expanded="true"')
  expect(open).toContain('aria-controls="lead-talk-panel"')

  const panelHtml = renderToStaticMarkup(
    <Talk
      id="lead-talk-panel"
      lead={lead}
      face={null}
      project="Claims and status"
      chat={{ page: leadSamples.board.page, models, accounts, more, writing: makeDrafts(), does: dummyDoes, off: undefined }}
      below={leadSamples.board.below}
      foot="Footer"
      onChats={nothing}
      place={{ is: 'beside', onClose: nothing, returnTo: () => null }}
      issueOf={(id) => live.find((row) => row.id === id)}
      hrefOf={(id) => `#${id}`}
      known={known}
      ownerName="Owner"
      faceOf={() => null}
      saving={{}}
      changed={undefined}
      onKeep={nothing}
      onTakeOffer={nothing}
      onLeaveOffer={nothing}
      onAnswer={nothing}
      onUndo={nothing}
    />,
  )
  expect(panelHtml).toMatch(/<aside[^>]*id="lead-talk-panel"/)
})

// ---------------------------------------------------------------- 5092928529: Talk AboutIssue status fallback

test('AboutIssue uses the issue status when found and falls back to todo when absent', () => {
  const drawTalk = (about?: string) =>
    renderToStaticMarkup(
      <Talk
        lead={lead}
        face={null}
        project="Claims and status"
        chat={{ page: leadSamples.issue.page, models, accounts, more, writing: makeDrafts(about === undefined ? {} : { [ABOUT]: about }), does: dummyDoes, off: undefined }}
        below={leadSamples.issue.below}
        foot="Footer"
        onChats={nothing}
        place={{ is: 'beside', onClose: nothing, returnTo: () => null }}
        issueOf={(id) => live.find((row) => row.id === id)}
        hrefOf={(id) => `#${id}`}
        known={known}
        ownerName="Owner"
        faceOf={() => null}
        saving={{}}
        changed={undefined}
        onKeep={nothing}
        onTakeOffer={nothing}
        onLeaveOffer={nothing}
        onAnswer={nothing}
        onUndo={nothing}
      />,
    )
  // Found issue (TST-14 is in progress -> --prog).
  expect(drawTalk('TST-14')).toMatch(/class="lead-chip"[\s\S]*var\(--prog\)/)
  // Unknown issue falls back to todo (--mut).
  expect(drawTalk('TST-999')).toMatch(/class="lead-chip"[\s\S]*var\(--mut\)/)
  // No issue -> no chip.
  expect(drawTalk()).not.toContain('class="lead-chip"')
})

// ---------------------------------------------------------------- nit 2: Tell action outside role="status"

test('Tell keeps its action outside role="status" and keeps the live region mounted when empty', () => {
  const empty = renderToStaticMarkup(<Tell />)
  expect(empty).toMatch(/<p[^>]*role="status"/)
  expect(empty).not.toContain('<button')

  const withAction = renderToStaticMarkup(
    <Tell mark={<i />} action={<button type="button">Add an agent…</button>}>
      <strong>Your crew can do 2 steps at once.</strong> That works too.
    </Tell>,
  )
  expect(withAction).not.toMatch(/<div[^>]*role="status"/)
  const status = withAction.match(/<p[^>]*role="status"[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? ''
  expect(status).toContain('Your crew can do 2 steps at once.')
  expect(status).not.toContain('<button')
  expect(withAction).toContain('Add an agent…')
})

// ---------------------------------------------------------------- 5092933433: goal Done means in Yes

test('Yes shows the goal’s own Done means with the goal, and folds them when there are more than three lines', () => {
  const drawYes = (lines: readonly { id: number; text: string }[]): string =>
    renderToStaticMarkup(
      <Yes
        shown={{ ...sampleShown, goal: { ...sampleShown.goal, done_means: lines } }}
        crew={crew}
        ownerName="Owner"
        sending={undefined}
        off={undefined}
        onYes={nothing}
        onNo={nothing}
      />,
    )

  // Three lines show inline with the goal, with unseen characters made visible.
  const three = drawYes([
    { id: 1, text: 'All 264 issues are here' },
    { id: 2, text: 'No comment is missing\u202e' },
    { id: 3, text: 'The list is empty' },
  ])
  const threeMeans = three.match(/<div class="lead-yes-means">[\s\S]*?<\/div>/)?.[0] ?? ''
  expect(threeMeans).toContain('Done means:')
  expect(threeMeans).toContain('All 264 issues are here')
  expect(threeMeans).toContain('No comment is missing[U+202E]')
  expect(threeMeans).not.toContain('\u202e')
  expect(threeMeans).not.toContain('aria-expanded')

  // Four lines start folded behind a disclosure toggle, and the footer asks to open them first.
  const four = drawYes([
    { id: 1, text: 'Line one' },
    { id: 2, text: 'Line two' },
    { id: 3, text: 'Line three' },
    { id: 4, text: 'Line four' },
  ])
  const fourMeans = four.match(/ class="lead-yes-means">[\s\S]*?lead-yes-titles/)?.[0] ?? ''
  expect(fourMeans).toContain('aria-expanded="false"')
  expect(fourMeans).not.toContain('Line four')
  expect(fourMeans).toContain('Done means (4 lines)')
  expect(four).toContain('Open “Done means”')
})

// ---------------------------------------------------------------- 5092933425: shownKey reacts only to displayed details

test('shownKey changes when displayed crew details change, and ignores fields that aren’t shown or change by themselves', () => {
  const base = shownKey(sampleShown, crew, 'Owner')
  // Displayed crew member's name, account, portrait, or removal all change the key.
  expect(shownKey(sampleShown, crew.map((one) => (one.id === 3 ? { ...one, name: 'agent-z' } : one)), 'Owner')).not.toBe(base)
  expect(shownKey(sampleShown, crew.map((one) => (one.id === 3 ? { ...one, account: 'Claude, account 2' } : one)), 'Owner')).not.toBe(base)
  expect(shownKey(sampleShown, crew.map((one) => (one.id === 3 ? { ...one, portrait: 'sheep-black' } : one)), 'Owner')).not.toBe(base)
  expect(shownKey(sampleShown, crew.filter(({ id }) => id !== 3), 'Owner')).not.toBe(base)
  // Unshown crew fields, an unrelated member, wish timestamps, and usage estimates don't change the key.
  expect(shownKey(sampleShown, crew.map((one) => (one.id === 3 ? { ...one, on_shift: !one.on_shift, strengths: 'Other', teams: ['OTH'] } : one)), 'Owner')).toBe(base)
  const extra: CrewView = { id: 99, name: 'agent-x', family: 'model', portrait: null, strengths: '', account: 'Codex', teams: [], teams_in_trash: [], on_shift: true }
  expect(shownKey(sampleShown, [...crew, extra], 'Owner')).toBe(base)
  expect(shownKey({ ...sampleShown, used: { steps: 6, percent: 14 }, goal: { ...sampleShown.goal, wishes: sampleShown.goal.wishes.map((one) => ({ ...one, at: one.at + 60_000 })) } }, crew, 'Owner')).toBe(base)
})

// ---------------------------------------------------------------- qodo 1: PlanFrame marks narrow talk open

test('PlanFrame exposes data-open when the chat is opened in a narrow window', () => {
  const draw = (isTalkOpen?: boolean): ReactNode => (
    <PlanFrame writing={makeDrafts()} talk={<div />} isTalkOpen={isTalkOpen}>
      <div />
    </PlanFrame>
  )
  expect(renderToStaticMarkup(draw(false))).not.toContain('data-open')
  expect(renderToStaticMarkup(draw(true))).toContain('data-open="true"')
})
