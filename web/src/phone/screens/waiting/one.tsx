import { useState, type ReactNode } from 'react'
import { Icon } from '../../../icons/icon.tsx'
import { FromOutside, StatusMark } from '../../../icons/marks.tsx'
import { OurPortrait } from '../../../icons/portraits.tsx'
import { Ago, useClock, When, when } from '../../../parts/ago.tsx'
import { ACCEPTED, textOf, type Drafting, type Sending } from '../../../parts/drafts.ts'
import { Field } from '../../../parts/field.tsx'
import { Words } from '../../../parts/long-words.tsx'
import { Markdown } from '../../../parts/markdown.tsx'
import { answerDraft, askKey, askOfDraft, choiceOf, questionOf, quoted } from '../../../parts/question.tsx'
import { Refused } from '../../../parts/refused.tsx'
import { checkDrafts, checkKey, linesLeft } from '../../../parts/verdict.tsx'
import { useThrowAway } from '../../../parts/thrown-away.ts'
import { YouWereWriting } from '../../../parts/you-were-writing.tsx'
import { goneFrom } from '../../../screens/issue/gone.ts'
import { finished, noticeOf, saidNothing, whoWrote, type WaitingThing } from '../../../screens/waiting/sort.ts'
import type { AskView } from '../../../wire/AskView.ts'
import type { AttachmentView } from '../../../wire/AttachmentView.ts'
import type { DoneMeans } from '../../../wire/DoneMeans.ts'
import type { IssueView } from '../../../wire/IssueView.ts'
import { atTime, things, type Around, type Waits } from '../../around.ts'
import { Face, Who, type Faces } from '../../parts/crew-face.tsx'
import { Goes } from '../../parts/goes.tsx'
import { Big, Say } from '../../parts/press.tsx'
import { kindOfProof, Proof, type ProofState } from '../../parts/proof.tsx'
import { Back, Screen, Small } from '../../parts/screen.tsx'
import { Sheet } from '../../parts/sheet.tsx'
import { Write } from '../../parts/write.tsx'
import { NothingWaits, OnItsWay, waitsFor } from './waiting.tsx'
import './waiting.css'

/** The answer that was given a moment ago. An agent goes on from an answer, so there is no Undo
    for it later. That is why it waits a little before it goes. */
export interface Going {
  /** Of this one answer. The same question can be answered once more. */
  id: string
  to: string
  answer: string
  /** For how long it waits, as it is set on this phone. */
  seconds: number
  /** The question is open again. An answer in own words comes back into its draft, before anything
      that was written there since: it is nowhere else then. */
  onTakeBack: () => void
}

/** Where somebody is who goes through all of it. */
export interface Through {
  /** Counted from 1. */
  at: number
  of: number
  /** Where "Later" leads: to the next one, or to the end. */
  later: string
}

export interface OneProps {
  around: Around
  thing: WaitingThing
  crew: Faces
  through?: Through | undefined
  /** Every answer that still waits, the newest first. Each goes when its own time is over. */
  going?: readonly Going[] | undefined
  /** The drafts of the issue that it is about, as `useDrafts` gives them. */
  writing: Drafting
  /** How far the answer to this thing has come, and to no other: else the Mac's no to one answer
      stands at the next question. Keep it by `thing.key` for each thing that something was sent
      about, as `sendingOf` in src/gallery/phone.tsx does. One `useSend()` for the whole page isn't
      enough: it sends nothing else while the first answer is on its way.

      Give no `key` to `WaitingOne`, or to what stands around it. It begins anew for each thing by
      itself. And it holds the place in which VoiceOver hears what happened, which only works as
      long as that is the same place. */
  sending: Sending
  /** `then` puts away what was written, once it is safe on the phone. */
  onAnswer: (ask: number, answer: string, then: () => void) => void
  /** "Yes, I said that": the same words, now from the owner. */
  onMine: (ask: number) => void
  /** "That's not what I said." It goes out at once, because the agent goes on meanwhile. */
  onNotMine: (ask: number) => void
  /** A notice of Nonlinear's own is closed. */
  onClose: (ask: number) => void
  /** `finishedAt` says which piece of work was seen. If it is another one by then, the Mac
      accepts nothing, and `late` is given. */
  onCheck: (check: { issue: string; finishedAt: number; pass: boolean; text: string }, then: () => void) => void
  proof: (file: AttachmentView) => ProofState
  onFetch: (file: AttachmentView) => void
  onOpen: (file: AttachmentView, url: string) => void
  /** The owner has just said that an answer wasn't theirs. */
  isNotMine?: boolean
  /** The accept came too late: the work was finished again after the owner had looked. */
  late?: { saw: string } | undefined
}

