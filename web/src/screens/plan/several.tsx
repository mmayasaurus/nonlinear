import { useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { useClock } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Choices } from '../../parts/choices.tsx'
import { textOf, type Drafting, type Sending } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { useGoesAway, useSentIt } from '../../parts/hanging.ts'
import { TextLink } from '../../parts/link.tsx'
import { listed } from '../../parts/listed.ts'
import { Words } from '../../parts/long-words.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Refused } from '../../parts/refused.tsx'
import { StatusMark } from '../../icons/marks.tsx'
import { Sheet, SheetHead, toTheTop } from './frame.tsx'
import type { FailedAnswer, FailedView, FailedWay, GoalView, MainFailsView, MainWay } from './made-of.ts'
import { Pieces } from './pieces.tsx'
import { Besides, Held, RunButtons, type RunButtonsProps } from './plan-runs.tsx'
import { FaceOf, nameOf, type Everybody } from './who.tsx'
import { atTime, failedDraft, fromTo, groupsOf, isDone, leadsInWords, oneLine, quoted, timesOf, type LeadName } from './words.ts'

interface SeveralProps<W extends string> {
  title: string
  about: ReactNode
  /** What the owner has to know before the answer: what was tried, or what fails. */
  children: ReactNode
  /** `isBusy`: an answer is on its way, and nothing of it changes any more. */
  answers: (isBusy: boolean) => Parameters<typeof Choices<W>>[0]['choices']
  way: W | null
  onWay: (way: W) => void
  /** Why it can't be sent yet, although an answer is chosen. */
  first?: string | undefined
  /** That a choice was taken back, and why. */
  lost?: string | undefined
  /** A field beside the button. Without it: what to do first. */
  field?: ReactNode
  sending: Sending | undefined
  off: string | undefined
  onDo: (way: W, then: () => void) => void
}

/** A question with several answers, one below the other. None is chosen beforehand, and nothing
    happens before the button. */
function Several<W extends string>({ title, about, children, answers, way, onWay, first, lost, field, sending, off, onDo }: SeveralProps<W>) {
  const isGoing = sending?.isSaving ?? false
  // The server has it, and the page doesn't show so yet.
  const [isTaken, setTaken] = useState(false)
  const sent = useSentIt(isGoing)
  const box = useGoesAway<HTMLElement>(toTheTop, sent.isOwn)
  const isBusy = isGoing || isTaken
  const send = () => {
    if (way === null || isBusy || off !== undefined || first !== undefined) return
    sent.sent()
    onDo(way, () => {
      sent.taken()
      setTaken(true)
    })
  }
  return (
    <section ref={box} className="lead-several" aria-label="A question for you">
      <h3>
        <Icon name="waiting" size={20} color="ask" />
        <span><Words>{title}</Words></span>
      </h3>
      <p className="lead-several-about">{about}</p>
      {children}
      <Choices label="What now?" hideLabel choices={answers(isBusy)} value={way} onChange={(one) => { if (!isBusy) onWay(one) }} off={off} />
      <p className="lead-several-lost" role="status">{lost}</p>
      <div className="lead-several-foot" onInput={sent.typed}>
        {field}
        <Button look="primary" size="tall" isDisabled={way === null} isPending={isBusy} off={way === null ? undefined : (off ?? first)} onPress={send}>Do that…</Button>
        {!field && way === null && <small>Pick one first.</small>}
      </div>
      <Refused isKept={field !== undefined}>{sending?.refused}</Refused>
    </section>
  )
}

interface AskedPageProps extends Omit<RunButtonsProps, 'goal'>, Everybody {
  goal: GoalView
  lead: LeadName
  face: string | null
  writing: Drafting
  /** The answer. What came of the buttons above it is in `saving`. */
  sending: Sending | undefined
  onTalk: () => void
}

/** A page that asks something, and below that what goes on meanwhile. "Pause" and "Stop everything"
    stand where they do on the page of a plan that runs. */
function AskedPage({ goal, pieces, lead, face, crew, ownerName, saving, off, onPause, onGoOn, onStop, onTalk, sub, waits = [], children }: Omit<AskedPageProps, 'writing' | 'sending'> & { sub: string; waits?: readonly string[]; children: ReactNode }) {
  // Nobody works on what is asked about.
  const others = pieces.filter(({ issue }) => !waits.includes(issue))
  const isHeld = goal.state === 'paused' || goal.state === 'stopped'
  const meanwhile = others.filter((one) => !isDone(one))
  const groups = goal.state === 'stopped' ? groupsOf(others, 'stopped') : meanwhile.length === 0 ? [] : [{ key: 'meanwhile', title: 'Meanwhile', sub: isHeld ? '' : sub, pieces: meanwhile }]
  return (
    <Sheet>
      <SheetHead {...{ lead, face, onTalk }} size={44} over={<Words>{leadsInWords(lead, goal.state, pieces)}</Words>} title={goal.text}>
        <span className="lead-top-acts"><RunButtons {...{ goal, saving, off, onPause, onGoOn, onStop }} pieces={others} /></span>
      </SheetHead>
      <Held {...{ goal, saving }} />
      {children}
      <Pieces groups={groups} goal={goal.state} all={pieces} {...{ crew, ownerName }}>
        <Besides {...{ goal, crew, ownerName }} />
      </Pieces>
    </Sheet>
  )
}

