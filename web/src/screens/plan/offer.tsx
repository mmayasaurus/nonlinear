import { use, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { Portrait } from '../../icons/portraits.tsx'
import { useClock, When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Answer } from '../../parts/choices.tsx'
import { letGoOfNo, textOf, type Drafting, type Sending } from '../../parts/drafts.ts'
import { useGoesAway, useSentIt, type ReturnTo } from '../../parts/hanging.ts'
import { Leads } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { AllOff } from '../../parts/off.tsx'
import { answerDraft, askKey, choiceOf, OwnAnswer, questionOf } from '../../parts/question.tsx'
import { Refused } from '../../parts/refused.tsx'
import { useSendGuard } from '../../parts/send-with.ts'
import type { AskView } from '../../wire/AskView.ts'
import { DoesMark } from './does.tsx'
import { More } from './from-chats.ts'
import type { OfferView, RestLine, StepLine } from './made-of.ts'
import { atTime, cut, offerTitle, quoted, tookInWords, type LeadName } from './words.ts'

/** What it did beside talking. A press leads to what it is about. */
export function Step({ step: { does, text, at, href } }: { step: StepLine }) {
  const inside = (
    <>
      <DoesMark does={does} size={15} />
      <span className="lead-step-words"><Words>{text}</Words></span>
      <When at={at} />
      {href !== null && <Icon name="chevron" size={12} />}
    </>
  )
  return <li className="lead-step">{href === null ? <div>{inside}</div> : <Leads className="lead-step-link" href={href}>{inside}</Leads>}</li>
}

/** Somebody rests. It isn't the orchestrator who says so, so it has an edge of its own. */
export function Rests({ line: { who, until, why, issue } }: { line: RestLine }) {
  const time = useClock((now) => (until === null ? '' : ` until ${atTime(until, now).replace(/^at /, '')}`))
  return (
    <li className="lead-took lead-rests">
      <Icon name="away" size={18} color="mut" />
      <div>
        <strong><Words>{`${who} rests${time}.`}</Words></strong>
        <span><Words>{`${why} ${issue === null ? `${who} goes` : `${who} keeps ${issue}, and goes`} on by itself where it was.`}</Words></span>
      </div>
    </li>
  )
}

interface CardProps {
  lead: LeadName
  face: string | null
  /** Where the focus goes with its buttons. */
  returnTo: ReturnTo
  off: string | undefined
}

const icons = (what: OfferView['what']): IconName =>
  'trash' in what ? 'trash' : 'give_to' in what ? 'person' : 'end_claim' in what ? 'close' : 'mark_done' in what ? 'check' : 'make_issues' in what ? 'list' : 'seal'

interface OfferProps extends CardProps {
  offer: OfferView
  reviewHref?: string | undefined
  undone?: boolean
  created?: number | undefined
  after?: ReactNode
  /** The name of a crew member, by its number. */
  nameOf: (crew: number) => string
  taking: Sending | undefined
  leaving: Sending | undefined
  /** Call `then` once the server has it. */
  onTake: (then: () => void) => void
  onLeave: (then: () => void) => void
}

/** A button that the orchestrator offers. Nonlinear writes the button and what it does. What the
    orchestrator says about it stands below that, as its words. */
export function Offer({ offer, nameOf, undone, created, after, ...rest }: OfferProps) {
  const { what, state } = offer
  const isOpen = state === 'open'
  // The list itself stands on the page of the plan.
  if (isOpen && 'make_issues' in what && !rest.reviewHref) return null
  return (
    <li>
      {isOpen && <Open offer={offer} {...rest} />}
      <div role="status">
        {!isOpen && (
          <Took icon={state === 'taken' && !undone ? 'check' : undefined} says={undone ? 'You undid this change' : tookInWords(offer, nameOf)}>
            {typeof state === 'object' ? state.over : offerTitle(offer, created)}
          </Took>
        )}
      </div>
      {!isOpen && after}
    </li>
  )
}

/** What became of it, in the place of its buttons. */
function Took({ icon, says, children }: { icon: IconName | undefined; says: string; children: string }) {
  return (
    <div className="lead-took">
      {icon && <Icon name={icon} size={18} color="done" />}
      <div>
        <strong><Words>{says}</Words></strong>
        <span><Words>{children}</Words></span>
      </div>
    </div>
  )
}

function Open({ offer, lead, face, returnTo, off, taking, leaving, onTake, onLeave, reviewHref }: Omit<OfferProps, 'nameOf'>) {
  const isGoing = (taking?.isSaving ?? false) || (leaving?.isSaving ?? false)
  // The server has it, and the page doesn't show so yet.
  const [isTaken, setTaken] = useState(false)
  const sent = useSentIt(isGoing)
  const box = useGoesAway<HTMLElement>(returnTo, sent.isOwn)
  const isBusy = isGoing || isTaken
  /** The button that was pressed last: that one waits, and the no is to that one. */
  const [pressed, setPressed] = useState<'take' | 'leave' | null>(null)
  const last = taking?.isSaving ? 'take' : leaving?.isSaving ? 'leave' : pressed
  const refused = last === 'leave' ? leaving?.refused : last === 'take' ? taking?.refused : (taking?.refused ?? leaving?.refused)
  const send = (which: 'take' | 'leave', how: typeof onTake) => () => {
    if (isBusy || off !== undefined) return
    setPressed(which)
    sent.sent()
    how(() => {
      sent.taken()
      setTaken(true)
    })
  }
  return (
    <section ref={box} className="lead-card" aria-label={`${lead.start} offers something`}>
      <div className="lead-card-top">
        <span className="lead-card-icon"><Icon name={icons(offer.what)} size={20} /></span>
        <div>
          <h3><Words>{offerTitle(offer)}</Words></h3>
          <p><Words>{offer.words.says}</Words></p>
        </div>
      </div>
      {offer.why.trim() !== '' && (
        <p className="lead-card-why">
          <Portrait name={lead.start} face={face} size={20} />
          <span><Long>{offer.why.trim()}</Long></span>
        </p>
      )}
      <div className="lead-card-acts">
        {reviewHref
          ? <Button look="primary" href={reviewHref}>Review issues…</Button>
          : <Button look="primary" isPending={isBusy && last !== 'leave'} isDisabled={isBusy && last === 'leave'} off={off} onPress={send('take', onTake)}>{offer.words.button}</Button>}
        <Button isPending={isBusy && last === 'leave'} isDisabled={isBusy && last !== 'leave'} off={off} onPress={send('leave', onLeave)}>Leave it</Button>
      </div>
      <Refused what="Nothing was changed.">{refused}</Refused>
    </section>
  )
}

interface AsksProps extends CardProps {
  ask: AskView
  writing: Drafting
  sending: Sending | undefined
  onAnswer: (answer: string, then: () => void) => unknown
}

/** So many letters of an answer stand on its button, and so many of a text in a card. */
const ANSWER = 200
const TEXT = 600

/** What somebody wrote, in quotation marks. Of a very long one only the beginning, at first. */
export function Long({ id, children }: { id?: string | undefined; children: string }) {
  const [isAll, setAll] = useState(false)
  const shown = isAll ? children : cut(children, TEXT)
  const words = useRef<HTMLSpanElement>(null)
  return (
    <>
      <span ref={words} {...(id !== undefined && { id })} tabIndex={-1} className="lead-long"><Words>{quoted(shown)}</Words></span>
      {shown !== children && <> <ShowAll text={words} onPress={() => { setAll(true) }} /></>}
    </>
  )
}

/** Whoever reads goes on reading with the same keys: in a chat all of it scrolls, elsewhere the text
    itself has the focus. It stands in a paragraph, so it may be no block. */
function ShowAll({ text, onPress }: { text: RefObject<HTMLElement | null>; onPress: () => void }) {
  const box = useGoesAway<HTMLSpanElement>(() => text.current?.closest<HTMLElement>('.chat-said') ?? text.current)
  return <span ref={box}><Button look="text" onPress={onPress}>Show more</Button></span>
}

/** A question of its own. The answers stand side by side, and none is pushed: an answer allows
    nothing. A field below takes a typed answer, with or without choices. */
export function Asks(props: AsksProps) {
  const { ask, lead } = props
  return (
    <li data-chat-question={ask.id}>
      {ask.answer === null && <Asked key={askKey(ask)} {...props} />}
      <div role="status">
        {ask.answer !== null && <Took icon="check" says={`You answered ${lead.name}`}>{quoted(cut(choiceOf(ask.answer).answer, ANSWER))}</Took>}
      </div>
    </li>
  )
}

function Asked({ ask, lead, returnTo, off, writing, sending, onAnswer }: AsksProps) {
  const name = answerDraft(ask.id)
  const text = textOf(writing, name)
  const field = useRef<HTMLTextAreaElement>(null)
  const allOff = use(AllOff)
  const mayNot = off !== undefined || allOff !== undefined
  const isGoing = sending?.isSaving ?? false
  const [isTaken, setTaken] = useState(false)
  /** Which answer was sent. The others wait with it. */
  const [pressed, setPressed] = useState<{ is: 'choice'; answer: string } | { is: 'own' } | null>(null)
  const sent = useSentIt(isGoing)
  const box = useGoesAway<HTMLElement>(returnTo, sent.isOwn)
  const isBusy = isGoing || isTaken
  const guard = useSendGuard(isBusy)
  const { asked, more } = questionOf(ask.question)
  const answers = ask.choices.map(choiceOf)
  const hasWhy = answers.some(({ why }) => why !== '')
  const isOwnBusy = isBusy && (pressed?.is === 'own' || (pressed === null && answers.length === 0))
  const [isAll, setAll] = useState(false)

  const choose = (answer: string) => {
    if (mayNot || isBusy) return
    guard.run(() => {
      sent.sent()
      const started = onAnswer(answer, () => {
        sent.taken()
        setTaken(true)
      })
      if (started !== false) setPressed({ is: 'choice', answer })
      return started
    })
  }
  const own = () => {
    if (mayNot || isBusy || text.trim() === '') return
    guard.run(() => {
      sent.sent()
      const started = onAnswer(text.trim(), () => {
        sent.taken()
        setTaken(true)
        writing.putAway(name, text)
      })
      if (started !== false) {
        setPressed({ is: 'own' })
        // The button turns itself off once the field is empty, and would lose the focus.
        field.current?.focus()
      }
      return started
    })
  }

  return (
    <section ref={box} className="lead-card lead-card-asks" aria-label={`${lead.start} asks you`}>
      <h3>
        <Icon name="waiting" size={18} color="ask" />
        <span><Words>{`${lead.start} asks you`}</Words></span>
      </h3>
      <p><Words>{more === '' ? asked : `${asked} ${more}`}</Words></p>
      {answers.length > 0 && (
        hasWhy ? (
          <div className="question-ways">
            {answers.map(({ answer, why }) => {
              const isThis = pressed?.is === 'choice' && pressed.answer === answer
              return (
                <Answer
                  key={answer}
                  note={why === '' ? undefined : isAll ? why : cut(why, TEXT)}
                  off={off}
                  isPending={isBusy && isThis}
                  isDisabled={isBusy && !isThis}
                  onPress={() => { choose(answer) }}
                >
                  {isAll ? answer : cut(answer, ANSWER)}
                </Answer>
              )
            })}
          </div>
        ) : (
          <div className="lead-card-acts">
            {answers.map(({ answer }) => {
              const isThis = pressed?.is === 'choice' && pressed.answer === answer
              return (
                <Button
                  key={answer}
                  off={off}
                  isPending={isBusy && isThis}
                  isDisabled={isBusy && !isThis}
                  onPress={() => { choose(answer) }}
                >
                  {isAll ? answer : cut(answer, ANSWER)}
                </Button>
              )
            })}
          </div>
        )
      )}
      {!isAll && answers.some(({ answer, why }) => cut(answer, ANSWER) !== answer || cut(why, TEXT) !== why) && <More onPress={() => { setAll(true) }}>Show more</More>}
      <OwnAnswer
        hasChoices={answers.length > 0}
        value={text}
        onChange={(now) => {
          sent.typed()
          if (sending) letGoOfNo(sending)
          writing.write(name, now)
        }}
        onSend={own}
        isPending={isOwnBusy}
        isDisabled={isBusy && !isOwnBusy}
        off={off}
        inputRef={field}
      />
      <Refused isKept={text.trim() !== ''}>{sending?.refused}</Refused>
      <p className="lead-card-foot">Replying won’t start work or change anything.</p>
    </section>
  )
}
