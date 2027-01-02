import { activeMain, usePaneActive, usePaneSize } from '../../parts/panes/active.ts'
import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button } from '../../parts/button.tsx'
import type { Sending } from '../../parts/drafts.ts'
import { useGoesAway } from '../../parts/hanging.ts'
import { Keys } from '../../parts/keys.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Picker, type PickerChoice } from '../../parts/picker.tsx'
import { restPresses } from '../../parts/press.ts'
import { Refused } from '../../parts/refused.tsx'
import { useStaysShown } from '../../parts/stays-shown.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import { inWords } from '../crew/words.ts'
import { Goes } from '../goes.tsx'
import { SheetHead, toTheTop } from './frame.tsx'
import type { Covers, Doer, GoalView, PieceView, PlanShown } from './made-of.ts'
import { sideBySide, waves } from './waves.ts'
import { FaceOf, nameOf, type Everybody } from './who.tsx'
import { allInSight, commandInSight, stepsOf, type LeadName } from './words.ts'
import './plan.css'

interface BehindYesProps {
  goal: GoalView
  steps: number
  lead: LeadName
  face: string | null
  onTalk: () => void
}

/** The page of the plan while the frame for the yes stands over it. In a small window the frame has
    all of the room. */
export function BehindYes({ goal, steps, lead, face, onTalk }: BehindYesProps) {
  const box = useStaysShown<HTMLDivElement>()
  return (
    <div ref={box} className="lead-behind">
      <SheetHead {...{ lead, face, onTalk }} over={<Words>{`${lead.start}’s plan, ${stepsOf(steps)}`}</Words>} title={goal.text}>
        <span className="lead-waits"><Icon name="waiting" size={18} />Awaiting approval</span>
      </SheetHead>
    </div>
  )
}

/** So long, in milliseconds, a plan has to stand there before anybody can say yes to it. */
const A_LOOK = 600
/** More lines than this of the goal's own "Done means" start folded. */
const FOLD_MEANS = 3
const untouched: Partial<Covers> = {}
const isTooSoon = (since: number) => performance.now() - since < A_LOOK

/** Everything shown in the frame that doesn't change by itself. If any of it changes, what was
    chosen here is forgotten and the frame has to be read anew. */
export function shownKey(shown: PlanShown, crew: readonly CrewView[], ownerName: string): string {
  const { goal, plan, seal, covers, ready } = shown
  const doers = plan.pieces.flatMap(({ who, checked_by: by = null }) => [who, by])
  const ids = [...new Set(doers.filter((one): one is number => typeof one === 'number'))].sort((a, b) => a - b)
  const people = ids.map((id) => {
    const one = crew.find((member) => member.id === id)
    return one ? [id, one.name, one.account, one.portrait] : [id, null]
  })
  const owner = doers.includes('owner') ? ownerName : null
  return JSON.stringify([
    seal,
    goal.text,
    goal.done_means.map(({ text }) => text),
    goal.wishes.map(({ text }) => text),
    plan.costs_money,
    plan.pieces.map(({ key, title, done_means, after, who, checked_by = null }) => [key, title, done_means, after, who, checked_by]),
    covers,
    ready,
    people,
    owner,
  ])
}

/** In the smallest window two of the choices are said shorter. */
const small = window.matchMedia('(max-width: 1000px)')
const onSmall = (tell: () => void) => {
  small.addEventListener('change', tell)
  return () => { small.removeEventListener('change', tell) }
}

interface YesProps extends Everybody {
  shown: PlanShown
  sending: Sending | undefined
  off: string | undefined
  /** The yes is for the plan with this seal and for what `covers` says, and for nothing else. If the
      plan is another one by then, the answer is a no. Call `then` once it counts. */
  onYes: (seal: string, covers: Covers, then: () => void) => void
  /** Closes the frame. That is no yes, and changes nothing. */
  onNo: () => void
}

/** The whole plan, and the yes to it. It belongs into the window that the app draws itself, and gets
    the plan from there: a page that can be written to by others can't start anybody. Nothing in it
    has the keyboard before somebody presses into it, Esc says no, and Enter does nothing. */