/** Whether it is what the orchestrator would do. It says so, and chooses nothing. */
const would = (lead: LeadName, isIt: boolean) => (isIt ? ` ${lead.start} would do this.` : '')
const Sign = ({ name }: { name: 'write' | 'close' | 'person' | 'undo' }) => <span className="lead-several-sign"><Icon name={name} size={22} color="mut" /></span>

interface PlanFailedProps extends AskedPageProps {
  failed: FailedView
  onAnswer: (answer: FailedAnswer, then: () => void) => void
}

/** An issue that didn't work after several tries: what was tried, and what now. */
export function PlanFailed(props: PlanFailedProps) {
  const { failed } = props
  return (
    <AskedPage {...props} sub="nothing else has stopped" waits={[failed.issue, ...failed.needed_by]}>
      <Failed key={failedDraft(failed, 'way')} {...props} />
    </AskedPage>
  )
}

const LOST = 'Whoever you chose isn’t in the crew any more. Choose again.'
const ways: readonly FailedWay[] = ['again', 'give', 'change', 'leave_out', 'myself']

function Failed({ failed, lead, crew, ownerName, writing, sending, off, onAnswer }: PlanFailedProps) {
  const { issue, title, who, tries, hint, suggest, instead, needed_by: needed, would: pick } = failed
  const [way, to, typed] = (['way', 'to', 'hint'] as const).map((part) => writing.drafts[failedDraft(failed, part)]?.text)
  const others = crew.filter(({ id }) => id !== who)
  const picked = others.find(({ id }) => String(id) === to)
  const isHere = crew.some(({ id }) => id === who)
  // Whoever was chosen isn't there any more. Nobody else takes their place without a word.
  const isLost = (way === 'give' && to !== undefined && to !== '' && !picked) || (way === 'again' && !isHere)
  const chosen = isLost ? null : (ways.find((one) => one === way) ?? null)
  // As long as its card isn't chosen, it shows whom the orchestrator would take.
  const given = picked ?? (chosen === 'give' ? undefined : others.find(({ id }) => id === suggest?.who))
  const set = (part: 'way' | 'to' | 'hint', text: string) => { writing.write(failedDraft(failed, part), text) }
  const times = useClock((now) => tries.map(({ began_at: from, ended_at: until }) => fromTo(from, until, now)).join('\n')).split('\n')
  const doer = nameOf(who, crew)
  const isSuggested = given !== undefined && given.id === suggest?.who
  return (
    <Several<FailedWay>
      title={`${issue} failed ${timesOf(tries.length)}. What now?`}
      about={<Words>{`${isHere ? doer : 'Somebody who isn’t in the crew'} worked on ${quoted(title)}. After ${tries.length === 1 ? 'one try' : `${timesOf(tries.length).replace(/ times$/, '').replace('twice', 'two')} tries`} you decide.`}</Words>}
      way={chosen}
      onWay={(one) => {
        // Who it is, is what stands there in this moment, and not what is proposed later.
        if (one === 'give') set('to', given ? String(given.id) : '')
        set('way', one)
      }}
      first={chosen === 'give' && !given ? 'Choose somebody first' : undefined}
      lost={isLost ? LOST : undefined}
      {...{ sending, off }}
      field={
        <Field label="A hint" hideLabel look="medium" placeholder="Add a hint, if you have one" value={typed ?? ''} onChange={(text) => { set('hint', oneLine(text)) }} />
      }
      onDo={(one, then) => {
        const kept = (['way', 'to', 'hint'] as const).map((part) => [failedDraft(failed, part), textOf(writing, failedDraft(failed, part))] as const)
        onAnswer({ way: one, to: one === 'give' ? (given?.id ?? null) : null, hint: (typed ?? '').trim() }, () => {
          for (const [name, text] of kept) writing.putAway(name, text)
          then()
        })
      }}
      answers={(isBusy) => [
        { id: 'again', isDisabled: !isHere, name: `Let ${doer} try once more${hint === null ? '' : ', in this way'}`, note: (hint === null ? '' : quoted(hint)) + would(lead, pick === 'again'), icon: <FaceOf {...{ who, crew, ownerName }} size={30} /> },
        {
          id: 'give', name: 'Give it to somebody else',
          note: `${(isSuggested ? quoted(suggest.why) : given?.strengths) ?? ''}${isSuggested ? would(lead, pick === 'give') : ''}`.trim(),
          icon: given ? <FaceOf who={given.id} {...{ crew, ownerName }} size={30} /> : <Sign name="person" />,
          isDisabled: others.length === 0,
          ...(others.length > 0 && {
            end: (
              <Picker
                label="Who gets it"
                size="medium"
                none="Choose somebody"
                caret
                off={off}
                isDisabled={isBusy}
                search={others.length > 8 ? 'Find somebody' : undefined}
                choices={others.map(({ id, name, strengths }) => ({ id, name, ...(strengths.trim() !== '' && { note: strengths }) }))}
                value={given?.id ?? null}
                says={given?.name}
                onChange={(id) => {
                  set('to', String(id))
                  set('way', 'give')
                }}
              />
            ),
          }),
        },
        { id: 'change', name: 'Change what is asked for', note: (instead === null ? '' : `For example: ${quoted(instead)}`) + would(lead, pick === 'change'), icon: <Sign name="write" /> },
        { id: 'leave_out', name: 'Leave it out', note: (needed.length === 0 ? 'Nothing else needs it.' : `${listed(needed)} ${needed.length === 1 ? 'needs it, so it waits' : 'need it, so they wait'}.`) + would(lead, pick === 'leave_out'), icon: <Sign name="close" /> },
        { id: 'myself', name: 'I’ll look at it myself', note: `${issue} waits until you say so.${would(lead, pick === 'myself')}`, icon: <Sign name="person" /> },
      ]}
    >
      <ol className="lead-tries" aria-label="What was tried">
        {tries.map(({ number, says }, i) => (
          <li key={number}>
            <span aria-hidden="true">{number}</span>
            <p><Words>{quoted(says)}</Words></p>
            <small>{times[i]}</small>
          </li>
        ))}
      </ol>
    </Several>
  )
}

