import { useRef, useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { Ago, dayInWords } from '../../parts/ago.tsx'
import { BothValues } from '../../parts/both-values.tsx'
import { Boxes } from '../../parts/boxes.tsx'
import { Button } from '../../parts/button.tsx'
import { dayAt } from '../../parts/days.ts'
import { Dialog } from '../../parts/dialog.tsx'
import { textOf } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { few } from '../../parts/listed.ts'
import { Words } from '../../parts/long-words.tsx'
import { number } from '../../parts/number.ts'
import { Opens } from '../../parts/numbers.tsx'
import { Refused } from '../../parts/refused.tsx'
import { useThrowAway } from '../../parts/thrown-away.ts'
import { WhileHere } from '../../parts/while-here.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import { OWNER, whoName } from '../issues/words.tsx'
import type { Facts, Health, PlannedProject, ProjectUpdate, UpdateDraft, UpdateEvery } from '../planning/made-of.ts'
import { HealthWord, MoreLine, SMALL, type DraftsOver, type OnShowIssues } from '../planning/pieces.tsx'
import { capital, counted, everyWords, healthName, hours, lateSteps, lateWords } from '../planning/words.ts'
import { useNarrow } from '../usage/narrow.ts'
import { anewWords, useAnew } from './anew.ts'
import { asMarkdown } from './as-markdown.ts'
import { Said, type OnVersions } from './latest.tsx'
import { PlanWays, type PlanWay } from './ways.tsx'
import './overview.css'
import './updates.css'

/** What is sent: the health that was chosen, and the words. `draft`: the one that it began with. */
export interface WrittenUpdate {
  draft: number | null
  health: Health
  text: string
}

export interface UpdatesProps {
  planned: PlannedProject
  crew: readonly CrewView[]
  /** Like "2026-12-26": the day that it is for the whole workspace, and not that of the Mac. */
  today: string
  ways: readonly PlanWay[]
  onWay: (way: PlanWay) => void
  /** What an agent or the owner has written so far, and isn't out. */
  draft: UpdateDraft | null
  suffix?: string
  chooseDraft?: ReactNode
  publication?: { reading: number | null; open: (id: number | null) => void }
  onCorrect?: (revision: number, health: Health, text: string, clear: (revision: number) => void) => Promise<unknown>
  /** What was counted since the last one that is out. Nothing while the numbers come. */
  since: Facts | null
  /** Those that are out, the newest first. */
  earlier: readonly ProjectUpdate[]
  /** Brings some that are older than those, and gives back what ends once they are there. Nothing if there are none. */
  onOlder?: (() => Promise<unknown>) | undefined
  /** How often one is asked for. Without it nobody asks. */
  every?: UpdateEvery | undefined
  /** What the owner is writing here, under `update` and `update health`. */
  writing: DraftsOver
  /** What was sent from here before somebody looked at something else and came back. */
  onItsWay?: 'publish' | 'keep' | 'discard' | undefined
  /** Both give back what ends with the server's answer, with a yes or a no. */
  onPublish: (update: WrittenUpdate) => Promise<unknown>
  /** `unsaved`: what stands in the fields and isn't in the draft yet. It goes into it first, so Undo brings that back too. */
  onDiscard?: (draft: number, unsaved: { health: Health; text: string } | null) => Promise<unknown>
  onKeep: (update: WrittenUpdate) => Promise<unknown>
  /** Puts it where ⌘V finds it, and says so. */
  onCopy: (markdown: string) => void
  /** Opens where it is set how often an update is asked for. */
  onEvery?: (() => void) | undefined
  onShowIssues: OnShowIssues
  onVersions?: OnVersions | undefined
  off?: string | undefined
}

const healths: readonly Health[] = ['on_track', 'at_risk', 'off_track']
const choices = healths.map((id) => ({ id, name: healthName(id), show: <HealthWord health={id} size={15} /> }))

/** The view `Updates` of a project's `Plan`: the next update, being written beside what Nonlinear
    counted, and those that are out. */
export function Updates(props: UpdatesProps) {
  // Another project begins anew.
  return <Inside key={props.planned.project.id} {...props} />
}

function Inside(props: UpdatesProps) {
  const { planned: { project, steps }, crew, today, ways, onWay, draft, since, earlier, onOlder, every, writing, onItsWay, onCopy, onEvery, onShowIssues, off } = props
  const WORDS = `update${props.suffix ?? ''}`
  const HEALTH = `update health${props.suffix ?? ''}`
  const [isNarrow, watch] = useNarrow(SMALL)
  const [last] = earlier
  const behind = lateSteps(steps, today)
  const lastDay = last ? dayAt(last.at) : null
  const field = useRef<HTMLTextAreaElement>(null)
  const publish = useRef<HTMLButtonElement>(null)
  const discardButton = useRef<HTMLButtonElement>(null)
  const [sending, setSending] = useState<'publish' | 'keep' | 'discard' | null>(null)
  const going = sending ?? onItsWay ?? null
  /** One that is out, and that somebody reads again. */
  const [local, showLocal] = useState<number | null>(null)
  const { reading: readingId, open: setReading } = props.publication ?? { reading: local, open: showLocal }
  const reading = earlier.find((one) => one.id === readingId)
  const [refused, setRefused] = useState<{ how: 'publish' | 'keep' | 'discard'; why: string; of: string } | null>(null)
  const { before, isJustNow, onSeen, onSent } = useAnew(draft, WORDS)
  const drop = useThrowAway({ ...writing, write: writing.writeOver, isOnItsWay: () => going !== null })
  const shown = draft?.text ?? ''
  const text = textOf(writing, WORDS, shown)
  const written = writing.drafts[HEALTH]?.text
  /** Chosen here, or by whoever wrote the draft. Never by Nonlinear. */
  const health = healths.find((one) => one === written) ?? draft?.health ?? null
  const isReady = health !== null && text.trim() !== ''
  /** The draft that these words began with is another one by now, or was published. Until somebody has chosen, a press
      would put them over words that they haven't read, or publish a second update. */
  const isOther = going === null && isOtherDraft(writing, shown, WORDS)
  const unsure = off ?? (!isOther ? undefined : draft ? 'Choose between the two drafts first' : 'Choose whether to keep your text first')
  // Whoever has words of their own in the field is told about the others below it, and can look at both.
  const anew = draft && before && (writing.drafts[WORDS] === undefined || draft.health !== before.health) ? anewWords(draft, before) : null

  /** Nothing is sent in the moment after a change, and whoever pressed hears why. */
  const isTooSoon = (how: 'publish' | 'keep' | 'discard') => {
    if (!isJustNow()) return false
    setRefused({ how, of: WORDS, why: 'This draft changed just before you pressed. Check it, then try again.' })
    return true
  }
  const send = (how: 'publish' | 'keep') => {
    if (health === null || going !== null || !isReady || isOther || isTooSoon(how)) return
    setRefused(null)
    setSending(how)
    const finishSent = onSent(how === 'publish' ? null : { health, text })
    const over = () => { setSending(null) }
    Promise.resolve()
      .then(() => props[how === 'publish' ? 'onPublish' : 'onKeep']({ draft: draft?.id ?? null, health, text }))
      .then(() => {
        // Its fields are empty then, and the button turns itself off.
        if (how === 'publish' && document.activeElement === publish.current) field.current?.focus()
        // What was written on after a press on Publish belongs to the next update, which has no draft yet.
        writing.putAway(WORDS, text, how === 'publish' ? '' : text)
        writing.putAway(HEALTH, health, how === 'publish' ? '' : health)
        finishSent(true)
        over()
      }, (wrong: unknown) => {
        finishSent(false)
        setRefused({ how, of: WORDS, why: wrong instanceof Error && wrong.message ? wrong.message : 'Couldn’t send.' })
        over()
      })
  }
  const discard = () => {
    if (!props.onDiscard || !draft || going !== null || unsure || isTooSoon('discard')) return
    setSending('discard')
    setRefused(null)
    const finish = onSent(null)
    const unsaved = health !== null && text.trim() !== '' && (text !== draft.text || health !== draft.health) ? { health, text } : null
    props.onDiscard(draft.id, unsaved).then(() => {
      if (document.activeElement === discardButton.current) field.current?.focus()
      writing.putAway(WORDS, text, '')
      writing.putAway(HEALTH, written ?? '', '')
      finish(true)
      setSending(null)
    }, (why: unknown) => {
      finish(false)
      setSending(null)
      setRefused({ how: 'discard', of: WORDS, why: why instanceof Error ? why.message : 'Couldn’t discard the draft.' })
    })
  }
  const copy = () => {
    if (since) onCopy(asMarkdown({ project: project.name, day: today, since: lastDay, health, behind: health === 'on_track' ? behind : [], text, facts: since }))
  }
  const counts = since && <Counted facts={since} lastDay={lastDay} today={today} isShort={isNarrow} onShowIssues={onShowIssues} />

  return (
    <>
      <PlanWays way="updates" ways={ways} onWay={onWay} />
      <div ref={watch} className="overview updates" data-alone={ways.every((way) => way === 'updates') || undefined}>
        <div className="overview-main">
          <section aria-label="Next update">
            <h2>Update for {dayInWords(today, today, 'plain')}</h2>
            {props.chooseDraft && <WhileHere returnTo={() => field.current}>{props.chooseDraft}</WhileHere>}
            {draft && <WrittenBy draft={draft} crew={crew} onShowIssues={onShowIssues} />}
          </section>
          <section aria-label="Project health">
            <h3>Project health</h3>
            <Boxes
              label="Project health"
              look="wide"
              off={off}
              choices={choices}
              value={health}
              onChange={(to) => {
                onSeen()
                if (going === null && to === (draft?.health ?? '')) writing.throwAway(HEALTH)
                else writing.writeOver(HEALTH, to, draft?.health ?? '')
              }}
            />
            {/* Both stand there. Neither what somebody says nor what was counted changes the other. */}
            <div role="status">
              {health === 'on_track' && behind.map((step) => (
                <p key={step.id} className="update-late">
                  <Icon name="calendar" size={17} color="prog" />
                  <span>The milestone <strong><Words>{step.name}</Words></strong> {lateWords(step, today)} The update will show both the missed due date and your “On track” rating.</span>
                </p>
              ))}
            </div>
          </section>
          <section aria-label="Update text">
            <h3>Update text</h3>
            <Field
              label="Update text"
              hideLabel
              lines={isNarrow ? 4 : 7}
              value={text}
              off={off}
              inputRef={field}
              onChange={(to) => {
                onSeen()
                if (going === null && to === shown) writing.throwAway(WORDS)
                else writing.writeOver(WORDS, to, shown)
              }}
            />
            <p role="status" className="update-anew">{anew !== null && <Words>{anew}</Words>}</p>
            {isOther && draft && <Changed words={WORDS} draft={draft} crew={crew} writing={writing} shown={shown} onSeen={onSeen} onDrop={() => { drop([WORDS, HEALTH]) }} returnTo={() => field.current} />}
            {isOther && !draft && (
              <WhileHere role="status" className="update-changed" returnTo={() => field.current}>
                <p>The saved draft is gone. Your text is still here.</p>
                <Button look="text" onPress={() => { writing.throwAway(WORDS); writing.writeOver(WORDS, text, '') }}>Use text for next update</Button>
                <Button look="text" onPress={() => { drop([WORDS, HEALTH]) }}>Discard edited text</Button>
              </WhileHere>
            )}
          </section>
          {isNarrow && counts}
          <div className="update-send">
            <div className="update-ways">
              <Button ref={publish} look="primary" size="tall" off={unsure} isPending={going === 'publish'} isDisabled={!isReady && going === null} onPress={() => { send('publish') }}>Publish</Button>
              {draft && props.onDiscard && <WhileHere returnTo={() => field.current}>
                <Button ref={discardButton} size="tall" look="quiet" off={unsure} isPending={going === 'discard'} onPress={discard}>Discard draft</Button>
              </WhileHere>}
              <Button size="tall" off={unsure} isPending={going === 'keep'} isDisabled={!isReady && going === null} onPress={() => { send('keep') }}>Save draft</Button>
              <Button look="quiet" icon="docs" isDisabled={text.trim() === '' || since === null} onPress={copy}>Copy as Markdown</Button>
            </div>
            <Refused what={refused?.how === 'discard' ? 'Draft not discarded.' : refused?.how === 'publish' ? 'Not published.' : 'Not saved.'} isKept>{refused?.of === WORDS ? refused.why : undefined}</Refused>
          </div>
          {every && onEvery && <MoreLine count={1} about={`${everyWords(every)} Change the schedule.`} off={off} onPress={onEvery} />}
        </div>
        <aside aria-label="Update details" className="overview-side">
          {!isNarrow && counts}
          {earlier.length > 0 && (
            <section aria-label="Earlier updates" className="update-earlier">
              <h3>Earlier updates</h3>
              <ul>
                {earlier.map((one) => (
                  <li key={one.id} data-key={one.id}><HealthWord health={one.health} /><span><Button look="text" size="small" label={`Read the update from ${dayInWords(dayAt(one.at), today, 'plain')}`} onPress={() => { setReading(one.id) }}>{dayInWords(dayAt(one.at), today, 'plain')}</Button>{Boolean(one.previous?.length) && ' · Edited'}</span></li>
                ))}
              </ul>
              {onOlder && <Older onOlder={onOlder} off={off} />}
            </section>
          )}
        </aside>
      </div>
      {reading && <Published key={reading.id} update={reading} close={() => { setReading(null) }} drop={drop} {...props} />}
    </>
  )
}

function Published({ update, close, today, crew, writing, onShowIssues, onVersions, onCopy, onCorrect, off, drop }: UpdatesProps & { update: ProjectUpdate; close: () => void; drop: (names: readonly string[]) => void }) {
  const field = useRef<HTMLTextAreaElement>(null)
  const editButton = useRef<HTMLButtonElement>(null)
  const [saving, save] = useState(false)
  const [why, refused] = useState<string>()
  const words = `correction ${String(update.id)}`
  const rating = `${words} health`
  const isBegun = [words, rating].some((name) => writing.drafts[name] !== undefined)
  const [isOpen, edit] = useState(false)
  // What was typed on while it was being saved stays in the field.
  const editing = isOpen || isBegun
  const text = textOf(writing, words, update.text)
  const health = healths.find((one) => one === writing.drafts[rating]?.text) ?? update.health
  const changed = [words, rating].some((name) => {
    const mine = writing.drafts[name]
    return mine && mine.from !== String(update.revision)
  })
  const unchanged = text === update.text && health === update.health
  const keep = (name: string, value: string, published: string) => {
    if (!saving && !changed && value === published) writing.throwAway(name)
    else writing.writeOver(name, value, String(update.revision))
  }
  const send = () => {
    if (saving || changed || !onCorrect || update.revision === undefined) return
    save(true)
    refused(undefined)
    onCorrect(update.revision, health, text, (revision) => {
      // These two are kept by the number of the version that they change.
      writing.putAway(words, text, String(revision))
      writing.putAway(rating, health, String(revision))
    }).then(() => {
      edit(false)
      save(false)
    }, (error: unknown) => {
      save(false)
      refused(error instanceof Error ? error.message : 'Couldn’t save. Try again.')
    })
  }
  return (
    <Dialog title={`Update for ${dayInWords(dayAt(update.at), today, 'plain')}`} isOpen onClose={close} close="Close" width={560}
      actions={editing
        ? <WhileHere className="update-ways" returnTo={() => editButton.current}>
          <Button look="quiet" isDisabled={saving} onPress={() => {
            if (isBegun) drop([words, rating])
            refused(undefined)
            edit(false)
          }}>{isBegun ? 'Discard changes' : 'Cancel'}</Button>
          <Button look="primary" isPending={saving} off={off} isDisabled={!saving && (changed || !text.trim() || unchanged)} onPress={send}>Save changes</Button>
        </WhileHere>
        : <>
          <Button look="quiet" icon="docs" onPress={() => { onCopy(update.text) }}>Copy update</Button>
          {onCorrect && update.revision !== undefined && <Button ref={editButton} off={off} onPress={() => { edit(true) }}>Edit update…</Button>}
        </>}>
      <div className="update-whole">
        {editing && <>
          <Boxes label="Project health" look="wide" choices={choices} value={health} off={off} onChange={(value) => { keep(rating, value, update.health) }} />
          <Field label="Update text" lines={7} value={text} off={off} inputRef={field} autoFocus onChange={(value) => { keep(words, value, update.text) }} />
          <Refused what="Changes not saved." isKept>{why}</Refused>
          {changed && <WhileHere role="status" returnTo={() => field.current}>
            <p>This update changed while you were writing. Review the published version below.</p>
            <Button onPress={() => {
              writing.throwAway(words)
              writing.throwAway(rating)
              writing.writeOver(words, text, String(update.revision))
              writing.writeOver(rating, health, String(update.revision))
            }}>Keep my changes</Button>
          </WhileHere>}
        </>}
        {(!editing || changed) && <Said {...{ update, today, crew, onShowIssues, onVersions }} />}
      </div>
    </Dialog>
  )
}

function Older({ onOlder, off }: { onOlder: () => Promise<unknown>; off: string | undefined }) {
  const [isLoading, setLoading] = useState(false)
  const [refused, setRefused] = useState<string>()
  return (
    // With the oldest one the button goes, and the last line has the focus.
    <WhileHere returnTo={(section) => section.querySelector<HTMLElement>('li:last-child button')}>
      <Button size="small" look="quiet" off={off} isPending={isLoading} onPress={() => {
        setLoading(true)
        setRefused(undefined)
        onOlder().catch((why: unknown) => { setRefused(why instanceof Error && why.message ? why.message : 'Try again.') }).finally(() => { setLoading(false) })
      }}>Show earlier updates</Button>
      <Refused what="Couldn’t load earlier updates.">{refused}</Refused>
    </WhileHere>
  )
}

function Who({ name, crew, size }: { name: string; crew: readonly CrewView[]; size: number }) {
  return <Portrait name={whoName(name)} face={crew.find((one) => one.name === name)?.portrait} owner={name === OWNER} size={size} silent />
}

function WrittenBy({ draft: { drafted_by, at, done_since }, crew, onShowIssues }: { draft: UpdateDraft; crew: readonly CrewView[]; onShowIssues: OnShowIssues }) {
  const count = done_since.length
  const more = `${number(count)} more ${count === 1 ? 'issue' : 'issues'}`
  return (
    <p className="update-who">
      <Who name={drafted_by} crew={crew} size={20} />
      <span>
        <Words>{whoName(drafted_by)}</Words> wrote this draft <Ago at={at} />.
        {count > 0 && <> <Opens label={`${more} completed since the draft: show issues`} onPress={() => { onShowIssues(done_since, 'Finished since the draft was written') }}>{more}</Opens> {count === 1 ? 'was' : 'were'} completed since then.</>}
      </span>
    </p>
  )
}

/** Whether the words in the field began with another draft than the one that is there. */
function isOtherDraft(writing: DraftsOver, shown: string, words: string): boolean {
  const mine = writing.drafts[words]
  return mine !== undefined && mine.from !== shown && mine.text !== shown
}

/** Whoever wrote the draft has changed it while the owner was writing here. The owner's words stay
    in the field, and both can be looked at. */
function Changed({ words: WORDS, draft, crew, writing, shown, onSeen, onDrop, returnTo }: { words: string; draft: UpdateDraft; crew: readonly CrewView[]; writing: DraftsOver; shown: string; onSeen: () => void; onDrop: () => void; returnTo: () => HTMLElement | null }) {
  const [isOpen, setOpen] = useState(false)
  const mine = writing.drafts[WORDS]
  if (mine === undefined) return null
  const pick = (by: () => void) => () => {
    by()
    onSeen()
    setOpen(false)
  }
  const who = capital(whoName(draft.drafted_by))
  return (
    <WhileHere role="status" className="update-changed" returnTo={returnTo}>
      <p><Words>{`${who} changed the draft while you were editing. Your changes are still here.`}</Words></p>
      <Button look="text" onPress={() => { setOpen(true) }}>Compare both</Button>
      <BothValues
        title={`${who} changed the draft while you were editing`}
        isOpen={isOpen}
        onClose={() => { setOpen(false) }}
        returnTo={returnTo}
        texts={[
          { title: 'Current', face: <Who name={draft.drafted_by} crew={crew} size={32} />, note: <>{who}, <Ago at={draft.at} /></>, text: draft.text, press: 'Keep saved draft', onPress: pick(onDrop) },
          { title: 'Yours', face: <Who name={OWNER} crew={crew} size={32} />, note: 'Not saved yet', text: mine.text, press: 'Use mine', onPress: pick(() => { writing.throwAway(WORDS); writing.writeOver(WORDS, mine.text, shown) }) },
        ]}
      />
    </WhileHere>
  )
}

interface CountedProps {
  facts: Facts
  lastDay: string | null
  today: string
  /** In one line, without the issues by name. */
  isShort: boolean
  onShowIssues: OnShowIssues
}

/** What Nonlinear counted. It goes along as it is. */
function Counted({ facts, lastDay, today, isShort, onShowIssues }: CountedProps) {
  const since = lastDay === null ? 'Since the project began' : `Since the last update, on ${dayInWords(lastDay, today, 'plain')}`
  const worked = hours(facts.worked ?? 0)
  return (
    <section aria-label="Counted by Nonlinear" className="update-counts" data-short={isShort || undefined}>
      <h3>Counted by Nonlinear</h3>
      {!isShort && <p className="plan-quiet">{since}</p>}
      <ul>
        {counted(facts).map(({ issues, what }) => (
          <li key={what}>
            {issues.length === 0 ? <span className="update-none"><strong>0</strong> {what}</span> : (
              <Opens label={`${number(issues.length)} ${what}, ${since.charAt(0).toLowerCase()}${since.slice(1)}: show the issues`} onPress={() => { onShowIssues(issues, `${capital(what)}, since ${lastDay === null ? 'the project began' : 'the last update'}`) }}>
                <strong>{number(issues.length)}</strong> <span>{what}</span>
              </Opens>
            )}
            {!isShort && issues.length > 0 && <span className="update-which"><Words>{few(issues)}</Words></span>}
          </li>
        ))}
      </ul>
      {!isShort && <p className="plan-quiet update-stays">{worked !== '' && `${worked}. `}These figures are included automatically and can’t be edited.</p>}
    </section>
  )
}