export function Yes({ shown, crew, ownerName, sending, off, onYes, onNo }: YesProps) {
  const { goal, plan, seal, ready, used } = shown
  const seen = shownKey(shown, crew, ownerName)
  /** A number that only goes up whenever what stands in the frame changes, so a change that is
      taken back never brings old choices or reading state with it. */
  const [at, setAt] = useState({ seen, rev: 0 })
  if (at.seen !== seen) setAt({ seen, rev: at.rev + 1 })
  const rev = at.seen === seen ? at.rev : at.rev + 1
  const meansId = useId()
  /** What the owner chose here, for what stands in the frame. What they didn't touch is as the plan
      has it, and if anything shown changes nothing is kept. */
  const [own, setOwn] = useState<{ of: number; chosen: Partial<Covers> }>({ of: rev, chosen: untouched })
  const chosen = own.of === rev ? own.chosen : untouched
  const covers = { ...shown.covers, ...chosen }
  const needsUnfold = goal.done_means.length > FOLD_MEANS
  const [unfolded, setUnfolded] = useState<{ of: number; isOpen: boolean; wasRead: boolean }>({ of: rev, isOpen: false, wasRead: false })
  const isMeansOpen = unfolded.of === rev && unfolded.isOpen
  const meansRead = !needsUnfold || (unfolded.of === rev && unfolded.wasRead)
  const means = useRef<HTMLUListElement>(null)
  /** The last of the unfolded lines is in sight right now, for this revision. */
  const [atEnd, setAtEnd] = useState<number | null>(null)
  const isReading = isMeansOpen && !meansRead && atEnd === rev
  const [stepsRead, stepsBox] = useRead(rev, isMeansOpen, (box) => { setAtEnd(isEndIn(box, means.current) ? rev : null) })
  const [restRead, restBox] = useRead(rev)
  // The unfolded lines count as read once their own end has been in sight for as long as a look
  // takes, wherever the steps are. Whoever opens and folds them at once, or only scrolls past,
  // hasn't read them.
  useEffect(() => {
    if (!isReading) return
    const timer = setTimeout(() => {
      // They can have been scrolled away in this very moment.
      if (isEndIn(stepsBox.current, means.current)) setUnfolded((now) => (now.of === rev && now.isOpen ? { ...now, wasRead: true } : now))
      else setAtEnd(null)
    }, A_LOOK)
    return () => { clearTimeout(timer) }
  }, [isReading, rev, stepsBox])
  const isRead = stepsRead && restRead && meansRead
  const needsOpen = !meansRead && !isMeansOpen
  /** What is missing. The lines of "Done means" stand above the steps, so they come first. */
  const unread =
    needsOpen
      ? stepsRead && restRead ? 'Open “Done means” first.' : 'Open “Done means” and scroll to the end first.'
      : isReading
        ? 'Read “Done means” first.'
        : !meansRead
          ? 'Scroll to the end of “Done means” first.'
          : !stepsRead
            ? 'Scroll to the end first.'
            : !restRead
              ? 'Scroll to the end of “What you’re approving” first.'
              : undefined
  /** Which revision's yes counted. Anything else is another question. */
  const [taken, setTaken] = useState<number | null>(null)
  const isBusy = (sending?.isSaving ?? false) || taken === rev
  const since = useRef(0)
  // Anything shown changed, or something else that it covers, is another question.
  useLayoutEffect(() => {
    since.current = performance.now()
    restPresses()
  }, [rev, chosen])
  const paneActive = usePaneActive()
  const onEscape = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (!paneActive) return
    if (event.key !== 'Escape' || event.defaultPrevented || isBusy) return
    onNo()
  })
  useEffect(() => {
    window.addEventListener('keydown', onEscape)
    return () => { window.removeEventListener('keydown', onEscape) }
  }, [])
  const yes = () => {
    if (!isRead || isBusy || off !== undefined || isTooSoon(since.current)) return
    onYes(seal, covers, () => { setTaken(rev) })
  }
  const set = (some: Partial<Covers>) => { setOwn((now) => ({ of: rev, chosen: { ...(now.of === rev ? now.chosen : untouched), ...some } })) }
  const all = waves(plan.pieces, covers.at_once)
  const box = useGoesAway<HTMLElement>(toTheTop)
  // Esc also closes it before anybody has pressed into it. Then nothing had the focus, and the page
  // below has it now.
  useLayoutEffect(() => {
    const it = box.current
    return () => {
      queueMicrotask(() => {
        if (it?.isConnected === false && document.activeElement === document.body) (toTheTop() ?? activeMain())?.focus()
      })
    }
  }, [box])
  const beside = sideBySide(all, covers.at_once)
  return (
    <section
      ref={box}
      role="alertdialog"
      aria-label="Nonlinear asks you"
      className="lead-yes"
      onKeyDownCapture={(event: KeyboardEvent) => {
        // The list that a picker opens stands somewhere else on the page, and has its own Enter.
        if (event.key !== 'Enter' || !event.currentTarget.contains(event.target as Node)) return
        event.preventDefault()
        event.stopPropagation()
      }}
    >
      <header className="lead-yes-head">
        <Icon name="seal" size={19} color="acc" />
        <strong>Nonlinear asks you</strong>
        <span>Nothing has started.</span>
        <span><span>This question appears only in this panel.</span><span>Only here, in this frame.</span></span>
      </header>
      <div className="lead-yes-both">
        <div ref={stepsBox} className="lead-yes-plan" role="group" aria-label="The plan" tabIndex={0}>
          <div>
            <h2>Start this plan?</h2>
            <p className="lead-yes-goal">
              <Words>{allInSight(goal.text)}</Words>
              {goal.wishes.map(({ said, text }) => (
                <span key={said}><span>Your words for everybody: </span><Words>{`“${allInSight(text)}”`}</Words></span>
              ))}
            </p>
            {needsUnfold ? (
              <div className="lead-yes-means">
                <Goes to={stepsBox}>
                  <Button
                    look="text"
                    icon="chevron"
                    aria-expanded={isMeansOpen}
                    {...(isMeansOpen && { 'aria-controls': meansId })}
                    onPress={() => {
                      setUnfolded((now) => ({
                        of: rev,
                        isOpen: !(now.of === rev && now.isOpen),
                        wasRead: now.of === rev && now.wasRead,
                      }))
                    }}
                  >
                    {`Done means (${String(goal.done_means.length)} lines)`}
                  </Button>
                </Goes>
                {isMeansOpen && (
                  <ul ref={means} id={meansId} aria-label="Done means">
                    {goal.done_means.map(({ id, text }) => (
                      <li key={id}><Words>{allInSight(text)}</Words></li>
                    ))}
                  </ul>
                )}
              </div>
            ) : goal.done_means.length > 0 && (
              <div className="lead-yes-means">
                <p><span>Done means: </span><Words>{goal.done_means.map(({ text }) => allInSight(text)).join('; ')}</Words></p>
              </div>
            )}
            <div className="lead-yes-columns lead-yes-titles" aria-hidden="true">
              <span />
              <span>{`${plan.pieces.length === 1 ? 'The only step' : `The ${stepsOf(plan.pieces.length)}, in this order`}${beside === '' ? '' : `. ${beside}`}`}</span>
              <span>Done by</span>
              <span>Checked by</span>
            </div>
            <ol aria-label="The steps">
              {all.flatMap(({ pieces }) => pieces).map((piece) => <Step key={piece.key} {...{ piece, crew, ownerName }} />)}
            </ol>
          </div>
        </div>
        <div ref={restBox} className="lead-yes-covers" role="group" aria-label="What you’re approving" tabIndex={0}>
          <div>
            <h3>What you’re approving</h3>
            <CoversList {...{ covers, set, off }} offered={shown.covers} isDisabled={isBusy} />
            <div className="lead-yes-facts">
              <p>Nonlinear will ask you here before doing anything else.</p>
              {covers.answers && <p>Answers on GitHub stand under your name, marked “Written by an agent”.</p>}
              <p>
                {plan.costs_money ? <strong>Some steps cost extra, even with your plans.</strong> : 'This uses your plans. There’s no extra charge.'}
                {used && ` ${used.steps === 1 ? 'One step like this' : `${inWords(used.steps).replace(/^./, (one) => one.toUpperCase())} steps like these`} used about ${String(used.percent)}% of one week’s plan.`}
              </p>
              {ready !== null && <p>Each new copy of the code begins with <code><Words>{commandInSight(ready)}</Words></code></p>}
            </div>
          </div>
        </div>
      </div>
      <Refused what="Nothing has started.">{sending?.refused}</Refused>
      <footer className="lead-yes-foot">
        <Button size="tall" isDisabled={isBusy} onPress={onNo}>Not now</Button>
        <Button look="primary" size="tall" off={off ?? unread} isPending={isBusy} onPress={yes}>Yes, start</Button>
        <span className="lead-yes-first" role="status">{unread}</span>
        <span className="lead-yes-keys"><Keys press={['esc']} /> says no. <Keys press={['⏎']} /> does nothing here.</span>
      </footer>
    </section>
  )
}

