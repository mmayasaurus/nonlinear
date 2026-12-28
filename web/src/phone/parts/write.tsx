import type { ReactNode } from 'react'
import { Field } from '../../parts/field.tsx'
import { Refused } from '../../parts/refused.tsx'
import type { Sending } from '../../parts/drafts.ts'
import { Round } from './press.tsx'

interface WriteProps {
  /** Whom it goes to, or what it is: "Write to agent-a". */
  label: string
  value: string
  onChange: (text: string) => void
  onSend: () => void
  sending: Sending
  below?: ReactNode
}

/** A line to write in, with its button. It grows with the text. Return begins a new line, as
    everywhere on an iPhone, so only the button sends. */
export function Write({ label, value, onChange, onSend, sending, below }: WriteProps) {
  return (
    <div className="write">
      <Field
        label={label}
        hideLabel
        placeholder={label}
        lines={1}
        value={value}
        onChange={onChange}
        end={<Round icon="send" size={23} label="Send" isDisabled={value.trim() === ''} isPending={sending.isSaving} onPress={onSend} />}
      />
      <Refused isKept={value.trim() !== ''}>{sending.refused}</Refused>
      {below}
    </div>
  )
}
