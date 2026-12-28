import type { ReactNode } from 'react'
import {
  CheckboxButton,
  CheckboxField,
  type CheckboxFieldProps,
} from 'react-aria-components/Checkbox'
import { SwitchButton, SwitchField, type SwitchFieldProps } from 'react-aria-components/Switch'
import { ToggleButton } from 'react-aria-components/ToggleButton'
import { Icon } from '../icons/icon.tsx'
import { AnyWords } from './any-words.tsx'
import { useOff, type CanBeOff } from './off.tsx'
import './press.ts'
import './tick.css'

interface TickProps extends Omit<CheckboxFieldProps, 'className' | 'style' | 'children' | 'aria-label'>, CanBeOff {
  /** What is ticked. */
  label: string
  /** The words stand beside it already, in a list for example. */
  hideLabel?: boolean
}

/** A box to tick. */
export function Tick({ label, hideLabel = false, off, ...rest }: TickProps) {
  const { isOff, whileOff, describedBy, why } = useOff(off)
  return (
    <CheckboxField
      {...rest}
      {...whileOff}
      {...(isOff && { isReadOnly: true, 'aria-describedby': describedBy })}
      aria-label={hideLabel ? label : undefined}
      className="tick-field"
    >
      <CheckboxButton className={hideLabel ? 'tick tick-alone' : 'tick'}>
        {({ isSelected, isIndeterminate }) => (
          <>
            <TickBox on={isSelected} some={isIndeterminate} />
            {!hideLabel && <AnyWords inRow>{label}</AnyWords>}
          </>
        )}
      </CheckboxButton>
      {why}
    </CheckboxField>
  )
}

/** Only the box, for a line that is ticked as a whole. `some`: a part of what it stands
    for is ticked. */
export function TickBox({ on, some = false }: { on: boolean; some?: boolean }) {
  return (
    <span className="tick-box" data-on={on || some || undefined} aria-hidden="true">
      {some ? <span className="tick-some" /> : on && <Icon name="check" size={14} />}
    </span>
  )
}

interface ChipProps extends CanBeOff {
  children: string
  isOn: boolean
  onChange: (isOn: boolean) => void
}

/** A small word that is on or off, in a row of others: what a card shows, for example. */
export function Chip({ children, isOn, onChange, off }: ChipProps) {
  const { isOff, whileOff, describedBy, why } = useOff(off)
  return (
    <>
      <ToggleButton
        {...whileOff}
        {...(isOff && { 'aria-disabled': true, 'aria-describedby': describedBy })}
        className="chip"
        isSelected={isOn}
        onChange={(now) => {
          if (!isOff) onChange(now)
        }}
      >
        {isOn && <Icon name="check" size={14} />}
        <AnyWords inRow>{children}</AnyWords>
      </ToggleButton>
      {why}
    </>
  )
}

interface SwitchProps extends Omit<SwitchFieldProps, 'className' | 'style' | 'children' | 'aria-label'>, CanBeOff {
  /** What is on or off. */
  label: string
  /** What stands beside it, if not the label: "On", or nothing at all. */
  children?: ReactNode
}

/** Something that is on or off, and changes at once. */
export function Switch({ label, children, off, ...rest }: SwitchProps) {
  const { isOff, whileOff, describedBy, why } = useOff(off)
  return (
    <SwitchField
      {...rest}
      {...whileOff}
      {...(isOff && { isReadOnly: true, 'aria-describedby': describedBy })}
      aria-label={children === undefined ? undefined : label}
      className="switch-field"
    >
      <SwitchButton className="switch">
        <span className="switch-track" aria-hidden="true">
          <span className="switch-knob" />
        </span>
        <AnyWords inRow>{children ?? label}</AnyWords>
      </SwitchButton>
      {why}
    </SwitchField>
  )
}