/** One thing that waits, with everything to answer it where the thumb is. */
export function WaitingOne(props: OneProps) {
  return (
    <>
      {/* VoiceOver only reads words that come into something that it knows already, and the page
          below may be another one with them. */}
      <p className="unseen" role="status">{whatHappened(props)}</p>
      <TheOne key={props.thing.key} {...props} />
    </>
  )
}

/** What has just happened, for VoiceOver. */
function whatHappened({ thing, isNotMine = false, late, going }: OneProps): string {
  const [newest] = going ?? []
  const sent = newest ? `${newest.answer}. ${goesTo(newest)}.` : ''
  switch (thing.kind) {
    case 'question': return isNotMine ? `${notYours(thing.ask.crew ?? 'An agent')} ${IS_OPEN}` : sent
    case 'check': return late ? `${NOTHING} ${anew(finished(thing.issue).by ?? 'Somebody')}` : sent
    case 'over': return OVER
    default: return sent
  }
}
const IS_OPEN = 'The question is open again.'
const NOTHING = 'Nothing was accepted.'
const OVER = 'This no longer needs your attention.'
const notYours = (who: string) => `${who} is told that you didn’t say that.`
const anew = (who: string) => `${who} finished this again after your review. Here’s the latest version.`
const goesTo = ({ to, seconds }: Going) => `Goes to ${to} in ${String(seconds)} ${seconds === 1 ? 'second' : 'seconds'}`

/** `drop`: throws words away, see `TheOne`. */
type Inside = OneProps & { drop: (name: string) => void }

function TheOne(outer: OneProps) {
  const { thing } = outer
  // The way back to words that were thrown away stays for as long as somebody is at this thing,
  // also if its page becomes another one: an answer was taken back, or the Mac has it.
  const props: Inside = { ...outer, drop: useThrowAway(outer.writing) }
  // Another one, or the same one asked anew, begins anew: nothing is carried over.
  switch (thing.kind) {
    case 'notice': return <Notice key={thing.key} {...props} ask={thing.ask} />
    case 'question': return <Question key={askKey(thing.ask)} {...props} ask={thing.ask} />
    case 'check': return <Check key={checkKey(thing.issue.id, finished(thing.issue).finishedAt)} {...props} issue={thing.issue} />
    case 'said': return <Said key={askKey(thing.ask)} {...props} ask={thing.ask} />
    case 'over': return <Over key={askKey(thing.ask)} {...props} ask={thing.ask} />
  }
}

/** After the last one. The way back is the tab bar's, and the answers that are still going can
    be taken back here too. */
export function WaitingEnd({ around, left, going }: { around: Around; left: number; going?: readonly Going[] | undefined }) {
  return (
    <Screen
      label="Waiting on you"
      head={<Back to={around.to.waiting}>Waiting</Back>}
      isLowPlain
      low={<Big look="yes" href={around.to.waiting}>{left === 0 ? 'Done' : `Back to ${left === 1 ? 'it' : 'them'}`}</Big>}
    >
      <div className="one"><GoesOut going={going} /></div>
      {left === 0 ? <NothingWaits /> : (
        <div className="one">
          <h1>That’s everything</h1>
          <Small>{things(left)} {left === 1 ? 'waits' : 'wait'} until later. {left === 1 ? 'It stays' : 'They stay'} where {left === 1 ? 'it is' : 'they are'}.</Small>
        </div>
      )}
    </Screen>
  )
}

