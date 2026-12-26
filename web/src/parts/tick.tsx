import type { ReactNode } from 'react'
import {
  CheckboxButton,
  CheckboxField,
  type CheckboxFieldProps,
} from 'react-aria-components/Checkbox'
import { SwitchButton, SwitchField, type SwitchFieldProps } from 'react-aria-components/Switch'
import { Icon } from '../icons/icon.tsx'
import './tick.css'

interface TickProps extends Omit<CheckboxFieldProps, 'className' | 'style' | 'children' | 'aria-label'> {
  /** What is ticked. */
  label: string
  /** The words stand beside it already, in a list for example. */
  hideLabel?: boolean
}

/** A box to tick. */
export function Tick({ label, hideLabel = false, ...rest }: TickProps) {
  return (
    <CheckboxField {...rest} aria-label={hideLabel ? label : undefined} className="tick-field">
      <CheckboxButton className={hideLabel ? 'tick tick-alone' : 'tick'}>
        {({ isSelected, isIndeterminate }) => (
          <>
            <TickBox on={isSelected} some={isIndeterminate} />
            {!hideLabel && label}
          </>
        )}
      </CheckboxButton>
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

interface SwitchProps extends Omit<SwitchFieldProps, 'className' | 'style' | 'children' | 'aria-label'> {
  /** What is on or off. */
  label: string
  /** What stands beside it, if not the label: "On", or nothing at all. */
  children?: ReactNode
}

/** Something that is on or off, and changes at once. */
export function Switch({ label, children, ...rest }: SwitchProps) {
  return (
    <SwitchField {...rest} aria-label={children === undefined ? undefined : label} className="switch-field">
      <SwitchButton className="switch">
        <span className="switch-track" aria-hidden="true">
          <span className="switch-knob" />
        </span>
        {children ?? label}
      </SwitchButton>
    </SwitchField>
  )
}
