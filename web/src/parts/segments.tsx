import type { ReactElement } from 'react'
import { ToggleButton } from 'react-aria-components/ToggleButton'
import { ToggleButtonGroup } from 'react-aria-components/ToggleButtonGroup'
import type { IconName } from '../icons/icons.ts'
import { AnyWords } from './any-words.tsx'
import { Lead } from './button.tsx'
import { useOff, type CanBeOff } from './off.tsx'
import './press.ts'
import './segments.css'

interface SegmentsProps<K extends string> extends CanBeOff {
  /** What is chosen here, for VoiceOver. */
  label: string
  /** `spoken`: for VoiceOver, where the icon says something that the name doesn’t. It begins with the name. */
  choices: readonly { id: K; name: string; spoken?: string; icon?: IconName | ReactElement }[]
  /** `null`: nobody has chosen yet. */
  value: K | null
  onChange: (value: K) => void
  /** `medium` for the ways to look at a whole screen. */
  size?: 'small' | 'medium'
}

/** A few choices side by side, one of them chosen. Once one is, there always is one. */
export function Segments<K extends string>({
  label,
  choices,
  value,
  onChange,
  size = 'small',
  off,
}: SegmentsProps<K>) {
  const { isOff, whileOff, describedBy, why } = useOff(off)
  const { onFocus, onBlur, ...around } = whileOff
  return (
    <>
      <ToggleButtonGroup
        {...around}
        aria-label={label}
        className={`segments segments-${size}`}
        selectionMode="single"
        disallowEmptySelection
        selectedKeys={value === null ? [] : [value]}
        onSelectionChange={(keys) => {
          const now = choices.find(({ id }) => keys.has(id))
          if (now && !isOff) onChange(now.id)
        }}
      >
        {choices.map(({ id, name, spoken, icon }) => (
          <ToggleButton
            key={id}
            id={id}
            className="segment"
            {...(spoken !== undefined && { 'aria-label': spoken })}
            {...(isOff && {
              'aria-disabled': true,
              'aria-describedby': describedBy,
              onFocus,
              onBlur,
            })}
          >
            <Lead icon={icon} />
            <span className="segment-name">
              <AnyWords inRow>{name}</AnyWords>
              <span className="segment-widest" aria-hidden="true">
                <AnyWords>{name}</AnyWords>
              </span>
            </span>
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      {why}
    </>
  )
}