function Head({ around, through }: Pick<OneProps, 'around' | 'through'>) {
  return (
    <Back
      to={around.to.waiting}
      right={through && (
        <>
          <span className="one-of">{through.at} of {through.of}</span>
          {through.at < through.of && <Say href={through.later}>Later</Say>}
        </>
      )}
    >
      Waiting
    </Back>
  )
}

function Told({ children, end }: { children: ReactNode; end?: ReactNode }) {
  return <div className={end ? 'told told-end' : 'told'}>{children}{end}</div>
}

function GoesOut({ going = [] }: Pick<OneProps, 'going'>) {
  return going.map((one) => (
      <Goes key={one.id}>
        <Told end={<Say isStrong label={`Undo: ${one.answer}`} onPress={one.onTakeBack}>Undo</Say>}>
          <StatusMark kind="done" size={21} silent />
          <span><strong><Words>{one.answer}</Words></strong><br /><Words>{goesTo(one)}</Words></span>
        </Told>
      </Goes>
  ))
}

function faceOf({ crew }: OneProps, name: string) {
  return <Face name={name} crew={crew} size={48} />
}

// ---------- A question ----------

function Question(props: Inside & { ask: AskView }) {
  const { around, through, going, ask, writing, drop, sending, onAnswer, isNotMine = false } = props
  const who = ask.crew ?? 'An agent'
  const name = answerDraft(ask.id)
  const text = textOf(writing, name)
  const { asked, more } = questionOf(ask.question)
  const picked = ask.pick === null ? null : choiceOf(ask.pick).answer
  // The advice stands first, because that is the one that the thumb is for.
  const choices = ask.choices.map(choiceOf).sort((a, b) => Number(b.answer === picked) - Number(a.answer === picked))
  const waits = waitsFor(around.waits, `ask-${String(ask.id)}`)
  const answer = (words: string, then: () => void = () => undefined) => {
    if (!sending.isSaving) onAnswer(ask.id, words, then)
  }
  return (
    <Screen
      label={asked}
      head={<Head around={around} through={through} />}
      low={waits ? <Taken waits={waits} around={around} /> : (
        <Goes key="open">
          {choices.map(({ answer: words, why }) => (
            <Big
              key={words}
              look={words === picked ? 'yes' : 'other'}
              isPending={sending.isSaving}
              note={[words === picked && `${who}’s pick`, why].filter(Boolean).join('. ') || undefined}
              onPress={() => { answer(words) }}
            >
              {words}
            </Big>
          ))}
          <Write
            label={choices.length > 0 ? 'Or write your own answer' : 'Your answer'}
            value={text}
            onChange={(now) => { writing.write(name, now) }}
            sending={sending}
            onSend={() => { answer(text.trim(), () => { writing.putAway(name, text) }) }}
          />
        </Goes>
      )}
    >
      <div className="one">
        <GoesOut going={going} />
        {isNotMine && (
          <Told><Icon name="undo" size={21} color="acc" /><span><Words>{notYours(who)}</Words> <strong>{IS_OPEN}</strong></span></Told>
        )}
        <Who face={faceOf(props, who)} says={`${who} is asking`}>
          {ask.issue !== null && `${ask.issue}, `}
          {ask.reopened_at === null ? <Ago at={ask.asked_at} /> : isNotMine ? 'open again just now' : <>open again <Ago at={ask.reopened_at} /></>}
        </Who>
        <h1><Words>{asked}</Words></h1>
        {more && <Markdown text={more} />}
        {ask.reason && <Markdown text={quoted(ask.reason)} />}
        {choices.length === 0 && picked !== null && <Small><Words>{`${who} would choose: ${picked}`}</Words></Small>}
        {isNotMine
          ? <Small><Words>{`${who} gets your answer at its next step. History shows what happened in the meantime.`}</Words></Small>
          : ask.meanwhile && <Small>Meanwhile: <Words>{quoted(ask.meanwhile)}</Words></Small>}
        <Unsent ask={ask} writing={writing} drop={drop} hasField={waits === undefined} />
      </div>
    </Screen>
  )
}

