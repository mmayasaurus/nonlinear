import { useEffect, useEffectEvent, useMemo, useState, type ReactNode } from 'react'
import { IconsProvider } from '../icons/ink.tsx'
import { Empty } from '../parts/empty.tsx'
import { LinksProvider } from '../parts/link.tsx'
import { toast, Toasts } from '../parts/toast.tsx'
import { Issues } from '../screens/issues/issues.tsx'
import { usualView, type View } from '../screens/issues/view.ts'
import type { Filled, OwnValue, Reaction, ReactsTo, Snoozed, SnoozeOp } from '../screens/yours/made-of.ts'
import type { IssueYours } from '../screens/yours/of-issue.ts'
import { fieldPlace } from '../screens/yours/own-fields.tsx'
import type { Snoozing } from '../screens/yours/snoozed-row.tsx'
import { useLook } from '../theme/look.ts'
import { asked } from './asked.ts'
import { OneIssue, type YoursTools } from './issue.tsx'
import { known, madeUp, today } from './made-up.ts'
import { NamesPage } from './part.tsx'
import { asleep, dayAway, emoji, fields, filled, moreFields } from './yours-samples.ts'
import './yours.css'

// What makes Nonlinear one's own, with made-up data: `gallery.html?only=yours&show=snoozed`.
// What a page is told to do it does here. `save=saving` and `save=refused` say how far that
// comes, and `off` that the server is away. What somebody else does meanwhile comes through
// `window.yours`, which is there for the tests.

const from = new URLSearchParams(window.location.search)
const AWAY = 'Not while Nonlinear doesn’t answer'

declare global {
  interface Window {
    /** What the page sent, the oldest first, and what others do. */
    yours: { sent: unknown[]; does: Record<string, (...what: never[]) => void> }
  }
}
window.yours = { sent: [], does: {} }

export const send = (...what: unknown[]) => {
  window.yours.sent.push(what)
}

/** For the tests: what somebody else can do on this page. Always as it is now. */
export function useOthers(does: Record<string, (...what: never[]) => void>) {
  const now = useEffectEvent((name: string, what: never[]) => {
    does[name]?.(...what)
  })
  const [names] = useState(() => Object.keys(does))
  useEffect(() => {
    window.yours.does = Object.fromEntries(names.map((name) => [name, (...what: never[]) => { now(name, what) }]))
  }, [names])
}

/** How long an answer takes. Without `save` it comes at once. */
export const how = from.get('save') ?? 'yes'
export const isAway = from.has('off')
export const usualOff = isAway ? AWAY : undefined

/** An issue that can be snoozed, with reactions and fields: `show=issue`. */
function OnIssue() {
  const [snoozed, setSnoozed] = useState<Snoozed | null>(from.has('snoozed') ? { until: from.get('snoozed') === 'none' ? null : dayAway(5) } : null)
  const [marks, setMarks] = useState<Record<string, readonly Reaction[]>>({ 'comment 1': [{ emoji: '🎉' }], handoff: [{ emoji: '🙏' }] })
  const [no, setNo] = useState<string>()
  const [values, setValues] = useState<Partial<Record<string, Filled>>>(filled)
  const [all, setAll] = useState([...fields, ...(from.has('all') ? moreFields : [])])
  const [starts, setStarts] = useState<string | null>(from.has('starts') ? '2026-12-21' : null)
  useOthers({
    snooze: (until: Snoozed | null) => { setSnoozed(until) },
    fill: (id: number, value: OwnValue | null, by: string) => { setValues((now) => ({ ...now, [id]: value === null ? undefined : { value, by } })) },
    react: (key: string, now: readonly Reaction[]) => { setMarks((was) => ({ ...was, [key]: now })) },
    refuseReaction: (says: string) => { setNo(says) },
    dropField: (id: number) => { setAll((now) => now.filter((one) => one.id !== id)) },
  })
  const nameOf = (to: ReactsTo) => ('comment' in to ? `comment ${String(to.comment)}` : 'handoff')
  const yours = ({ note, does, endClaim }: YoursTools): IssueYours => ({
    snooze: {
      snoozed,
      onSnooze: (op: SnoozeOp) => {
        note('snooze', op)
        does('snooze', () => {
          setSnoozed({ until: op.until })
          if (op.end_claim !== null) endClaim()
        })
      },
      onWake: () => {
        note('wake')
        does('snooze', () => { setSnoozed(null) })
      },
    },
    reactions: {
      all: emoji,
      of: (to) => marks[nameOf(to)] ?? [],
      refused: () => no,
      onReact: (to, one) => {
        note('react', to, one)
        setMarks((now) => ({ ...now, [nameOf(to)]: [...(now[nameOf(to)] ?? []), { emoji: one, isGoing: how !== 'yes' }] }))
      },
      onTakeBack: (to, one) => {
        note('take back', to, one)
        if (how === 'yes') setMarks((now) => ({ ...now, [nameOf(to)]: (now[nameOf(to)] ?? []).filter((mark) => mark.emoji !== one) }))
      },
    },
    starts: { on: starts, onChange: (was, to) => { note('starts', was, to); does('starts_on', () => { setStarts(to) }) } },
    fields: {
      all,
      filled: values,
      nameOf: (address) => (address.endsWith('/how-claims-work') ? 'How claims work' : undefined),
      onFill: (field, was, to, then) => {
        note('fill', field.id, was, to)
        does(fieldPlace(field.id), () => {
          setValues((now) => ({ ...now, [field.id]: to === null ? undefined : { value: to, by: 'owner' } }))
          then()
        }, typeof to === 'object' ? null : String(to))
      },
    },
  })
  return (
    <OneIssue
      yours={yours}
      around={(page) => (
        <div className="gallery-one-issue">
          <div className="gallery-one-issue-side" />
          <main className="gallery-one-issue-page" tabIndex={-1}><Heading />{page}</main>
        </div>
      )}
    />
  )
}

