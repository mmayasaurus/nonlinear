import { use, useRef, useState, type ReactNode, type Ref } from 'react'
import { sendKeyCaps, sendKeyHint, sendsHere } from '../keys.ts'
import { whileAway } from './away.ts'
import type { AskView } from '../wire/AskView.ts'
import { Ago } from './ago.tsx'
import { AnyWords } from './any-words.tsx'
import { Button } from './button.tsx'
import { Answer } from './choices.tsx'
import { letGoOfNo, textOf, type Drafting, type Sending } from './drafts.ts'
import { Field } from './field.tsx'
import { useGoesAway, type ReturnTo, useSentIt } from './hanging.ts'
import { Words } from './long-words.tsx'
import { Markdown } from './markdown.tsx'
import { AllOff } from './off.tsx'
import type { AnswerOnItsWay } from './on-its-way.ts'
import { Refused } from './refused.tsx'
import { useSendGuard, useSendWith } from './send-with.ts'
import './question.css'

/** The name of the draft of an answer, among the drafts of its issue. */
export function answerDraft(ask: number): string {
  return `answer ${String(ask)}`
}

/** The question that a draft was an answer to, by the draft's name. Nothing for any other
    draft. For `gone` of `YouWereWriting`: the words stay when the question is answered. */
export function askOfDraft(name: string): number | null {
  const [, id] = /^answer (\d+)$/.exec(name) ?? []
  return id === undefined ? null : Number(id)
}

/** A chat may have older questions that haven’t been loaded yet. */
export function goneAnswer(one: AskView | undefined, more: boolean) {
  if (!one) return more ? null : 'as an answer to a question that is over'
  return one.answer === null ? null : `as an answer to “${questionOf(one.question).asked}”, which is over`
}

/** A choice as an agent wrote it: its first line is the answer, and the rest explains it.
    Two choices are the same if their first lines are. */
export function choiceOf(choice: string): { answer: string; why: string } {
  const [answer = '', ...why] = choice.split('\n')
  return { answer: answer.trim(), why: why.join(' ').trim() }
}

/** The first paragraph of a question is asked in big letters. What comes after it is text. */
export function questionOf(question: string): { asked: string; more: string } {
  const [asked = '', ...more] = question.trim().split('\n')
  return { asked: asked.trim(), more: more.join('\n').trim() }
}