function Step({ piece: { number, title, done_means: means, who, checked_by: by = null }, crew, ownerName }: Everybody & { piece: PieceView & { number: number } }) {
  return (
    <li className="lead-yes-columns">
      <span className="lead-piece-number">{number}</span>
      <div className="lead-yes-step">
        <strong><Words>{allInSight(title)}</Words></strong>
        {means.length > 0 && <p><Words>{`Proven when: ${means.map(allInSight).join('; ')}`}</Words></p>}
      </div>
      <Person who={who} says="Done by" {...{ crew, ownerName }} />
      {by === null ? <span className="lead-yes-who"><span className="lead-yes-by">Checked by</span> <span>Only its own checks</span></span> : <Person who={by} says="Checked by" {...{ crew, ownerName }} />}
    </li>
  )
}

/** Who does it, or who checks it, and on which account. */
function Person({ who, says, crew, ownerName }: Everybody & { who: Doer; says: string }) {
  const account = accountOf(who, crew)
  return (
    <span className="lead-yes-who">
      <FaceOf {...{ who, crew, ownerName }} size={22} />
      <span className="lead-yes-by">{says} </span>
      <span>
        <strong><Words>{allInSight(nameOf(who, crew))}</Words></strong>
        {account !== null && <span><Words>{allInSight(account)}</Words></span>}
      </span>
    </span>
  )
}
const accountOf = (who: Doer, crew: readonly CrewView[]) => (who === 'owner' ? null : (crew.find(({ id }) => id === who)?.account ?? 'No account yet'))