export const mainDraft = ({ since }: Pick<MainFailsView, 'since'>, part: 'way' | 'to' = 'way') => `main ${String(since?.pull ?? 0)} ${part}`

interface MainFailsProps extends AskedPageProps {
  fails: MainFailsView
  onAnswer: (way: MainWay, then: () => void) => void
}

/** The main branch fails a check: what is held for that, for whom, and how to go on. */
export function MainFails(props: MainFailsProps) {
  return (
    <AskedPage {...props} sub="everybody goes on working">
      <Main key={mainDraft(props.fails)} {...props} />
    </AskedPage>
  )
}

function Main({ fails, lead, crew, ownerName, writing, sending, off, onAnswer }: MainFailsProps) {
  const { since, checks, mender, would: pick } = fails
  const [way, to] = (['way', 'to'] as const).map((part) => writing.drafts[mainDraft(fails, part)]?.text)
  const set = (part: 'way' | 'to', text: string) => { writing.write(mainDraft(fails, part), text) }
  const time = useClock((now) => (since === null ? '' : atTime(since.at, now)))
  const mends = crew.find(({ id }) => id === mender)?.name
  const all: readonly MainWay[] = ['mend', 'take_back', 'myself']
  const answers = [
    ...(mender !== null && mends !== undefined ? [{ id: 'mend' as const, name: `Let ${mends} mend it first`, note: `As one more step, before all others.${would(lead, pick === 'mend')}`, icon: <FaceOf who={mender} {...{ crew, ownerName }} size={30} /> }] : []),
    ...(since !== null ? [{ id: 'take_back' as const, name: `Take pull request ${String(since.pull)} back`, note: `As one more step too, in a new pull request. Nothing is overwritten.${would(lead, pick === 'take_back')}`, icon: <Sign name="undo" /> }] : []),
    { id: 'myself' as const, name: 'I’ll look at it myself', note: `Nothing is merged until you say so.${would(lead, pick === 'myself')}`, icon: <Sign name="person" /> },
  ]
  // Whoever was chosen isn't there any more, or another one took their place. Nobody else takes it without a word.
  const isLost = way === 'mend' && (mender === null || mends === undefined || to !== String(mender))
  const chosen = isLost ? null : (all.find((one) => one === way && answers.some(({ id }) => id === one)) ?? null)
  return (
    <Several<MainWay>
      title={checks.length < 2 ? 'The main branch fails a check. What now?' : `The main branch fails ${String(checks.length)} checks. What now?`}
      about={
        <>
          All agents build on this branch.{since !== null && ` It has failed since pull request ${String(since.pull)} was merged ${time}.`}
          <span>Nothing more is merged until this is mended.</span>
        </>
      }
      way={chosen}
      onWay={(one) => {
        // Who mends it is whoever stood there in this moment, and not whoever takes their place later.
        if (one === 'mend' && mender !== null) set('to', String(mender))
        set('way', one)
      }}
      lost={isLost ? LOST : undefined}
      answers={() => answers}
      {...{ sending, off }}
      onDo={(one, then) => {
        const kept = (['way', 'to'] as const).map((part) => [mainDraft(fails, part), textOf(writing, mainDraft(fails, part))] as const)
        onAnswer(one, () => {
          for (const [name, text] of kept) writing.putAway(name, text)
          then()
        })
      }}
    >
      <ul className="lead-checks" aria-label="What fails">
        {checks.map(({ name: check, says, href }) => (
          <li key={check}>
            <StatusMark kind="stuck" size={18} silent />
            <p><strong><Words>{check}</Words></strong> <span><Words>{says}</Words></span></p>
            {href !== null && <TextLink href={href} look="words">See it on GitHub</TextLink>}
          </li>
        ))}
      </ul>
    </Several>
  )
}
