import { pageAddress } from './parts/link.tsx'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { ElsewherePortrait, OurPortrait, Portrait } from './icons/portraits.tsx'
import { PriorityMark } from './icons/marks.tsx'
import { Ago, useClock } from './parts/ago.tsx'
import { BothValues } from './parts/both-values.tsx'
import { focused } from './parts/hanging.ts'
import { Words } from './parts/long-words.tsx'
import { NotSavedBar, NotSavedList } from './parts/not-saved.tsx'
import { toast } from './parts/toast.tsx'
import { copyLater } from './screens/copying.ts'
import { useLook } from './screens/find/look.ts'
import { wordsOf } from './screens/yours/field-values.ts'
import type { OwnValue } from './screens/table/own.ts'
import { endsClaim } from './screens/issues/ends.ts'
import { callName } from './store/calls.ts'
import { useAnswer, useBasics, useRow, useStore, useUnshown } from './store/hooks.tsx'
import { nameOfChange, nameOfField, nameOfKey, nameOfValue } from './store/named.ts'
import { changesLinks, changesOf, claimIn, isTyped, statusNumber, writtenIn } from './store/ops.ts'
import { same } from './store/shown.ts'
import type { Unsaved } from './store/store.ts'
import { words } from './store/words.ts'
import type { Field } from './wire/Field.ts'
import type { HistoryLine } from './wire/HistoryLine.ts'
import type { JsonValue } from './wire/serde_json/JsonValue.ts'

// "Not saved" is never quiet. Whatever a screen doesn't show by itself comes up here, wherever
// somebody is in the window: once in it, inside `Toasts`.

/** Something short that the server refused. What was there is back already, and the reason is
    all that is left to say. */
const isOnlySaid = ({ state, op }: Unsaved) => state === 'refused' && !changesLinks(op) &&
  !['follow', 'view_bell'].includes(callName(op)) && writtenIn(op).length === 0

// React Aria puts `data-exiting` on `.veil` (ModalOverlay) and `.pop` (Popover).
// Every `.popup` Dialog lives inside a `.pop` Popover and never gets `data-exiting` itself.
const OPEN_OVERLAY = '.veil:not([data-exiting]), .pop:not([data-exiting])'

/** Somebody writes, or answers something. A question that came up now would take the keys away
    from them. */
export const isBusy = (
  doc: Pick<Document, 'activeElement' | 'querySelector'> = document,
) =>
  focused(doc.activeElement)?.matches('textarea, [contenteditable], input:not([type="checkbox"], [type="radio"])') === true ||
  doc.querySelector(OPEN_OVERLAY) !== null

/** The names of what couldn't be read that were said already, for as long as the page is there. */
const toldUnread = new Set<string>()

type Both = NonNullable<Unsaved['both']>
type Clashing = Unsaved & { both: Both }
const isClashing = (one: Unsaved | undefined): one is Clashing => one?.state === 'changed' && one.both !== undefined