interface CoversListProps {
  covers: Covers
  /** As the plan has it. Its addresses can be taken away here, and no other one comes in. */
  offered: Covers
  set: (some: Partial<Covers>) => void
  off: string | undefined
  /** The yes is on its way. What it covers is what was sent. */
  isDisabled: boolean
}

const numbers = [1, 2, 3, 4, 6, 8, 12]
const lengths = [1, 3, 7, 14, 30]
/** For what can be a number or have no end. */
const NONE = 'none'
const numbered = (all: readonly number[], now: number | null, says: (one: number) => string, none: string): PickerChoice<number | string>[] => [
  ...[...new Set([...all, ...(now === null ? [] : [now])])].sort((a, b) => a - b).map((one) => ({ id: one, name: says(one) })),
  { id: NONE, name: none },
]
const numberOf = (id: number | string) => (typeof id === 'number' ? id : null)

function CoversList({ covers, offered, set, off, isDisabled }: CoversListProps) {
  const row = (name: string, picker: ReactNode) => (
    <div>
      <dt>{name}</dt>
      <dd>{picker}</dd>
    </div>
  )
  const pane = usePaneSize()
  const smallWindow = useSyncExternalStore(onSmall, () => small.matches, () => false)
  const isSmall = pane ? pane.width <= 1000 : smallWindow
  const usual = { look: 'plain', caret: true, none: 'Nothing', side: 'bottom end', off, isDisabled } as const
  return (
    <dl>
      {row('Concurrent agents', (
        <Picker<number | string> {...usual} label="Concurrent agents" choices={numbered(numbers, covers.at_once, (one) => `At most ${String(one)}`, 'No limit')} value={covers.at_once ?? NONE} onChange={(id) => { set({ at_once: numberOf(id) }) }} />
      ))}
      {row('Without asking', (
        <Picker
          {...usual}
          label="Without asking"
          choices={[{ id: 'asks_all', name: 'Nothing', note: 'It asks before each thing.' }, { id: 'in_its_copy', name: 'Everything in its own copy' }, { id: 'everything', name: 'Everything', note: 'Also outside of its own copy of the code.' }]}
          says={isSmall && covers.free === 'in_its_copy' ? 'In its own copy' : undefined}
          value={covers.free}
          width={270}
          onChange={(free) => { set({ free }) }}
        />
      ))}
      {row('The internet', offered.addresses.length === 0 ? <span className="lead-yes-none">Nothing</span> : (
        <Picker
          {...usual}
          label="The internet"
          several
          // None of them is ever hidden behind a number.
          says={covers.addresses.length === 0 ? 'Nothing' : covers.addresses.map(allInSight).join(', ')}
          choices={offered.addresses.map((one) => ({ id: one, name: allInSight(one) }))}
          value={covers.addresses}
          onChange={(addresses) => { set({ addresses }) }}
        />
      ))}
      {row('Merging', (
        <Picker {...usual} label="Merging" choices={[{ id: 'owner_presses', name: 'Approve each merge' }, { id: 'by_itself', name: 'Automatically', note: 'After proof is provided and every check passes.' }]} value={covers.merge} width={270} onChange={(merge) => { set({ merge }) }} />
      ))}
      {row('Answer comments', (
        <Picker {...usual} label="Answer comments" says={isSmall && covers.answers ? 'Of programs' : undefined} choices={[{ id: 'yes', name: 'Only those of programs' }, { id: 'no', name: 'None' }]} value={covers.answers ? 'yes' : 'no'} onChange={(id) => { set({ answers: id === 'yes' }) }} />
      ))}
      {row('Approval expires', (
        <Picker<number | string> {...usual} label="Approval expires" choices={numbered(lengths, covers.yes_days, (one) => `In ${String(one)} ${one === 1 ? 'day' : 'days'}`, 'When the goal is done')} value={covers.yes_days ?? NONE} onChange={(id) => { set({ yes_days: numberOf(id) }) }} />
      ))}
    </dl>
  )
}

