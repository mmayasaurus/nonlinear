import { useId, useLayoutEffect, useRef, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { Button, MayBeOff } from '../../parts/button.tsx'
import { Choices } from '../../parts/choices.tsx'
import { textOf, type Drafting, type Sending } from '../../parts/drafts.ts'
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

/** The draft name of one custom number under "More options". */
export const talkNumberDraft = (id: keyof TalkNumbers) => `talk ${id}`

export interface AgentTalkProps {
  view: TalkView
  crew: readonly Pick<CrewView, 'id' | 'name' | 'portrait'>[]
  /** "Who is there" */
  backHref: string
  /** Drafts for custom numbers typed in "Another number…". */
  writing: Drafting
  saving: Sending
  /** `then` runs once the server confirms the change. */
  onChange: (change: TalkChange, then?: () => void) => void
  off?: string | undefined
}

const steps: readonly Talk[] = ['off', 'little', 'more', 'free']
const EVERYBODY = 'Agents may write to everybody at once'

/** "Talk between agents": how much they may write to each other, because that uses their plans. */
export function AgentTalk({ view, crew, backHref, writing, saving, onChange, off }: AgentTalkProps) {
  const { isSaving, refused } = saving
  const [isOpen, setOpen] = useState(() => numberLines.some(({ id }) => textOf(writing, talkNumberDraft(id)) !== ''))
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
              label="Conversation limits"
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
                <p id={about}>Each broadcast uses every active agent’s plan.</p>
              </div>
              <Switch label={EVERYBODY} aria-describedby={about} off={off} isSelected={view.everybody} onChange={(everybody) => { onChange({ everybody }) }}>{''}</Switch>
            </div>
            <section className="there-card" aria-label="More options">
              <h2 className="agent-talk-more">
                <MayBeOff again aria-expanded={isOpen} {...(isOpen && { 'aria-controls': id })} onPress={() => { setOpen(!isOpen) }}>
                  <Icon name="chevron" size={13} color="mut" />
                  <strong>More options</strong> <span className="agent-talk-count">{numberLines.length}</span>
                  <span className="agent-talk-about">Set each limit separately or leave it unlimited.</span>
                </MayBeOff>
              </h2>
              {isOpen && (
                <ul id={id}>
                  {numberLines.map((line) => (
                    <NumberOf
                      key={line.id}
                      line={line}
                      value={view.numbers[line.id]}
                      writing={writing}
                      saving={saving}
                      off={off}
                      onChange={(to, then) => { onChange({ numbers: { [line.id]: to } }, then) }}
                    />
                  ))}
                </ul>
              )}
            </section>
            <section className="agent-talk-today">
              <h2>Today <small>How often each was told of others’ messages.</small></h2>
              {heard.length === 0 ? <p className="there-card agent-talk-none">No agents received message notifications today.</p> : (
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
              <p>No program reports how much of the plan this used.</p>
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
  writing: Drafting
  saving: Sending
  onChange: (value: number | null, then?: () => void) => void
  off: string | undefined
}

export function NumberOf({ line: { id, name, usual, say, none, ask, unit, most }, value, writing, saving, onChange, off }: NumberOfProps) {
  const place = useRef<HTMLSpanElement>(null)
  const [isAsking, setAsking] = useState(false)
  const [tried, setTried] = useState(false)
  const draft = talkNumberDraft(id)
  // What was typed stays as a draft until the save is confirmed.
  const text = textOf(writing, draft)
  const latest = useRef(text)
  useLayoutEffect(() => { latest.current = text })
  const typed = typedNumber(text, most)
  const offered = value === null || usual.includes(value) ? usual : [...usual, value].sort((a, b) => a - b)
  const openChange = (open: boolean) => {
    setAsking(open)
    if (!open) setTried(false)
  }
  const save = (close: () => void) => {
    // A key sends as little as the button does.
    if (typed === undefined || off !== undefined || saving.isSaving) return
    if (typed === value) {
      writing.putAway(draft, text)
      setTried(false)
      close()
      return
    }
    const sent = text
    setTried(true)
    onChange(typed, () => {
      // Whoever typed another number meanwhile keeps that before them.
      const isSame = latest.current === sent
      writing.putAway(draft, sent)
      setTried(false)
      if (isSame) close()
    })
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
            if (to === 'own') openChange(true)
            else if (to !== (value === null ? 'none' : String(value))) onChange(to === 'none' ? null : Number(to))
          }}
        />
      </span>
      <FieldAsk
        title={ask}
        about={name}
        anchor={place}
        isOpen={isAsking}
        onOpenChange={openChange}
        returnTo={() => place.current?.querySelector('button')}
        width={280}
        answers={(close) => (
          <>
            <Button look="primary" off={off} isDisabled={typed === undefined} isPending={saving.isSaving} onPress={() => { save(close) }}>Save</Button>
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
          onChange={(now) => {
            if (now === '') writing.throwAway(draft)
            else writing.write(draft, now)
          }}
          error={wrong}
          hint={unit === '% used' ? 'In percent.' : `It counts ${unit}.`}
          onKeyDown={(event) => {
            if (event.key === 'Enter') save(() => { openChange(false) })
            else event.continuePropagation()
          }}
        />
        <Refused what="Not saved." isKept>{tried && !saving.isSaving ? saving.refused : undefined}</Refused>
      </FieldAsk>
    </li>
  )
}

const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1)
