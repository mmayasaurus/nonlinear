import { useId, useLayoutEffect, useRef } from 'react'
import { Heading } from 'react-aria-components/Dialog'
import { Icon } from '../../icons/icon.tsx'
import { isKeyFor } from '../../keys.ts'
import { Day } from '../../parts/ago.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { DayPick } from '../../parts/day-pick.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import type { DraftState } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { useNextLine } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuSection, MenuItem } from '../../parts/menu.tsx'
import { AllOff } from '../../parts/off.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Segments } from '../../parts/segments.tsx'
import { Chip } from '../../parts/tick.tsx'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import type { Answers, Ask, FormDraft } from './made-of.ts'
import { answersIn, answersTo, answerTo, isAnswered, lostAnswers, missingIn, notYet, restoreOutOfPlace, setAnswer, withoutOutOfPlace } from './words.ts'
import './templates.css'

export interface FormFillProps {
  isOpen: boolean
  /** By Esc or the cross. The draft stays, so nothing is asked. */
  onClose: () => void
  /** The name of the form, and what it asks. */
  form: { id: number; name: string; asks: readonly Ask[] }
  /** All that can be begun with, this one too. */
  templates: readonly { id: number; name: string }[]
  /** Goes on with another one. One for issues without questions opens New issue. The answers stay
      in the draft, also those that the other one doesn't ask for. */
  onTemplate: (template: number) => void
  /** What was answered so far. It is kept outside, and nothing that is typed is anywhere else. */
  draft: FormDraft
  onChange: (draft: FormDraft) => void
  /** Whether the server has the draft. `only_here` and `refused`: it is kept in this window only. */
  kept: DraftState
  onAttach: () => void
  /** Makes the issue. When the server has it, the window closes this, and `draftLeft` says what of
      the draft stays: words of another form, for example. If the server says no, or never answers,
      end `isCreating` and leave the draft where it is. */
  onCreate: (template: number, answers: Answers, files: FormDraft['files']) => void
  isCreating: boolean
  /** Why the server said no. */
  refused?: string | undefined
  /** Why nothing can be created or attached now. Writing goes on. */
  off?: string | undefined
}

const FILING = 'Not while this is being filed'
const keyOf = (template: number, name: string) => JSON.stringify([template, name])
const ofKey = (key: string) => JSON.parse(key) as [number, string]

/** Restores a thrown-away answer with its original type: multi-select answers keep their array in `from`. */
function restoredAnswer(text: string, from = ''): string | readonly string[] {
  if (from === '') return text
  const original = JSON.parse(from) as readonly string[]
  if (text === original.join('\n')) return original
  return [...new Set(text.split('\n').filter((one) => one !== ''))]
}

/** A form that somebody fills in, so that nothing is forgotten in the issue that is made of it. */
export function FormFill(props: FormFillProps) {
  return (
    <Dialog
      label={props.form.name}
      width={640}
      isOpen={props.isOpen}
      onClose={props.onClose}
      // A press that goes beside it by mistake shouldn't end the writing.
      stays
      close="Close, and keep the draft"
    >
      <Filling {...props} />
    </Dialog>
  )
}