/** What stands as it is in a sentence of ours. A list or a title would look odd in quotes. */
export function quoted(text: string): string {
  return /[\r\n]|^\s*(?:[-*+>#|]|\d+[.)])\s/.test(text) ? text : `“${text}”`
}

export interface QuestionProps {
  ask: AskView
  /** The drafts of the issue that it is about, as `useDrafts(ask.issue)` gives them. One of
      Nonlinear's own notices is about no issue: `ask.issue` is `null` then, and its drafts go
      under the question itself, ``useDrafts(ask.issue ?? `ask-${ask.id}`)``, in the way the
      store names everything that is no issue. What is written here is the draft
      `answerDraft(ask.id)`. */
  writing: Drafting
  /** How far the answer has come, as `useSend()` gives it. One `useSend()` for each question,
      never one for the page: put the question into a component of its own that calls it, and
      give that `key={askKey(ask)}` where it is used. Else the server's no to one answer
      stands at the next question, and two questions on a page turn each other off. */
  sending: Sending
  /** The answer that is on its way, as the store knows it: `answerOnItsWay(useUnsaved(), ask.id)`.
      `sending` forgets it when somebody looks at something else and comes back. Then the
      question would look as if nothing had been sent, and a second answer would go out. */
  onItsWay: AnswerOnItsWay | undefined
  /** Sends the answer, with the `send` of the same `useSend()`:
      `(answer, then) => send({ owner: { answer: { ask: ask.id, answer } } }, then)`.
      `then` has to be called once the server has it, and not before. It puts away what was
      written, unless somebody has written on meanwhile. */
  onAnswer: (answer: string, then: () => void) => unknown
  /** Says that it isn't needed any more, with the same `send` and the same `then`. Without it the
      question can only be answered. */
  onNotNeeded?: ((then: () => void) => unknown) | undefined
  /** Why nothing can be sent now. What is written can still be written. */
  off?: string | undefined
  /** Before the name of who asks: a `Portrait`. */
  face?: ReactNode
  /** Below that name: the issue as a link, where the page isn't about that issue anyway. */
  about?: ReactNode
  /** The page says who asks by itself. */
  hideWho?: boolean
  /** Where its decisions are kept: an issue without a project has those of its team. */
  kept?: 'project' | 'team'
  /** The answer that it has already, if this is "Answer it again". */
  was?: string | null
  /** The choices stand side by side where there is room. */
  beside?: boolean
  /** Where the focus goes when the question goes away while somebody writes in it. */
  returnTo?: ReturnTo
}

/** An open question of an agent, with everything to answer it right here: its choices, own
    words, and what happens then. The same box on every page.

    What is written stays a draft until the server has taken exactly that. A choice that is
    pressed sends only the choice: words that were written beside it stay, and show in
    `YouWereWriting` once the question is over. Nothing here can be pressed again while an
    answer is on its way, but the field takes letters. */
export function Question(props: QuestionProps) {
  // Another question, or the same one asked anew, begins anew: nothing is carried over.
  return <Asked key={askKey(props.ask)} {...props} />
}

export interface OwnAnswerProps {
  /** Whether there are choices above this field. */
  hasChoices: boolean
  value: string
  onChange: (text: string) => void
  onSend: () => void
  /** This answer is on its way: keeps focus on the button and blocks repeat presses. */
  isPending: boolean
  /** Another answer to the same question is on its way, so this button waits. */
  isDisabled?: boolean
  off?: string | undefined
  inputRef?: Ref<HTMLTextAreaElement>
}

/** The field for typing one’s own answer to a question, with the chosen send key and its "Answer" button. */
export function OwnAnswer({ hasChoices, value, onChange, onSend, isPending, isDisabled = false, off, inputRef }: OwnAnswerProps) {
  const sendWith = useSendWith()
  const label = hasChoices ? 'Or write your own answer' : 'Your answer'
  return (
    <div
      className="question-own"
      onKeyDown={(event) => {
        if (!sendsHere(event, sendWith)) return
        event.preventDefault()
        if (!event.repeat) onSend()
      }}
    >
      <Field
        label={label}
        hideLabel
        placeholder={label}
        hint={sendKeyHint(sendWith)}
        lines={1}
        {...(inputRef !== undefined && { inputRef })}
        off={whileAway(off)}
        value={value}
        onChange={onChange}
        end={
          <Button icon="send" isDisabled={isDisabled || value.trim() === ''} isPending={isPending} off={off} keys={sendKeyCaps(sendWith)} onPress={onSend}>
            Answer
          </Button>
        }
      />
    </div>
  )
}

/** The `key` for the component around a question, the one that has its `useSend()`. Another
    question has another one, and so has the same question when it is answered or open again. */
export function askKey({ id, answered_at, reopened_at }: Pick<AskView, 'id' | 'answered_at' | 'reopened_at'>): string {
  return `${String(id)} ${String(answered_at)} ${String(reopened_at)}`
}

function Asked({ ask, writing, sending, onItsWay, onAnswer, onNotNeeded, off, face, about, hideWho = false, kept = 'project', was = null, beside = false, returnTo }: QuestionProps) {
  const who = ask.crew ?? 'An agent'
  const name = answerDraft(ask.id)
  const text = textOf(writing, name)
  const field = useRef<HTMLTextAreaElement>(null)
  const isGoing = sending.isSaving || onItsWay !== undefined
  const sentIt = useSentIt(isGoing)
  const box = useGoesAway<HTMLElement>(returnTo, sentIt.isOwn)
  const allOff = use(AllOff)
  // The server has it, and the page doesn't show so yet. Until then nothing is pressed twice.
  const [isTaken, setTaken] = useState(false)
  const isBusy = isGoing || isTaken
  const guard = useSendGuard(isBusy)

  const { asked, more } = questionOf(ask.question)
  const picked = ask.pick === null ? null : choiceOf(ask.pick).answer
  // Who pressed a choice gave its first line. Own words can begin like one and go on.
  const before = was === null ? null : was.trim()
  const choices = ask.choices.map(choiceOf)
  const going = onItsWay?.answer ?? null
  const mayNot = off !== undefined || allOff !== undefined

  const choose = (answer: string) => {
    if (mayNot || isBusy) return
    guard.run(() => {
      sentIt.sent()
      return onAnswer(answer, () => {
        sentIt.taken()
        setTaken(true)
      })
    })
  }
  const notNeeded = () => {
    if (mayNot || isBusy) return
    guard.run(() => {
      sentIt.sent()
      return onNotNeeded?.(() => {
        sentIt.taken()
        setTaken(true)
      })
    })
  }
  const own = () => {
    if (mayNot || isBusy || text.trim() === '') return
    guard.run(() => {
      sentIt.sent()
      const started = onAnswer(text.trim(), () => {
        sentIt.taken()
        setTaken(true)
        writing.putAway(name, text)
      })
      // The button turns itself off once the field is empty, and would lose the focus.
      if (started !== false) field.current?.focus()
      return started
    })
  }
  const markOf = (answer: string) => {
    const marks = [answer === picked && `${who}’s pick`, answer === before && 'your answer so far'].filter((one) => one !== false)
    // The name of an agent stays as it is written, also where a line begins with it.
    return marks.length === 0 ? undefined : marks.join(', and ').replace(/^your/, 'Your')
  }

  return (
    <section ref={box} className="question" aria-label={`${who} is asking`}>
      {!hideWho && (
        <div className="question-who">
          <AnyWords inRow>{face}</AnyWords>
          <p>
            <strong>
              <Words>{`${who} is asking`}</Words>
            </strong>
            <span className="question-note">
              <Ago at={ask.reopened_at ?? ask.asked_at} short />
              {ask.reopened_at !== null && ', open again'}
            </span>
            {about && <span className="question-note"><AnyWords>{about}</AnyWords></span>}
          </p>
        </div>
      )}
      <h2>
        <Words>{asked}</Words>
      </h2>
      {more && <Markdown text={more} />}
      {ask.reason && <Markdown text={quoted(ask.reason)} />}
      {ask.reopened_at !== null && ask.answered_at === null && was === null && (
        <p className="question-note">You disputed the relayed answer, so the question is open again.</p>
      )}
      {choices.length > 0 && (
        <div className={beside ? 'question-ways question-ways-beside' : 'question-ways'}>
          {choices.map(({ answer, why }) => (
            <Answer
              key={answer}
              note={why === '' ? undefined : why}
              pick={markOf(answer)}
              off={off}
              isPending={isBusy}
              onPress={() => {
                choose(answer)
              }}
            >
              {answer}
            </Answer>
          ))}
        </div>
      )}
      {choices.length === 0 && picked !== null && (
        <p className="question-note">
          <Words>{`${who} would choose: ${picked}`}</Words>
        </p>
      )}
      {before !== null && !choices.some(({ answer }) => answer === before) && (
        before.includes('\n') ? (
          <div>
            <p className="question-note">Your current answer:</p>
            <Markdown text={before} />
          </div>
        ) : (
          <p className="question-note">
            <Words>{`Your current answer is “${before}”`}</Words>
          </p>
        )
      )}
      <OwnAnswer
        hasChoices={choices.length > 0}
        value={text}
        onChange={(now) => {
          sentIt.typed()
          letGoOfNo(sending)
          writing.write(name, now)
        }}
        onSend={own}
        isPending={isBusy}
        off={off}
        inputRef={field}
      />
      {/* Own words still stand in the field, unless somebody has written on. A choice doesn't say
          it itself: with other words it is another button for press.ts, and after the server's no
          it would take no press from a pointer that rests. */}
      {going !== null && going !== text.trim() && (
        <p className="question-note">
          <Words>{`On its way: “${going}”`}</Words>
        </p>
      )}
      <Refused isKept={text.trim() !== ''}>{sending.refused}</Refused>
      <p className="question-note">
        <Words>
          {before === null
            ? `${who} gets your answer at the next step. It’s also saved in this ${kept}’s decisions, where every agent can find it.`
            : `This replaces your previous answer, including in this ${kept}’s decisions. ${who} gets the update at the next step.`}
        </Words>
        {ask.meanwhile && (
          <>
            <br />
            What happens meanwhile: <Words>{quoted(ask.meanwhile)}</Words>
          </>
        )}
      </p>
      {onNotNeeded && (
        <div>
          <Button look="text" off={off} isPending={isBusy} onPress={notNeeded}>Close without answering</Button>
        </div>
      )}
    </section>
  )
}