export function NotSaved() {
  const store = useStore()
  const basics = useBasics()
  const left = useUnshown()
  /** The list, or the two values of one change by its key. */
  const [open, setOpen] = useState<'list' | number>()
  /** The question came up without anybody asking for it. */
  const [byItself, setByItself] = useState(false)
  const deciding = left.filter(({ needsYou }) => needsYou)
  const waiting = left.filter(({ needsYou, state }) => !needsYou && state === 'only_here')
  const clashing = left.filter(isClashing).find(({ key }) => key === open)

  useEffect(() => {
    const asked = new Set<number>()
    const onChange = () => {
      for (const text of store.takeDone()) toast({ text, stays: true })
      const all = store.unshown()
      for (const one of all.filter(isOnlySaid)) {
        if (asked.has(one.key)) continue
        asked.add(one.key)
        const about = store.basics()
        // It stays until somebody has read it: nothing else in the window says it.
        if (about) toast({ text: words.isNotSaved(nameOfChange(one.op, about, store.calledNow)), note: one.says, wrong: true, stays: true })
        one.drop()
      }
      // Somebody has changed the same just before. That is asked at once, if nothing else is
      // going on. Else the bar says it, until they come to it.
      const [first, ...others] = all.filter(({ needsYou }) => needsYou)
      if (!isClashing(first) || asked.has(first.key)) return
      asked.add(first.key)
      if (others.length === 0 && !isBusy()) {
        setByItself(true)
        setOpen(first.key)
      }
    }
    onChange()
    return store.subscribe(onChange)
  }, [store])

  // A text of the owner's that lost against what is there is put away. That is said until
  // somebody has read it, with the way back: nothing else in the window shows that text.
  useEffect(
    () =>
      store.onPutAway(({ what, field, text, undo }) => {
        const about = store.basics()
        const op = { edit: [{ what, changes: [{ field, from: null, to: text }] }] }
        toast({
          text: words.putAway,
          ...(about && { note: words.itWas(nameOfChange(op, about, store.calledNow)) }),
          stays: true,
          action: { name: words.undo, icon: 'undo', onPress: undo },
        })
      }),
    [store],
  )

  // What the owner chose and nobody can read any more is left out by the server. That is said
  // once for each, and stays until somebody has read it.
  const { unread } = basics
  useEffect(() => {
    for (const name of unread) {
      if (toldUnread.has(name)) continue
      toldUnread.add(name)
      toast({ text: words.keptCantBeRead(name), note: words.isLeftOut, wrong: true, stays: true })
    }
  }, [unread])

  // The menu of the Mac asks for a page. If nobody took that, the address would be loaded anew,
  // and what isn't saved would be gone.
  useEffect(() => {
    const onGo = (event: Event) => {
      if (event.defaultPrevented || !pageAddress(event) || !store.hasUnsaved()) return
      event.preventDefault()
      toast({ text: words.windowStays, icon: 'blocked' })
    }
    window.addEventListener('nonlinear:go', onGo)
    return () => {
      window.removeEventListener('nonlinear:go', onGo)
    }
  }, [store])

  // The screen says the no by itself, so the bar doesn't. Without a word here the red button would
  // seem to do nothing.
  useEffect(() => {
    const onLeaving = ({ detail }: Event & { detail?: unknown }) => {
      // The store may hear of it after this.
      queueMicrotask(() => {
        const { how, state } = (detail ?? {}) as { how?: unknown; state?: unknown }
        // Quick Add has words of its own for that.
        if (state !== 'needs_you' || how === 'stayed' || how === 'last' || window.location.pathname === '/quick') return
        // What stands beside the line has a key below 0. Files are among those, and say it themselves.
        const no = store.unsaved().find(({ key, needsYou }) => key > 0 && needsYou)
        if (!no || store.unshown().some(({ needsYou }) => needsYou)) return
        toast({ text: words.windowStays, note: no.says, icon: 'blocked' })
      })
    }
    window.addEventListener('nonlinear:leaving', onLeaving)
    return () => {
      window.removeEventListener('nonlinear:leaving', onLeaving)
    }
  }, [store])

  const close = () => {
    setOpen(undefined)
  }
  const [first] = deciding
  // What it was opened for may have been saved meanwhile. Then the next one doesn't open it.
  if (open === 'list' ? deciding.length + waiting.length === 0 : open !== undefined && !clashing) close()
  const bar = (
    <NotSavedBar
      count={deciding.length}
      waiting={waiting.length}
      onLook={() => {
        setByItself(false)
        setOpen(deciding.length === 1 && waiting.length === 0 && isClashing(first) ? first.key : 'list')
      }}
    />
  )
  return (
    <>
      {open === undefined && bar}
      <NotSavedList
        isOpen={open === 'list'}
        onClose={close}
        lines={[...deciding, ...waiting].map((one) => ({
          id: one.key,
          what: nameOfChange(one.op, basics, store.calledNow),
          ...(one.before !== undefined && { before: one.before }),
          says: one.says,
          texts: writtenIn(one.op).map(({ key, text }) => ({ name: nameOfKey(key), text })),
          ...(callName(one.op) === 'code_draft' && {
            onCopy: () => { copyLater('the draft', Promise.resolve(writtenIn(one.op)[0]?.text ?? '')) },
          }),
          ...(one.canDrop && {
            // One press, and a while to take it back.
            onDrop: () => {
              const undo = one.drop()
              toast({
                text: words.wasLetGo(nameOfChange(one.op, basics, store.calledNow)),
                note: one.mayBeDone ? words.mayBeSaved : words.wontBeSaved,
                action: {
                  name: words.undo,
                  icon: 'undo',
                  onPress: () => {
                    const why = undo()
                    if (why) toast({ text: why })
                  },
                },
              })
            },
          }),
          ...(one.needsYou && one.canAgain && !isClashing(one) && store.standing().is !== 'over' && { onAgain: one.again }),
          ...(isClashing(one) && {
            onBoth: () => {
              setByItself(false)
              setOpen(one.key)
            },
          }),
        }))}
      />
      {clashing && <Clash key={clashing.key} one={clashing} onClose={close} until={bar} byItself={byItself} />}
    </>
  )
}

