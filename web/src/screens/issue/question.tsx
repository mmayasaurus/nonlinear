import { useRef } from 'react'
import { Ago } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Answer } from '../../parts/choices.tsx'
import { Field } from '../../parts/field.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Markdown } from '../../parts/markdown.tsx'
import type { AskView } from '../../wire/AskView.ts'
import { called } from './happened.ts'
import { Face, quotedText, useGoesAway, type People } from './pieces.tsx'
import { placeOf, type Writing } from './props.ts'
import { SavingNote } from './saving.tsx'

interface QuestionProps {
  ask: AskView
  people: People
  writing: Writing
  onAnswer: (ask: number, answer: string) => void
}

/** The first line of a choice is the answer. What comes after it explains it. */
function parts(choice: string): { name: string; note: string } {
  const [name = '', ...note] = choice.split('\n')
  return { name: name.trim(), note: note.join(' ').trim() }
}

/** An open question. It can be answered right here. */
export function Question({ ask, people, writing, onAnswer }: QuestionProps) {
  const { id, question, reason, choices, pick, meanwhile } = ask
  const by = ask.crew ?? 'system'
  const place = placeOf('answer', id)
  const field = useRef<HTMLTextAreaElement>(null)
  const box = useGoesAway<HTMLElement>()
  const draft = writing.drafts[place]?.text ?? ''
  const picked = pick === null ? null : parts(pick).name
  const isSaving = writing.saving[place]?.state === 'saving'
  const answer = () => {
    if (draft.trim() === '' || isSaving) return
    onAnswer(id, draft.trim())
    field.current?.focus()
  }
  return (
    <section ref={box} className="issue-question" aria-label={`${called(by)} is asking`}>
      <div className="issue-question-who">
        <Face of={by} people={people} size={32} />
        <p>
          <strong>{called(by)} is asking</strong>
          <span className="issue-note">
            <Ago at={ask.reopened_at ?? ask.asked_at} short />
            {ask.reopened_at !== null && ', open again'}
          </span>
        </p>
      </div>
      <h2>
        <Words>{question}</Words>
      </h2>
      {reason && <Markdown text={quotedText(reason)} />}
      {choices.length > 0 && (
        <div className="issue-question-choices">
          {choices.map(parts).map(({ name, note }) => (
            <Answer
              key={name}
              note={note && <Words>{note}</Words>}
              isDisabled={isSaving}
              {...(name === picked && { pick: `${called(by)}’s pick` })}
              onPress={() => {
                onAnswer(id, name)
              }}
            >
              {name}
            </Answer>
          ))}
        </div>
      )}
      <div
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || !event.metaKey) return
          event.preventDefault()
          answer()
        }}
      >
        <Field
          label="Your answer"
          hideLabel
          placeholder={choices.length > 0 ? 'Or say it your way' : 'Your answer'}
          lines={1}
          inputRef={field}
          value={draft}
          onChange={(now) => {
            writing.onDraft(place, now === '' ? null : { from: '', text: now })
          }}
          end={
            <Button icon="send" isDisabled={draft.trim() === ''} isPending={isSaving} onPress={answer}>
              Answer
            </Button>
          }
        />
      </div>
      <SavingNote place={place} writing={writing} isWriting />
      <p className="issue-note">
        {called(by)} hears it at its next step. Your answer is also kept with the decisions of this project.
        {meanwhile && (
          <>
            <br />
            What happens meanwhile: <Words>{quotedText(meanwhile)}</Words>
          </>
        )}
      </p>
    </section>
  )
}
