import type { KeyboardEvent } from 'react'
import { Icon } from '../icons/icon.tsx'
import type { IconName } from '../icons/icons.ts'
import { Button } from '../parts/button.tsx'
import { Field } from '../parts/field.tsx'
import { Words } from '../parts/long-words.tsx'
import { clean } from '../parts/markdown.tsx'
import { Picker } from '../parts/picker.tsx'
import { Segments } from '../parts/segments.tsx'
import type { Ask } from '../wire/Ask.ts'
import type { Answers, Box } from './props.ts'

const boxes: Readonly<Record<Box, { says: string; more: string; press: string }>> = {
  empty: { says: 'Nothing pasted yet.', more: 'It goes into this Mac’s own box, and this page never has it.', press: 'Paste it…' },
  pasted: { says: 'Pasted into this Mac’s own box.', more: 'Hidden, never saved.', press: 'Paste another…' },
  cleared: { says: 'Pasted into this Mac’s own box.', more: 'Hidden, never saved. Clipboard emptied.', press: 'Paste another…' },
  gone: { says: 'Paste a key again.', more: 'Nonlinear didn’t keep the last one.', press: 'Paste it…' },
}

interface SecretBoxProps {
  name: string
  is: Box
  onPaste: () => void
  off?: string | undefined
}

/** Where a secret is asked for. **It is no field:** the app draws one over the window, and all
    that comes back to this page is whether something was pasted there. */
export function SecretBox({ name, is, onPaste, off }: SecretBoxProps) {
  const { says, more, press } = boxes[is]
  return <Line name={name} icon="key" says={says} more={more} press={press} onPress={onPaste} off={off} />
}

interface LineProps {
  name: string
  icon: IconName
  says: string
  more?: string
  press: string
  onPress: () => void
  off: string | undefined
}

/** Something that is given in a window of the Mac's: what it says about it, and the button. */
function Line({ name, icon, says, more, press, onPress, off }: LineProps) {
  return (
    <div className="walk-box" role="group" aria-label={name}>
      <Icon name={icon} size={16} color="mut" />
      <p role="status"><Words>{clean(says)}</Words>{more !== undefined && <span> {more}</span>}</p>
      <Button size="small" onPress={onPress} off={off}>{press}</Button>
    </div>
  )
}

interface AskedProps {
  ask: Ask
  answers: Answers
  /** Its name stands beside it already. */
  hideName?: boolean
  /** Enter in a line. */
  onEnter?: (() => void) | undefined
  off?: string | undefined
}

/** Something that a step has to know. */
export function Asked({ ask: { id, name, form }, answers, hideName = false, onEnter, off }: AskedProps) {
  if (form === 'secret') {
    return (
      <Named name={hideName ? undefined : name}>
        <SecretBox name={name} is={answers.boxes[id] ?? 'empty'} onPaste={() => { answers.onPaste(id) }} off={off} />
      </Named>
    )
  }
  const picked = answers.picked[id]
  if (form === 'folder') {
    return (
      <Named name={hideName ? undefined : name}>
        <Line
          name={name}
          icon="folder"
          says={picked ?? 'No folder yet.'}
          press={picked === undefined ? 'Choose a folder…' : 'Choose another…'}
          onPress={() => { answers.onFolder(id) }}
          off={off}
        />
      </Named>
    )
  }
  if (form === 'line') {
    const onKeyDown = ({ key }: KeyboardEvent) => {
      if (key === 'Enter') onEnter?.()
    }
    return (
      <Field
        label={name}
        hideLabel={hideName}
        look="medium"
        value={answers.typed[id] ?? ''}
        onChange={(text) => { answers.onType(id, text) }}
        onKeyDown={onKeyDown}
        autoComplete="off"
        spellCheck="false"
        off={off}
      />
    )
  }
  const found = answers.found?.[id]
  const all = found ?? form.choice
  const choices = all.map((one) => ({ id: one, name: clean(one) }))
  const onPick = (choice: string) => { answers.onPick(id, choice) }
  // A few that the walk itself names stand side by side. What was found can be any number, with
  // names of any length. It goes by that alone: another control after the first pick would lose
  // the focus of whoever picked.
  if (found === undefined && all.length > 0 && all.length <= 3) {
    return (
      <Named name={hideName ? undefined : name}>
        <Segments label={name} choices={choices} value={picked ?? ''} onChange={onPick} size="medium" off={off} />
      </Named>
    )
  }
  return (
    <Picker
      label={name}
      showLabel={!hideName}
      look="field"
      size="medium"
      choices={choices}
      none={all.length === 0 ? NOTHING : 'Pick one'}
      value={picked ?? null}
      onChange={onPick}
      off={off ?? (all.length === 0 ? NOTHING : undefined)}
    />
  )
}

const NOTHING = 'Nothing found yet'

function Named({ name, children }: { name: string | undefined; children: React.ReactNode }) {
  return (
    <div className="walk-asked">
      {name !== undefined && <span className="field-label" aria-hidden="true">{name}</span>}
      {children}
    </div>
  )
}
