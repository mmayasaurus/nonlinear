import type { ReactElement, ReactNode } from 'react'
import { Label, RadioButton, RadioField, RadioGroup } from 'react-aria-components/RadioGroup'
import { Icon } from '../icons/icon.tsx'
import type { IconName } from '../icons/icons.ts'
import { Lead, MayBeOff } from './button.tsx'
import { useOff, type CanBeOff } from './off.tsx'
import './choices.css'

interface CardChoice<K extends string> {
  id: K
  name: string
  /** What it means, below the name. If it can't be chosen now, this says why. */
  note?: ReactNode
  icon?: IconName | ReactElement
  isDisabled?: boolean
}

interface ChoicesProps<K extends string> extends CanBeOff {
  /** The question. */
  label: string
  /** It stands above already, as the title of the page for example. */
  hideLabel?: boolean
  choices: readonly CardChoice<K>[]
  value: K | null
  onChange: (value: K) => void
}

/** A few answers with a word about each, one below the other. One of them is chosen, and
    nothing happens before the button that goes on. */
export function Choices<K extends string>({
  label,
  hideLabel = false,
  choices,
  value,
  onChange,
  off,
}: ChoicesProps<K>) {
  const { whileOff, describedBy, why } = useOff(off)
  return (
    <RadioGroup
      {...whileOff}
      isReadOnly={off !== undefined}
      className="choices"
      aria-label={hideLabel ? label : undefined}
      value={value}
      onChange={(now) => {
        const choice = choices.find(({ id }) => id === now)
        if (choice) onChange(choice.id)
      }}
    >
      {!hideLabel && <Label className="choices-label">{label}</Label>}
      {choices.map(({ id, name, note, icon, isDisabled }) => (
        <RadioField
          key={id}
          value={id}
          isDisabled={isDisabled}
          aria-describedby={describedBy}
          className="choice-field"
        >
          <RadioButton className="choice">
            {({ isSelected }) => (
              <>
                {icon && (
                  <span className="choice-icon">
                    <Lead icon={icon} size={24} />
                  </span>
                )}
                <Words name={name} note={note} />
                {isSelected && (
                  <span className="choice-chosen">
                    <Icon name="check" />
                  </span>
                )}
              </>
            )}
          </RadioButton>
        </RadioField>
      ))}
      {why}
    </RadioGroup>
  )
}

interface AnswerProps extends CanBeOff {
  /** The answer in a few words. */
  children: string
  /** What happens then. */
  note?: ReactNode
  icon?: IconName | ReactElement
  /** Whose advice it is, such as "agent-a’s pick". It has an edge then. */
  pick?: string
  onPress: () => void
  isDisabled?: boolean
}

/** An answer to a question. One press gives it. */
export function Answer({ children, note, icon, pick, onPress, isDisabled, off }: AnswerProps) {
  return (
    <MayBeOff
      className="choice"
      data-pick={pick ? true : undefined}
      onPress={onPress}
      isDisabled={isDisabled}
      off={off}
    >
      <Lead icon={icon} size={20} />
      <Words name={children} note={note} />
      {pick && <span className="choice-pick">{pick}</span>}
    </MayBeOff>
  )
}

function Words({ name, note }: { name: string; note: ReactNode }) {
  return (
    <span className="choice-words">
      <span className="choice-name">{name}</span>
      {note && <span className="choice-note">{note}</span>}
    </span>
  )
}