/** `until`: what stands there until the question can be asked. `byItself`: nobody asked for it. */
function Clash({ one, onClose, until, byItself }: { one: Clashing; onClose: () => void; until: React.ReactNode; byItself: boolean }) {
  const store = useStore()
  // The thing that the conflict is about: a call can change the same field of several.
  const what = one.both.what ?? changesOf(one.op).find(({ change }) => change.field === one.both.field)?.what
  return what && 'issue' in what ? (
    <ClashOnIssue one={one} id={store.calledNow(what.issue)} onClose={onClose} until={until} byItself={byItself} />
  ) : (
    <ClashElsewhere one={one} onClose={onClose} />
  )
}

/** Of anything but an issue the store says itself what is there now, and nobody knows who it was. */
function ClashElsewhere({ one, onClose }: { one: Clashing; onClose: () => void }) {
  const { about, now } = one.both
  const [first] = useState(now)
  const sub = (
    <>
      {about}.{!same(first, now) && <> {words.changedAgain}</>}
    </>
  )
  return <BothOf one={one} now={now} sub={sub} onClose={onClose} />
}

/** What is there, who put it there and when, all as one load brought them. */
interface Moment {
  now: JsonValue
  last: HistoryLine | undefined
}

/** Of an issue the window loads anew what is there, and the history says who it was. The
    refusal is from an earlier moment: somebody may have changed the field again since, and the
    question may be looked at much later. So nothing of the refusal is shown but the owner's own
    value. If the issue can't be loaded, the refusal is all there is. */