const more: typeof madeUp = [13, 16, 25, 36].flatMap((number) => {
  const one = madeUp.find(({ id }) => id === 'TST-17')
  const titles: Record<number, [string, number]> = { 13: ['Name an agent’s branch after its issue', 4], 16: ['Show who read a decision', 3], 25: ['A sound when something is done', 4], 36: ['Review the whole import', 3] }
  const [title, priority] = titles[number] ?? ['', 0]
  const backlog = known.teams[0]?.statuses.find(({ kind }) => kind === 'backlog')
  if (!one || madeUp.some(({ id }) => id === `TST-${String(number)}`)) return []
  return [{ ...one, id: `TST-${String(number)}`, title, priority, flags: [], ...(number === 25 && backlog && { status: backlog.id, status_kind: backlog.kind }) }]
})

/** All that is snoozed: `show=snoozed`. */
function SnoozedList() {
  const [rows, setRows] = useState([...madeUp, ...more])
  const [of, setOf] = useState(() => new Map(asleep()))
  const [going, setGoing] = useState<ReadonlySet<string>>(new Set())
  const [view, setView] = useState<View>({ ...usualView, snoozed: 'only' })
  useOthers({
    wake: (id: string) => { setOf((now) => new Map([...now].filter(([one]) => one !== id))) },
    snooze: (id: string, until: number | null) => { setOf((now) => new Map([...now, [id, { until }]])) },
    trash: (id: string) => { setRows((now) => now.filter((row) => row.id !== id)) },
  })
  const wake = (id: string) => {
    send('wake', id)
    if (how !== 'yes') {
      setGoing((now) => new Set([...now, id]))
      return
    }
    setOf((now) => new Map([...now].filter(([one]) => one !== id)))
  }
  const snoozing = useMemo<Snoozing>(() => ({
    of,
    going,
    onWake: wake,
    onSnooze: (id, op) => {
      send('snooze', id, op)
      if (op.end_claim !== null) setRows((now) => now.map((row) => (row.id === id ? { ...row, claim: null } : row)))
      setOf((now) => new Map([...now, [id, { until: op.until }]]))
    },
  }), [of, going])
  const say = (what: string) => () => { toast({ text: `This would ${what}` }) }
  return (
    <Around>
      <Issues
        label="Issues of Claims and status"
        kept="Kept for this project"
        rows={rows}
        known={known}
        today={today}
        view={view}
        onView={setView}
        usual={usualView}
        off={usualOff}
        snoozing={snoozing}
        empty={<Empty title="There is nothing here yet" icon="list" />}
        onSearchEverything={say('search everything')}
        onOpen={(id) => { send('open', id) }}
        onEdit={(edits) => { send('edit', edits) }}
        onTrash={(ids) => { send('trash', ids) }}
      />
    </Around>
  )
}

/** So that the tests know that the page is there. */
const Heading = () => <h1 className="unseen">Gallery: one’s own</h1>

/** The window of the app, with room for the sidebar. */
export function Around({ children, side }: { children: ReactNode; side?: ReactNode }) {
  return (
    <div className="gallery-one-issue">
      {side ?? <div className="gallery-one-issue-side" />}
      <main className="gallery-one-issue-page yours-page" tabIndex={-1}><Heading />{children}</main>
    </div>
  )
}

const shows: Readonly<Record<string, { about: string; show: () => ReactNode; ownLook?: boolean }>> = {
  issue: { about: 'An issue: snoozing, reactions, fields of one’s own', show: () => <OnIssue /> },
  snoozed: { about: 'All that is snoozed', show: () => <SnoozedList /> },
}

export function Yours() {
  const name = from.get('show')
  const one = name !== null && Object.hasOwn(shows, name) ? shows[name] : undefined
  if (one?.ownLook) return one.show()
  return <InLook>{one ? one.show() : <NamesPage unknown={name} names={Object.entries(shows).map(([id, { about }]) => ({ name: id, href: `/gallery.html?only=yours&show=${id}`, about }))} />}</InLook>
}

function InLook({ children }: { children: ReactNode }) {
  const [look] = useState(asked)
  useLook(look)
  return (
    <IconsProvider set={from.get('icons') ?? 'pencil'}>
      <LinksProvider openLink={(address) => { send('link', address) }} issue={() => undefined}>
        {children}
        <Toasts />
      </LinksProvider>
    </IconsProvider>
  )
}