/** Whether the last line of a list is in sight in what scrolls around it. Of one that is too long
    for that, its end. */
function isEndIn(box: Element | null, list: Element | null): boolean {
  if (!box || !list?.lastElementChild) return false
  const [around, line] = [box.getBoundingClientRect(), list.lastElementChild.getBoundingClientRect()]
  return around.height > 0 && line.bottom <= around.bottom + 2 && line.bottom - around.top >= Math.min(line.height, around.height / 2) - 2
}

/** Whether somebody has seen the end of something that scrolls. What fits has no end to look for.
    `of`: which revision is shown. If that changes, it has to be read anew.
    `expanded`: whether something folded inside is open right now. Opening measures before it is
    drawn, so what is longer now is never marked read for a frame. `onLook` gets the box each
    time that this is looked at: when it is scrolled, or has another size. */
function useRead(of: number, expanded = false, onLook?: (box: HTMLElement) => void): readonly [boolean, RefObject<HTMLDivElement | null>] {
  const [read, setRead] = useState<number | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const highest = useRef(0)
  const look = useEffectEvent((resized: boolean) => {
    const one = box.current
    if (!one) return
    onLook?.(one)
    if (one.clientHeight <= 0) return
    if (one.scrollTop + one.clientHeight >= one.scrollHeight - 2) {
      highest.current = Math.max(highest.current, one.scrollHeight)
      setRead(of)
    } else if (resized && one.scrollHeight > highest.current + 2) {
      // What was unfolded made the plan longer than what was read.
      setRead(null)
    }
  })
  useLayoutEffect(() => {
    const one = box.current
    if (!one) return
    // It comes here anew for each plan. Whoever stood at the end of the last one hasn't read this one.
    one.scrollTop = 0
    highest.current = 0
    const onScroll = () => { look(false) }
    const sizes = new ResizeObserver(() => { look(true) })
    sizes.observe(one)
    if (one.firstElementChild) sizes.observe(one.firstElementChild)
    one.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      sizes.disconnect()
      one.removeEventListener('scroll', onScroll)
    }
  }, [of])
  useLayoutEffect(() => {
    look(true)
  }, [of, expanded])
  return [read === of, box]
}
