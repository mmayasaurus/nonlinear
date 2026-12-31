import { use, useState, type CSSProperties, type KeyboardEvent, type ReactElement, type ReactNode, type Ref } from 'react'
import {
  FieldError,
  Input,
  Label,
  Text,
  TextArea,
  TextField,
  type TextFieldProps,
} from 'react-aria-components/TextField'
import type { IconName } from '../icons/icons.ts'
import { AnyWords } from './any-words.tsx'
import './composing.ts'
import './letters.ts'
import { Lead } from './button.tsx'
import { AWAY, ONLY_HERE } from './away.ts'
import { AllOff, useOff, type CanBeOff } from './off.tsx'
import './field.css'

interface FieldProps
  extends Omit<TextFieldProps, 'className' | 'style' | 'children' | 'aria-label' | 'isInvalid'>, CanBeOff {
  label: string
  /** The label is only for VoiceOver: what stands around the field says it already. */
  hideLabel?: boolean
  placeholder?: string
  /** What to know about it, below. */
  hint?: ReactNode
  /** What is wrong with what stands there now, and what to do. */
  error?: ReactNode
  /** Several lines: this many at first, and it grows with the text. */
  lines?: number
  /** `large` stands alone, `medium` in a form with others. `bare` has no box at all: the
      text looks as the text around it, for a title that is changed in its place. */
  look?: 'large' | 'medium' | 'bare'
  icon?: IconName | ReactElement
  /** At its end, inside the box: a `Button` that sends it, for example. */
  end?: ReactNode
  /** In pixels. Without one it is as wide as there is room. */
  width?: number
  inputRef?: Ref<HTMLInputElement> | Ref<HTMLTextAreaElement>
}

/** Nothing can be written in a field that is off, so its keys would mean something else:
    Backspace is "one page back" to WebKit, and Enter sends the form around it. A window around it
    can have an Enter of its own that saves, and doesn't hear this one either. */
function holdBack(event: KeyboardEvent) {
  if (event.key === 'Backspace' || event.key === 'Enter') event.preventDefault()
  if (event.key === 'Enter') event.stopPropagation()
}
/** In one line, Enter does nothing but send that form. */
function sendsNothing(event: KeyboardEvent) {
  if (event.key === 'Enter') event.preventDefault()
}

/** Something to write in. It never stops taking letters because Nonlinear doesn't answer: only
    saving waits then, and it says so below what is written. */
export function Field({
  label,
  hideLabel = false,
  placeholder,
  hint,
  error,
  lines,
  look = 'large',
  icon,
  end,
  width,
  inputRef,
  off,
  ...rest
}: FieldProps) {
  const around = use(AllOff)
  const isAway = (off ?? around) === AWAY
  const { isOff, whileOff, describedBy, why } = useOff(off, isAway)
  const input = { placeholder, onKeyDown: isOff ? holdBack : isAway && lines === undefined ? sendsNothing : undefined }
  /** Something was written since Nonlinear is away. What stood there before may well be saved. */
  const [isOnlyHere, setOnlyHere] = useState(false)
  if (isOnlyHere && !isAway) setOnlyHere(false)
  return (
    <TextField
      {...rest}
      onChange={(text) => {
        if (isAway) setOnlyHere(true)
        rest.onChange?.(text)
      }}
      {...whileOff}
      // Whoever goes into a field that is off, or leaves it, does that for the screen too.
      onFocus={(event) => {
        rest.onFocus?.(event)
        whileOff.onFocus?.(event)
      }}
      onBlur={(event) => {
        rest.onBlur?.(event)
        whileOff.onBlur?.()
      }}
      {...(isOff && { isReadOnly: true, 'aria-describedby': describedBy })}
      aria-label={hideLabel ? label : undefined}
      isInvalid={Boolean(error)}
      className={`field field-${look}`}
      style={{ width }}
    >
      {!hideLabel && <Label className="field-label"><AnyWords>{label}</AnyWords></Label>}
      <div className={end ? 'field-box field-box-end' : 'field-box'}>
        <Lead icon={icon} />
        {lines === undefined ? (
          <Input {...input} ref={inputRef as Ref<HTMLInputElement>} />
        ) : (
          <TextArea {...input} ref={inputRef as Ref<HTMLTextAreaElement>} rows={lines} style={{ '--field-lines': lines } as CSSProperties} />
        )}
        <AnyWords inRow>{end}</AnyWords>
      </div>
      {why}
      {error ? (
        <FieldError className="field-error">
          <Lead icon="blocked" size={15} />
          <span><AnyWords>{error}</AnyWords></span>
        </FieldError>
      ) : (
        hint && (
          <Text slot="description" className="field-hint">
            <AnyWords>{hint}</AnyWords>
          </Text>
        )
      )}
      {isOnlyHere && rest.value !== '' && (
        <span className="field-only-here">
          <Lead icon="away" size={14} />
          {ONLY_HERE}
        </span>
      )}
    </TextField>
  )
}
