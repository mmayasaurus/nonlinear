import type { ReactElement } from 'react'
import { ToggleButton } from 'react-aria-components/ToggleButton'
import { ToggleButtonGroup } from 'react-aria-components/ToggleButtonGroup'
import type { IconName } from '../icons/icons.ts'
import { Lead } from './button.tsx'
import './segments.css'

interface SegmentsProps<K extends string> {
  /** What is chosen here, for VoiceOver. */
  label: string
  choices: readonly { id: K; name: string; icon?: IconName | ReactElement }[]
  value: K
  onChange: (value: K) => void
  /** `medium` for the ways to look at a whole screen. */
  size?: 'small' | 'medium'
}

/** A few choices side by side, one of them chosen. */
export function Segments<K extends string>({
  label,
  choices,
  value,
  onChange,
  size = 'small',
}: SegmentsProps<K>) {
  return (
    <ToggleButtonGroup
      aria-label={label}
      className={`segments segments-${size}`}
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={[value]}
      onSelectionChange={(keys) => {
        const now = choices.find(({ id }) => keys.has(id))
        if (now) onChange(now.id)
      }}
    >
      {choices.map(({ id, name, icon }) => (
        <ToggleButton key={id} id={id} className="segment">
          <Lead icon={icon} />
          <span className="segment-name" data-name={name}>
            {name}
          </span>
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  )
}