function Filling({ form, templates, onTemplate, draft, onChange, kept, onAttach, onCreate, isCreating, refused, off }: FormFillProps) {
  const box = useGoesAway<HTMLDivElement>(undefined, () => true)
  const body = useRef<HTMLDivElement>(null)
  const files = useNextLine()
  const attach = useRef<HTMLSpanElement>(null)
  const { asks } = form
  const answers = answersIn(draft, asks)
  const missing = missingIn(asks, answers)
  const why = notYet(asks, answers)
  const rests = isCreating ? FILING : undefined
  const isOnlyHere = kept.state === 'only_here' || kept.state === 'refused'
  const latest = useRef(draft)
  useLayoutEffect(() => {
    latest.current = draft
  })
  const update = (next: FormDraft) => {
    latest.current = next
    onChange(next)
  }
  const set = (ask: Ask, answer: string | readonly string[]) => {
    if (!isCreating) update(setAnswer(latest.current, ask, answer))
  }
  const lost = lostAnswers(draft, asks)
  const lostNames = new Set(lost.map(({ name }) => name))
  const allDrafts = Object.fromEntries(lost.map(({ name, value }) => [
    keyOf(draft.template, name),
    { from: typeof value === 'string' ? '' : JSON.stringify(value), text: typeof value === 'string' ? value : value.join('\n') },
  ]))
  const goTo = (name: string | undefined) => {
    const all = body.current?.querySelectorAll<HTMLElement>('.form-ask') ?? []
    const its = [...all].find((one) => one.dataset['ask'] === name)
    its?.querySelector<HTMLElement>('input, textarea, button')?.focus()
  }
  // Another form begins with its first question.
  const first = useRef(goTo)
  useLayoutEffect(() => {
    first.current = goTo
  })
  const begins = asks.find(({ kind }) => kind !== 'only_text')?.name
  useLayoutEffect(() => {
    first.current(begins)
  }, [form.id, begins])
  const create = () => {
    if (off !== undefined || isCreating) return
    if (why === undefined) onCreate(form.id, answersTo(asks, answers), draft.files)
    else goTo((missing[0] ?? asks.find(({ kind }) => kind !== 'only_text'))?.name)
  }
  return (
    <div
      ref={box}
      className="form-fill"
      // Before a button in here takes the Enter for itself. What opens over it is only in here for React.
      onKeyDownCapture={(event) => {
        if (!event.currentTarget.contains(event.target as Node) || !isKeyFor('send', event.nativeEvent)) return
        event.preventDefault()
        event.stopPropagation()
        create()
      }}
    >
      <header>
        <Heading slot="title"><Words>{form.name}</Words></Heading>
        {templates.length > 1 && (
          <Menu
            label="Another template"
            side="bottom start"
            width={240}
            returnTo={() => body.current?.querySelector<HTMLElement>('input, textarea, button')}
            button={
              <Button look="quiet" size="small" off={rests}>
                Another template
                <span className="form-fill-caret"><Icon name="chevron" size={11} /></span>
              </Button>
            }
          >
            <MenuSection label="Another template" value={form.id} onChange={onTemplate}>
              {templates.map(({ id, name }) => <MenuItem key={id} id={id} text={name}><Words>{name}</Words></MenuItem>)}
            </MenuSection>
          </Menu>
        )}
        <span className="form-fill-kept" role="status">
          {isCreating
            ? 'It is being filed. Write on once Nonlinear has answered.'
            : isOnlyHere
              ? kept.state === 'refused' ? <Words>{`Kept only in this window. ${kept.says}`}</Words> : 'Kept only in this window until Nonlinear answers'
              : kept.state === 'saved' && asks.some((ask) => isAnswered(answers, ask)) ? 'Draft saved' : ''}
        </span>
      </header>
      <AllOff value={rests}>
        <div ref={body} className="form-fill-body">
          {asks.map((ask) => (
            <One key={ask.name} ask={ask} answers={answers} isMissing={missing.includes(ask)} onAnswer={(answer) => { set(ask, answer) }} />
          ))}
          <YouWereWriting
            drafts={allDrafts}
            gone={(key) => {
              const [template, name] = ofKey(key)
              return template === draft.template && lostNames.has(name) ? `an answer to “${name}”, which has no place in this form now` : null
            }}
            // Only "Undo that" writes here, and it is the last way back to these words. So it also
            // counts while the issue is being filed: they aren't in what was sent, and stay after it.
            write={(key, text, from) => {
              const [template, name] = ofKey(key)
              update(restoreOutOfPlace(latest.current, template, name, restoredAnswer(text, from), asks))
            }}
            throwAway={(key) => {
              if (isCreating) return
              const [template, name] = ofKey(key)
              update(withoutOutOfPlace(latest.current, asks, name, template))
            }}
          />
          {draft.files.length > 0 && (
            <ul ref={files} className="new-issue-files" aria-label="Files">
              {draft.files.map(({ sha, name }) => (
                <li key={`${sha} ${name}`} data-key={`${sha} ${name}`} tabIndex={-1} aria-label={name}>
                  <Icon name="clip" size={16} />
                  <span><Words>{name}</Words></span>
                  <IconButton
                    icon="close"
                    label={`Take ${name} off`}
                    size={26}
                    iconSize={14}
                    onPress={() => {
                      // With the last one the list goes too.
                      if (draft.files.length === 1) attach.current?.querySelector('button')?.focus()
                      if (!isCreating) onChange({ ...draft, files: draft.files.filter((one) => one.sha !== sha || one.name !== name) })
                    }}
                  />
                </li>
              ))}
            </ul>
          )}
          <Refused what="It wasn’t filed." isKept>{refused}</Refused>
        </div>
      </AllOff>
      <footer>
        <span ref={attach}><Button look="quiet" icon="clip" off={off ?? rests} onPress={onAttach}>Attach</Button></span>
        <span role="status">{why ?? ''}</span>
        <Button look="primary" isDisabled={why !== undefined} isPending={isCreating} off={off} onPress={create}>Create issue</Button>
      </footer>
    </div>
  )
}

interface OneProps {
  ask: Ask
  answers: Answers
  isMissing: boolean
  onAnswer: (answer: string | readonly string[]) => void
}

/** One question, with whether it has to be answered, and how. */
function One({ ask, answers, isMissing, onAnswer }: OneProps) {
  const { name, kind, needed, help } = ask
  const id = useId()
  if (kind === 'only_text') return <p><Words>{help === '' ? name : help}</Words></p>
  const said = needed ? `${name} It needs an answer.` : name
  // In a field all of it stands there, as it was typed.
  const typed = answers[name]
  const answer = kind === 'text' || kind === 'long_text' ? typed : answerTo(ask, answers)
  const text = typeof answer === 'string' ? answer : ''
  const some = typeof answer === 'object' ? answer : []
  return (
    <div className="form-ask" data-ask={name} data-missing={isMissing || undefined} data-empty={(text === '' && some.length === 0) || undefined} role="group" aria-labelledby={id}>
      <div>
        <h3 id={id}><Words>{name}</Words></h3>
        {isMissing ? <strong>Still missing</strong> : !needed && <span>Only if you know it</span>}
      </div>
      {(kind === 'text' || kind === 'long_text') && (
        <Field label={said} hideLabel placeholder={help} value={text} onChange={onAnswer} {...(kind === 'long_text' && { lines: 2 })} />
      )}
      {kind === 'date' && (
        <DayPick
          label={name}
          side="bottom start"
          value={text === '' ? null : text}
          onChange={(day) => { onAnswer(day ?? '') }}
          button={<Button size="snug" icon="calendar" label={text === '' ? `${name} Pick a day` : undefined}>{text === '' ? 'Pick a day' : <Day on={text} form="plain" />}</Button>}
        />
      )}
      {typeof kind === 'object' && 'one_of' in kind && (
        <Segments label={said} size="medium" choices={kind.one_of.map((one) => ({ id: one, name: one }))} value={text === '' ? null : text} onChange={onAnswer} />
      )}
      {typeof kind === 'object' && 'some_of' in kind && (
        <div className="form-chips">
          {kind.some_of.map((one) => (
            <Chip key={one} isOn={some.includes(one)} onChange={(isOn) => { onAnswer(isOn ? [...some, one] : some.filter((other) => other !== one)) }}>{one}</Chip>
          ))}
        </div>
      )}
    </div>
  )
}