/** Own words for an answer that has no field here any more: a choice was pressed instead, or
    somebody else has answered. As long as they have their field it shows nothing. */
function Unsent({ ask, writing, drop, hasField = false }: Pick<Inside, 'writing' | 'drop'> & { ask: AskView; hasField?: boolean }) {
  return <YouWereWriting {...writing} drop={drop} gone={(name) => (!hasField && askOfDraft(name) === ask.id ? 'an answer that wasn’t sent' : null)} />
}

/** What was said here already, and that the Mac doesn't have it yet. */
function Taken({ waits, around }: { waits: Waits; around: Around }) {
  return (
    <Goes key="taken">
      <p className="row-you"><Words>{`You: “${waits.says}”`}</Words></p>
      <OnItsWay waits={waits} around={around} />
      {waits.refused !== undefined && <Refused what="Not accepted.">{waits.refused}</Refused>}
      {waits.again && <Goes><Big onPress={waits.again}>Try again</Big></Goes>}
      {waits.letGo && <Goes><Big look="quiet" onPress={waits.letGo}>Discard</Big></Goes>}
      {waits.takeBack && <Goes><Big icon="undo" onPress={waits.takeBack}>Undo answer</Big></Goes>}
    </Goes>
  )
}

// ---------- A check, with its proof ----------

function Check(props: Inside & { issue: IssueView }) {
  const { around, through, going, issue, writing, drop, sending, onCheck, proof, onFetch, onOpen, late } = props
  const { by, said, at, finishedAt, outside } = finished(issue)
  const who = by ?? 'Somebody'
  const { saw, missing } = checkDrafts(finishedAt)
  const [seen, lacks] = [textOf(writing, saw), textOf(writing, missing)]
  // The Mac has a field for what the owner saw, and the phone none. But what was begun there goes
  // along with Accept, so it has to be seen here. The field stays while somebody empties it.
  const [hasSeen, setHasSeen] = useState(false)
  if (seen !== '' && !hasSeen) setHasSeen(true)
  const [isBack, setBack] = useState(false)
  const day = useClock((now) => when(at, now, 'on'))
  const files = [...new Map(issue.done_means.flatMap(({ attachment }) => (attachment ? [[attachment.id, attachment] as const] : []))).values()]
  const shows = (file: AttachmentView) => <Proof key={file.id} name={file.name} state={proof(file)} mac={around.mac} onFetch={() => { onFetch(file) }} onOpen={(url) => { onOpen(file, url) }} />
  const [first, ...others] = files
  const wrote = whoWrote(issue)
  const left = linesLeft(issue.done_means)
  const waits = waitsFor(around.waits, `check-${issue.id}`)
  return (
    <>
      <Screen
        label={issue.title}
        head={<Head around={around} through={through} />}
        low={waits ? <Taken waits={waits} around={around} /> : (
          <Goes key="open">
            {hasSeen && (
              <div className="write">
                <Field
                  label="What you saw" hideLabel placeholder="What you saw" lines={1} hint="What you saw. Sent when you accept."
                  isReadOnly={sending.isSaving} value={seen} onChange={(now) => { writing.write(saw, now) }}
                />
              </div>
            )}
            {!isBack && <Refused isKept={(lacks + seen).trim() !== ''}>{sending.refused}</Refused>}
            <div className="low-two low-two-one-bigger">
              <Big icon="undo" isPending={sending.isSaving} onPress={() => { setBack(true) }}>{lacks === '' ? 'Send back' : 'Resume draft'}</Big>
              <Big
                look="yes"
                icon="check"
                isPending={sending.isSaving}
                onPress={() => { onCheck({ issue: issue.id, finishedAt, pass: true, text: seen.trim() || ACCEPTED }, () => { writing.putAway(saw, seen) }) }}
              >
                Accept
              </Big>
            </div>
          </Goes>
        )}
      >
        <div className="one">
          <GoesOut going={going} />
          {late && (
            <Told>
              <Icon name="undo" size={21} color="acc" />
              <span>
                <strong>{NOTHING}</strong> <Words>{anew(who)}</Words>
                <br />You had seen: <Words>{quoted(late.saw)}</Words>
              </span>
            </Told>
          )}
          <Who face={faceOf(props, who)} says={`${who} finished this`}>{issue.id}, {day}</Who>
          <h1><Words>{issue.title}</Words></h1>
          {(issue.outside || outside) && <FromOutside />}
          {said && <Markdown text={quoted(said)} outside={outside} />}
          {first && shows(first)}
          {issue.done_means.length > 0 && (
            <section className="means-of-phone">
              <h2>Done means</h2>
              {wrote.all !== undefined && <Small><Words>{`${wrote.all} wrote ${issue.done_means.length === 1 ? 'this line' : 'these lines'}.`}</Words></Small>}
              <ul>
                {issue.done_means.map((line) => <MeansLine key={line.id} line={line} writtenBy={wrote.of(line)}><Small><Words>{howShown(line, first?.id)}</Words></Small></MeansLine>)}
              </ul>
              {left !== null && <Small>{left}</Small>}
            </section>
          )}
          {others.map(shows)}
          <YouWereWriting {...writing} drop={drop} gone={(name) => goneFrom(issue, waits ? null : finishedAt, name)} />
        </div>
      </Screen>
      <Sheet
        title="What is missing?"
        isOpen={isBack && !waits}
        onClose={() => { setBack(false) }}
        close="Cancel"
        foot={
          <Big
            look="yes"
            isDisabled={lacks.trim() === ''}
            isPending={sending.isSaving}
            onPress={() => {
              onCheck({ issue: issue.id, finishedAt, pass: false, text: lacks.trim() }, () => {
                writing.putAway(missing, lacks)
                setBack(false)
              })
            }}
          >
            Send back
          </Big>
        }
      >
        <Field label="What is missing?" hideLabel autoFocus lines={4} value={lacks} onChange={(now) => { writing.write(missing, now) }} />
        <Small>The issue returns to To do. The next person or agent to claim it sees your feedback.</Small>
        <Refused isKept>{sending.refused}</Refused>
      </Sheet>
    </>
  )
}

