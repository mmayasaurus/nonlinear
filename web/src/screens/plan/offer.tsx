import { useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { Portrait } from '../../icons/portraits.tsx'
import { When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import type { Sending } from '../../parts/drafts.ts'
import { useGoesAway, useSentIt, type ReturnTo } from '../../parts/hanging.ts'
import { Leads } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { askKey, choiceOf, questionOf } from '../../parts/question.tsx'
import { Refused } from '../../parts/refused.tsx'
import type { AskView } from '../../wire/AskView.ts'
import type { OfferView, StepLine } from './made-of.ts'
import { offerTitle, tookInWords, type LeadName } from './words.ts'

const steps: Readonly<Record<StepLine['does'], IconName>> = { read: 'docs', started: 'start', sent_back: 'undo', asked: 'rooms', checked: 'check' }

/** What it did beside talking. A press leads to what it is about. */
export function Step({ step: { does, text, at, href } }: { step: StepLine }) {
  const inside = (
    <>
      <Icon name={steps[does]} size={15} />
      <span className="lead-step-words"><Words>{text}</Words></span>
      <When at={at} />
      {href !== null && <Icon name="chevron" size={12} />}
    </>
  )
  return <li className="lead-step">{href === null ? <div>{inside}</div> : <Leads className="lead-step-link" href={href}>{inside}</Leads>}</li>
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
export function Offer({ offer, nameOf, ...rest }: OfferProps) {
  const { what, state } = offer
  const isOpen = state === 'open'
  // The list itself stands on the page of the plan.
  if (isOpen && 'make_issues' in what) return null
  return (
    <li>
      {isOpen && <Open offer={offer} {...rest} />}
      <div role="status">
        {!isOpen && (
          <Took icon={state === 'taken' ? 'check' : undefined} says={tookInWords(offer, nameOf)}>
            {typeof state === 'object' ? state.over : offerTitle(offer)}
          </Took>
        )}
      </div>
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

function Open({ offer, lead, face, returnTo, off, taking, leaving, onTake, onLeave }: Omit<OfferProps, 'nameOf'>) {
  const isGoing = (taking?.isSaving ?? false) || (leaving?.isSaving ?? false)
  // The server has it, and the page doesn't show so yet.
  const [isTaken, setTaken] = useState(false)
  const sent = useSentIt(isGoing)
  const box = useGoesAway<HTMLElement>(returnTo, sent.isOwn)
  const isBusy = isGoing || isTaken
  const send = (how: typeof onTake) => () => {
    if (isBusy || off !== undefined) return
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
          <span><Words>{`“${offer.why.trim()}”`}</Words></span>
        </p>
      )}
      <div className="lead-card-acts">
        <Button look="primary" isPending={isBusy && !(leaving?.isSaving ?? false)} isDisabled={leaving?.isSaving ?? false} off={off} onPress={send(onTake)}>{offer.words.button}</Button>
        <Button isPending={leaving?.isSaving ?? false} isDisabled={isBusy && !(leaving?.isSaving ?? false)} off={off} onPress={send(onLeave)}>Leave it</Button>
      </div>
      <Refused what="Nothing was changed.">{taking?.refused ?? leaving?.refused}</Refused>
    </section>
  )
}

interface AsksProps extends CardProps {
  ask: AskView
  sending: Sending | undefined
  onAnswer: (answer: string, then: () => void) => void
}

/** A question of its own. The answers stand side by side, and none is pushed: an answer allows
    nothing. Whoever wants to say something else writes it into the line below. */
export function Asks(props: AsksProps) {
  const { ask, lead } = props
  return (
    <li>
      {ask.answer === null && <Asked key={askKey(ask)} {...props} />}
      <div role="status">
        {ask.answer !== null && <Took icon="check" says={`You answered ${lead.name}`}>{`“${choiceOf(ask.answer).answer}”`}</Took>}
      </div>
    </li>
  )
}

function Asked({ ask, lead, returnTo, off, sending, onAnswer }: AsksProps) {
  const isGoing = sending?.isSaving ?? false
  const [isTaken, setTaken] = useState(false)
  /** The answer that was pressed. The others wait with it. */
  const [pressed, setPressed] = useState<string | null>(null)
  const sent = useSentIt(isGoing)
  const box = useGoesAway<HTMLElement>(returnTo, sent.isOwn)
  const isBusy = isGoing || isTaken
  const { asked, more } = questionOf(ask.question)
  return (
    <section ref={box} className="lead-card lead-card-asks" aria-label={`${lead.start} asks you`}>
      <h3>
        <Icon name="waiting" size={18} color="ask" />
        <span><Words>{`${lead.start} asks you`}</Words></span>
      </h3>
      <p><Words>{more === '' ? asked : `${asked} ${more}`}</Words></p>
      <div className="lead-card-acts">
        {ask.choices.map(choiceOf).map(({ answer }) => (
          <Button
            key={answer}
            off={off}
            isPending={isBusy && pressed === answer}
            isDisabled={isBusy && pressed !== answer}
            onPress={() => {
              if (isBusy || off !== undefined) return
              setPressed(answer)
              sent.sent()
              onAnswer(answer, () => {
                sent.taken()
                setTaken(true)
              })
            }}
          >
            {answer}
          </Button>
        ))}
      </div>
      <Refused>{sending?.refused}</Refused>
      <p className="lead-card-foot">An answer is only an answer. It starts nothing and changes nothing.</p>
    </section>
  )
}
