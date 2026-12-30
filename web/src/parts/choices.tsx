import type { ReactElement, ReactNode, Ref } from 'react'
import { Label, RadioButton, RadioField, RadioGroup } from 'react-aria-components/RadioGroup'
import { Icon } from '../icons/icon.tsx'
import type { IconName } from '../icons/icons.ts'
import { AnyWords } from './any-words.tsx'
import { Lead, MayBeOff } from './button.tsx'
import { useOff, type CanBeOff } from './off.tsx'
import './press.ts'
import './choices.css'

interface CardChoice<K extends string> {
  id: K
  name: string
  /** What it means, below the name. If it can't be chosen now, this says why. */
  note?: ReactNode
  icon?: IconName | ReactElement
  isDisabled?: boolean
  /** On a card, at its right: something to press that belongs to it, such as a `Picker`. It stands
      beside what is chosen and not in it, so that Tab and VoiceOver get to it. */
  end?: ReactElement
}

interface ChoicesProps<K extends string> extends CanBeOff {
  /** The question. */
  label: string
  /** It stands above already, as the title of the page for example. */
  hideLabel?: boolean
  choices: readonly CardChoice<K>[]
  value: K | null
  onChange: (value: K) => void
  /** `cards` for big answers with a sentence about each. `lines` for more of them, in one
      box, with a word at the right. `steps` for a setting: in one box too, with a sentence
      below each name. `beside` for two or three with a sentence about each, side by side. */
  look?: 'cards' | 'lines' | 'steps' | 'beside'
}

/** A few answers with a word about each, one below the other. One of them is chosen, and
    nothing happens before the button that goes on. */
export function Choices<K extends string>({
  label,
  hideLabel = false,
  choices,
  value,
  onChange,
  look = 'cards',
  off,
}: ChoicesProps<K>) {
  const { isOff, whileOff, describedBy, why } = useOff(off)
  const isLines = look === 'lines' || look === 'steps'
  return (
    <RadioGroup
      {...whileOff}
      isReadOnly={isOff}
      className={look === 'steps' ? 'choices choices-lines choices-steps' : `choices choices-${look}`}
      aria-label={hideLabel ? label : undefined}
      value={value}
      onChange={(now) => {
        const choice = choices.find(({ id }) => id === now)
        if (choice) onChange(choice.id)
      }}
    >
      {!hideLabel && <Label className="choices-label"><AnyWords>{label}</AnyWords></Label>}
      <div className="choices-all">
        {choices.map(({ id, name, note, icon, isDisabled, end }) => (
          <RadioField
            key={id}
            value={id}
            isDisabled={isDisabled}
            aria-describedby={describedBy}
            className="choice-field"
            data-end={end ? true : undefined}
          >
            <RadioButton className={isLines ? 'choice-line' : 'choice'}>
              {({ isSelected }) =>
                isLines ? (
                  <>
                    <span className="choice-ring" />
                    <Lead icon={icon} size={18} />
                    {look === 'steps' ? <NameAndNote name={name} note={note} /> : (
                      <>
                        <span className="choice-line-name"><AnyWords>{name}</AnyWords></span>
                        {note && <span className="choice-line-note"><AnyWords>{note}</AnyWords></span>}
                      </>
                    )}
                  </>
                ) : look === 'beside' ? (
                  <>
                    <span className="choice-ring" />
                    <NameAndNote name={name} note={note} />
                  </>
                ) : (
                  <>
                    {icon && (
                      <span className="choice-icon">
                        <Lead icon={icon} size={24} />
                      </span>
                    )}
                    <NameAndNote name={name} note={note} />
                    {isSelected && (
                      <span className="choice-chosen">
                        <Icon name="check" />
                      </span>
                    )}
                  </>
                )
              }
            </RadioButton>
            {/* Its keys are its own: an arrow in it doesn't choose another card. */}
            {end && <span className="choice-end" onKeyDown={(event) => { event.stopPropagation() }}><Lead icon={end} /></span>}
          </RadioField>
        ))}
      </div>
      {why}
    </RadioGroup>
  )
}

interface SwatchesProps<K extends string> extends CanBeOff {
  /** What is picked here, such as "Mark" or "Face". */
  label: string
  /** It stands beside or above already. */
  hideLabel?: boolean
  /** What each one looks like, without words: a `ProjectMark` or `LabelDot` of 22 pixels, a
      `Portrait` of 44. `name` is for whoever can't see it. */
  choices: readonly { id: K; name: string; show: ReactElement }[]
  value: K | null
  onChange: (value: K) => void
  /** Says the name of the one that is chosen, behind the row. */
  showName?: boolean
}

/** A row of colors, marks or faces. One of them is picked. */
export function Swatches<K extends string>({
  label,
  hideLabel = false,
  choices,
  value,
  onChange,
  showName = false,
  off,
}: SwatchesProps<K>) {
  const { isOff, whileOff, describedBy, why } = useOff(off)
  return (
    <RadioGroup
      {...whileOff}
      isReadOnly={isOff}
      className="swatches"
      orientation="horizontal"
      aria-label={hideLabel ? label : undefined}
      value={value}
      onChange={(now) => {
        const choice = choices.find(({ id }) => id === now)
        if (choice) onChange(choice.id)
      }}
    >
      {!hideLabel && <Label className="choices-label"><AnyWords>{label}</AnyWords></Label>}
      <div className="swatches-row">
        {choices.map(({ id, name, show }) => (
          <RadioField key={id} value={id} aria-label={name} aria-describedby={describedBy} className="swatch-field">
            <RadioButton className="swatch">{show}</RadioButton>
          </RadioField>
        ))}
        {showName && (
          <span className="swatches-name">
            <AnyWords>{choices.find(({ id }) => id === value)?.name}</AnyWords>
          </span>
        )}
      </div>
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
  /** An answer is on its way. It keeps the focus, and can't be pressed again. */
  isPending?: boolean
  ref?: Ref<HTMLButtonElement>
}

/** An answer to a question. One press gives it. */
export function Answer({ children, note, icon, pick, onPress, isDisabled, isPending, off, ref }: AnswerProps) {
  return (
    <MayBeOff
      ref={ref}
      className="choice choice-answer"
      data-pick={pick ? true : undefined}
      onPress={onPress}
      isDisabled={isDisabled}
      isPending={isPending}
      off={off}
    >
      <Lead icon={icon} size={20} />
      <NameAndNote name={children} note={note} />
      {pick && <span className="choice-pick"><AnyWords>{pick}</AnyWords></span>}
    </MayBeOff>
  )
}

function NameAndNote({ name, note }: { name: string; note: ReactNode }) {
  return (
    <span className="choice-words">
      <span className="choice-name"><AnyWords>{name}</AnyWords></span>
      {note && <span className="choice-note"><AnyWords>{note}</AnyWords></span>}
    </span>
  )
}