const inWords = { film: 'a film', picture: 'a picture', pdf: 'a PDF', other: 'a file' }

export const GONE_FILE = 'With a file that’s no longer available'

/** How a line was shown, in a few words. The files stand on the page by themselves, and `first` is
    the one above. */
function howShown({ proof, attachment, gone_file: gone }: DoneMeans, first: number | undefined): string {
  if (proof) return quoted(proof)
  if (!attachment) return gone ? GONE_FILE : 'Shown'
  const what = inWords[kindOfProof(attachment.name)]
  return attachment.id === first ? `See ${what.replace(/^an? /, 'the ')} above` : `With ${what}, ${attachment.name}`
}

/** One line of "Done means". `children`: how it was shown, if it was. */
export function MeansLine({ line: { id, text, met_at: met }, writtenBy, children }: { line: DoneMeans; writtenBy?: string | undefined; children: ReactNode }) {
  return (
    <li data-key={id}>
      <StatusMark kind={met === null ? 'todo' : 'done'} name={met === null ? 'Not shown yet' : 'Shown'} size={22} />
      <div>
        <strong><Words>{text}</Words></strong>
        {writtenBy !== undefined && <Small><Words>{`Written by ${writtenBy}`}</Words></Small>}
        {met === null ? <Small>Not shown yet</Small> : children}
      </div>
    </li>
  )
}

// ---------- An answer that an agent passed on ----------