function ClashOnIssue({ one, id, onClose, until, byItself }: { one: Clashing; id: string; onClose: () => void; until: React.ReactNode; byItself: boolean }) {
  const store = useStore()
  const { field } = one.both
  const row = useRow(id)
  const seen = useAnswer({ view: { id } }, { issues: [id] })
  // As the server has it. What the owner has changed besides and what still waits would stand
  // there under somebody else's name.
  const view = useSyncExternalStore(store.subscribe, () => store.said({ view: { id } })) as typeof seen
  const lines = useAnswer({ window: { history: { by: 'everyone', issue: id, before: null, limit: 50 } } }, { issues: [id] })
  // The first one that was shown, and the one that is shown now.
  const [shown, setShown] = useState<{ first: Moment; now: Moment }>()
  const cantLoad = view.isGone || view.problem !== undefined || lines.isGone || lines.problem !== undefined
  // Only what the two answers say of the same moment. Between them nothing may have happened:
  // else the name could be of one change and the text of another.
  const hasBoth = view.answer !== undefined && lines.answer !== undefined
  const unknown = hasBoth && (view.at === undefined || lines.at === undefined)
  const isOneMoment = hasBoth && !unknown && view.at === lines.at
  // Something happened between the two, to this issue or to something else. No word of the
  // stream may bring them anew then, so they are asked for once more.
  useEffect(() => {
    if (hasBoth && !unknown && view.at !== lines.at) store.lookAgain([id])
  }, [store, id, hasBoth, unknown, view.at, lines.at])
  // Whoever is typing by now isn't interrupted by a question that comes late by itself. The
  // bar stays, and from there it is one press.
  const isLate = byItself && !shown && isOneMoment && isBusy()
  useEffect(() => {
    if (isLate) onClose()
  }, [isLate, onClose])
  if (isOneMoment && !isLate && view.answer && lines.answer) {
    // `null` is a value too: no estimate, no area.
    const loaded = store.issueValue(field, view.answer)
    // Of a field that nothing here loads, all there is to show is the refusal's value. That is
    // of an earlier moment, so no name and no time of today stand beside it.
    const now = loaded === undefined ? one.both.now : loaded
    const last = loaded === undefined ? undefined : lines.answer.find(({ what }) => what === `issue.${field}`)
    if (!shown || !same(shown.now.now, now) || shown.now.last?.event !== last?.event) {
      setShown({ first: shown?.first ?? { now, last }, now: { now, last } })
    }
  }
  const title = seen.answer?.title ?? row?.title
  const sub = (
    <>
      {id}
      {title !== undefined && (
        <>
          , <Words>{title}</Words>
        </>
      )}
      .{shown && !same(shown.first.now, shown.now.now) && <> {words.changedAgain}</>}
    </>
  )
  if (shown) return <BothOf one={one} now={shown.now.now} last={shown.now.last} sub={sub} onClose={onClose} />
  if (cantLoad || unknown) return <BothOf one={one} now={one.both.now} sub={sub} onClose={onClose} />
  return until
}

