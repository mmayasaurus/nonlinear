import { useId, useRef, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { Button, MayBeOff } from '../../parts/button.tsx'
import { Choices } from '../../parts/choices.tsx'
import type { Sending } from '../../parts/drafts.ts'
import { FieldAsk } from '../../parts/field-ask.tsx'
import { Field } from '../../parts/field.tsx'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Switch } from '../../parts/tick.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import type { Talk, TalkNumbers, TalkView } from '../rooms/made-of.ts'
import { CrewScreen } from './head.tsx'
import { heardSaid, numberLines, stepNames, stepSaid, typedNumber } from './talk-numbers.ts'
import './there.css'

/** What is changed at once: one of the steps, the switch, or one number. */
export type TalkChange = { talk: Talk } | { everybody: boolean } | { numbers: Partial<TalkNumbers> }

export interface AgentTalkProps {
  view: TalkView
  crew: readonly Pick<CrewView, 'id' | 'name' | 'portrait'>[]
  /** "Who is there" */
  backHref: string
  saving: Sending
  onChange: (change: TalkChange) => void
  off?: string | undefined
}

const steps: readonly Talk[] = ['off', 'little', 'more', 'free']
const EVERYBODY = 'Agents may write to everybody at once'

/** "Talk between agents": how much they may write to each other, because that uses their plans. */
export function AgentTalk({ view, crew, backHref, saving: { isSaving, refused }, onChange, off }: AgentTalkProps) {
  const [isOpen, setOpen] = useState(false)
  const id = useId()
  const about = useId()
  const heard = view.heard.flatMap((one) => {
    const agent = crew.find((other) => other.id === one.crew)
    return agent && one.told > 0 ? [{ ...one, agent }] : []
  })
  return (
    <CrewScreen
      page="crew"
      title={
        <span className="there-way">
          <TextLink href={backHref}>Who is there</TextLink>
          <Icon name="chevron" size={13} color="mut" />
          <span>Talk between agents</span>
        </span>
      }
    >
      <div className="crew-body">
        <div className="agent-talk">
          <div>
            <p className="agent-talk-intro">
              Each message makes the other agent read its whole conversation again, and that uses its plan. Your own messages always get through.
            </p>
            <Refused what="Not changed.">{refused === undefined || isSaving ? undefined : refused}</Refused>
            <Choices
              label="How much they may talk"
              hideLabel
              look="steps"
              off={off}
              choices={steps.map((step) => ({ id: step, name: stepNames[step], note: stepSaid(step, view) }))}
              value={view.talk}
              onChange={(talk) => { if (talk !== view.talk) onChange({ talk }) }}
            />
            <div className="there-card agent-talk-all">
              <div>
                <h2>{EVERYBODY}</h2>
                <p id={about}>One such message uses the plan of everybody who is at work.</p>
              </div>
              <Switch label={EVERYBODY} aria-describedby={about} off={off} isSelected={view.everybody} onChange={(everybody) => { onChange({ everybody }) }}>{''}</Switch>
            </div>
            <section className="there-card" aria-label="More options">
              <h2 className="agent-talk-more">
                <MayBeOff again aria-expanded={isOpen} {...(isOpen && { 'aria-controls': id })} onPress={() => { setOpen(!isOpen) }}>
                  <Icon name="chevron" size={13} color="mut" />
                  <strong>More options</strong> <span className="agent-talk-count">{numberLines.length}</span>
                  <span className="agent-talk-about">The numbers behind it. Each can be your own, or have no limit.</span>
                </MayBeOff>
              </h2>
              {isOpen && (
                <ul id={id}>
                  {numberLines.map((line) => (
                    <NumberOf key={line.id} line={line} value={view.numbers[line.id]} off={off} onChange={(to) => { onChange({ numbers: { [line.id]: to } }) }} />
                  ))}
                </ul>
              )}
            </section>
            <section className="agent-talk-today">
              <h2>Today <small>How often each was told of others’ messages.</small></h2>
              {heard.length === 0 ? <p className="there-card agent-talk-none">Nobody was told of one today.</p> : (
                <ul className="there-card">
                  {heard.map(({ agent, told, read }) => (
                    <li key={agent.id}>
                      <Portrait name={agent.name} face={agent.portrait} size={24} silent />
                      <strong><Words>{agent.name}</Words></strong>
                      <span>{heardSaid({ told, read })}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p>No program says how much of a plan that took.</p>
            </section>
          </div>
        </div>
      </div>
    </CrewScreen>
  )
}

interface NumberOfProps {
  line: (typeof numberLines)[number]
  value: number | null
  onChange: (value: number | null) => void
  off: string | undefined
}

function NumberOf({ line: { name, usual, say, none, ask, unit, most }, value, onChange, off }: NumberOfProps) {
  const place = useRef<HTMLSpanElement>(null)
  const [isAsking, setAsking] = useState(false)
  // What was typed stays when the small window closes without a yes.
  const [text, setText] = useState('')
  const typed = typedNumber(text, most)
  const offered = value === null || usual.includes(value) ? usual : [...usual, value].sort((a, b) => a - b)
  const save = (close: () => void) => {
    // A key sends as little as the button does.
    if (typed === undefined || off !== undefined) return
    if (typed !== value) onChange(typed)
    setText('')
    close()
  }
  const wrong = text.trim() === '' || typed !== undefined ? undefined : most === undefined ? 'Type a whole number, from 1 on.' : `Type a whole number from 1 to ${String(most)}.`
  return (
    <li>
      <span><Words>{name}</Words></span>
      <span ref={place}>
        <Picker
          label={name}
          look="field"
          size="medium"
          side="bottom end"
          none={none}
          off={off}
          choices={[...offered.map((count) => ({ id: String(count), name: capital(say(count)) })), { id: 'own', name: 'Another number…' }, { id: 'none', name: none }]}
          value={value === null ? 'none' : String(value)}
          onChange={(to) => {
            if (to === 'own') setAsking(true)
            else if (to !== (value === null ? 'none' : String(value))) onChange(to === 'none' ? null : Number(to))
          }}
        />
      </span>
      <FieldAsk
        title={ask}
        about={name}
        anchor={place}
        isOpen={isAsking}
        onOpenChange={setAsking}
        returnTo={() => place.current?.querySelector('button')}
        width={280}
        answers={(close) => (
          <>
            <Button look="primary" off={off} isDisabled={typed === undefined} onPress={() => { save(close) }}>Save</Button>
            <Button look="quiet" onPress={close}>Cancel</Button>
          </>
        )}
      >
        <Field
          label={ask}
          hideLabel
          look="medium"
          inputMode="numeric"
          autoFocus
          value={text}
          onChange={setText}
          error={wrong}
          hint={unit === '% used' ? 'In percent.' : `It counts ${unit}.`}
          onKeyDown={(event) => {
            if (event.key === 'Enter') save(() => { setAsking(false) })
            else event.continuePropagation()
          }}
        />
      </FieldAsk>
    </li>
  )
}

const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1)