function Said(props: Inside & { ask: AskView }) {
  const { around, through, ask, writing, drop, sending, onMine, onNotMine, onAnswer } = props
  const who = ask.reported_by ?? 'An agent'
  const { asked, more } = questionOf(ask.question)
  const name = answerDraft(ask.id)
  const text = textOf(writing, name)
  const told = useClock((now) => (ask.answered_at === null ? '' : `, ${when(ask.answered_at, now, 'at')}`))
  const isUnsaid = saidNothing(ask)
  const waits = waitsFor(around.waits, `ask-${String(ask.id)}`)
  return (
    <Screen
      label={asked}
      head={<Head around={around} through={through} />}
      low={waits ? <Taken waits={waits} around={around} /> : (
        <Goes key="open">
          <Big icon="undo" isPending={sending.isSaving} onPress={() => { onNotMine(ask.id) }}>{isUnsaid ? 'I didn’t answer this' : 'That’s not what I said'}</Big>
          {isUnsaid ? (
            // Only that there was an answer, and not what it was. So there is nothing to say yes to.
            <Write
              label="What you answered"
              value={text}
              onChange={(now) => { writing.write(name, now) }}
              sending={sending}
              onSend={() => { onAnswer(ask.id, text.trim(), () => { writing.putAway(name, text) }) }}
            />
          ) : (
            <>
              <Big icon="check" isPending={sending.isSaving} onPress={() => { onMine(ask.id) }}>Yes, I said that</Big>
              <Refused>{sending.refused}</Refused>
            </>
          )}
        </Goes>
      )}
    >
      <div className="one">
        <Who face={faceOf(props, who)} says={isUnsaid ? `${who} says you answered in chat but didn’t include your answer` : `${who} relayed your answer`}>
          {ask.issue !== null && `${ask.issue}, `}<Ago at={ask.answered_at ?? ask.asked_at} />
        </Who>
        <h1><Words>{asked}</Words></h1>
        {more && <Markdown text={more} />}
        {ask.reason && <Markdown text={quoted(ask.reason)} />}
        {!isUnsaid && (
          <>
            <div className="well">
              <Small><Words>{`Your chat reply as reported by ${who}${told}`}</Words></Small>
              <p className="well-words"><Words>{`“${ask.answer ?? ''}”`}</Words></p>
            </div>
            <Small><Words>{`If that’s correct, no action is needed. ${who} will use this answer.`}</Words></Small>
          </>
        )}
        <Unsent ask={ask} writing={writing} drop={drop} hasField={waits === undefined && isUnsaid} />
      </div>
    </Screen>
  )
}

// ---------- A notice of Nonlinear's own, and what is over ----------

function Notice({ around, through, going, ask, sending, onClose }: OneProps & { ask: AskView }) {
  const { what, advice } = noticeOf(ask.question)
  return (
    <Screen
      label={what}
      head={<Head around={around} through={through} />}
      low={<><Big isPending={sending.isSaving} onPress={() => { onClose(ask.id) }}>Close for now</Big><Refused>{sending.refused}</Refused></>}
    >
      <div className="one">
        <GoesOut going={going} />
        <Who face={<OurPortrait size={48} silent />} says="From Nonlinear"><Ago at={ask.asked_at} /></Who>
        <h1><Words>{what}</Words></h1>
        {advice && <Markdown text={advice} />}
      </div>
    </Screen>
  )
}

/** Somebody answered it meanwhile, on the Mac for example. */
function Over(props: Inside & { ask: AskView }) {
  const { around, through, going, ask, writing, drop } = props
  const who = ask.crew ?? 'An agent'
  const at = useClock((now) => (ask.answered_at === null ? '' : ` ${atTime(ask.answered_at, now)}`))
  return (
    <Screen label={OVER.slice(0, -1)} head={<Head around={around} through={through} />}>
      <div className="one">
        <GoesOut going={going} />
        <Told><StatusMark kind="done" size={21} silent /><span><strong>{OVER}</strong></span></Told>
        <Who face={faceOf(props, who)} says={`${who} asked this`}>{ask.issue !== null && `${ask.issue}, `}<When at={ask.asked_at} form="on" /></Who>
        <h1><Words>{questionOf(ask.question).asked}</Words></h1>
        {ask.answer !== null && (
          <div className="well">
            {ask.withdrawn_by === undefined ? <>
              <Small>You answered{at}</Small>
              <p className="well-words"><Words>{`“${ask.answer}”`}</Words></p>
            </> : <Small>Closed{at} because the question was no longer needed</Small>}
          </div>
        )}
        <Unsent ask={ask} writing={writing} drop={drop} />
      </div>
    </Screen>
  )
}