function BothOf({
  one: { both, says, answer, op },
  now,
  last,
  sub,
  onClose,
}: {
  one: Clashing
  /** What is shown as being there. The answer is for this value. */
  now: JsonValue
  last?: HistoryLine | undefined
  /** What it is about, with its full stop. */
  sub: React.ReactNode
  onClose: () => void
}) {
  const basics = useBasics()
  const today = useClock((now) => new Date(now).toLocaleDateString('sv'))
  const { field, mine } = both
  const fields = useLook(field === 'own' ? { fields: { team: null } } : undefined, { parts: ['fields', 'teams', 'trash'] })?.answer
  const name = nameOfField(field)
  const decide = (which: 'mine' | 'theirs' | 'both') => () => {
    answer(which, now)
    onClose()
  }
  const claim = field === 'status' ? claimIn(now) : null
  const wasClaimed = field === 'status' && claimIn(both.now) !== null
  const title = claim ? words.hasNow(claim.crew, both.about) : wasClaimed ? words.nobodyNow(both.about) : titleOf(name, last)
  const usual = { isOpen: true, onClose, title }
  const whoAndWhen = last ? <>{last.by === 'owner' ? words.youElsewhere : whoOf(last)}, <Ago at={last.at} /></> : words.savedThere
  if (isTyped(field) && typeof now === 'string' && typeof mine === 'string') {
    return (
      <BothValues
        {...usual}
        about={sub}
        texts={[
          {
            title: words.thereNow,
            face: faceOf(last, basics.crew),
            note: whoAndWhen,
            text: now,
            press: words.keepTheirs,
            onPress: decide('theirs'),
          },
          {
            title: words.yours,
            face: <Portrait name="You" owner size={32} silent />,
            note: words.notSavedYet,
            text: mine,
            press: words.useMine,
            onPress: decide('mine'),
          },
        ]}
        onBoth={decide('both')}
      />
    )
  }
  // Two lists of lines that somebody wrote, each line by itself.
  const describe = (values: JsonValue) => {
    if (field !== 'own' || !mine || typeof mine !== 'object' || Array.isArray(mine)) return linesOf(values)
    return Object.keys(mine).map((key) => {
      const value = values && typeof values === 'object' && !Array.isArray(values) ? values[key] : null
      const f = fields?.find(({ id }) => String(id) === key)
      const label = f?.name ?? `Field ${key}`
      if (value == null) return `${label}: No value`
      if (f?.kind === 'person') {
        const who = value === 0 ? 'You' : [...basics.crew, ...basics.retired].find(({ id }) => id === value)?.name
        return `${label}: ${who ?? 'Unavailable'}`
      }
      return `${label}: ${f ? wordsOf(f, value as OwnValue) : JSON.stringify(value)}`
    }).join('\n')
  }
  const [linesNow, myLines] = [describe(now), describe(mine)]
  if (linesNow !== undefined && myLines !== undefined) {
    return (
      <BothValues
        {...usual}
        about={sub}
        texts={[
          {
            title: words.thereNow,
            face: faceOf(last, basics.crew),
            note: whoAndWhen,
            text: linesNow,
            press: words.keepTheirs,
            onPress: decide('theirs'),
          },
          {
            title: words.yours,
            face: <Portrait name="You" owner size={32} silent />,
            note: words.notSavedYet,
            text: myLines,
            press: words.useMine,
            onPress: decide('mine'),
          },
        ]}
      />
    )
  }
  const there = nameOfValue(field, now, basics, today)
  const direct = field === 'status' && mine === null
  const picked = direct ? undefined : nameOfValue(field, mine, basics, today)
  const statuses = basics.teams.flatMap(({ statuses }) => statuses)
  const from = statuses.find(({ id }) => id === statusNumber(now))
  const to = statuses.find(({ id }) => id === mine)
  const ends = claim && (direct || (from && to && from.id !== to.id && endsClaim(from.kind, to.kind)))
  return (
    <BothValues
      {...usual}
      // If the two have no names, only the server's own sentence says what this is about.
      sub={claim || wasClaimed ? <>{sub} {direct && nameOfChange(op, basics)}</> : there === undefined ? says : sub}
      answers={[
        {
          press: there === undefined ? words.keepTheirs : words.keep(there),
          note: claim || wasClaimed ? words.itIsThere : last ? <>{whoOf(last)} set it <Ago at={last.at} />.</> : words.itIsThere,
          icon: iconOf(field, now),
          onPress: decide('theirs'),
        },
        {
          press: picked === undefined || there === undefined ? words.changeAnyway : words.changeTo(picked),
          note: ends ? words.endsClaim : words.youWanted,
          icon: iconOf(field, mine),
          onPress: decide('mine'),
        },
      ]}
    />
  )
}

/** A list of lines as a text, one below the other. Nothing if it is no such list. */
function linesOf(value: unknown): string | undefined {
  if (!Array.isArray(value)) return undefined
  const lines = value.map((one: unknown) => {
    if (typeof one === 'string') return one
    if (typeof one !== 'object' || !one || !('text' in one) || typeof one.text !== 'string') return undefined
    return 'met' in one && one.met != null ? words.met(one.text) : one.text
  })
  return lines.every((line) => line !== undefined) ? lines.join('\n') : undefined
}

function titleOf(name: string, last: HistoryLine | undefined): string {
  if (!last) return words.anotherByNow(name)
  return last.by === 'owner' ? words.inAnotherWindow(name) : words.beforeYou(whoOf(last), name)
}

const whoOf = ({ by }: HistoryLine) => (by === 'owner' ? words.you : by === 'system' ? words.nonlinear : by)

function faceOf(last: HistoryLine | undefined, crew: readonly { name: string; portrait: string | null }[]) {
  if (!last || last.by === 'system') return <OurPortrait size={32} silent />
  // Their own portrait stands on the other side, for what they wrote in this window.
  if (last.by === 'owner') return <ElsewherePortrait size={32} />
  return <Portrait name={last.by} face={crew.find(({ name }) => name === last.by)?.portrait} size={32} silent />
}

const iconOf = (field: Field, value: unknown) =>
  field === 'priority' && typeof value === 'number' ? <PriorityMark level={value} size={20} silent /> : undefined
