import type { Color } from '../theme/palettes.ts'
import { filled, heavy, type IconName } from './icons.ts'
import { Ink } from './ink.tsx'
import './icons.css'

interface IconProps {
  name: IconName
  /** In pixels, both ways. */
  size?: number
  /** Without one it has the color of the text around it. */
  color?: Color | undefined
  /** What it means, if no words beside it say so. Without one VoiceOver passes it by. */
  label?: string | undefined
}

export function Icon({ name, size = 18, color, label }: IconProps) {
  return (
    <svg
      className="mark"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled.has(name) ? 'currentColor' : 'none'}
      stroke={filled.has(name) ? 'none' : 'currentColor'}
      strokeWidth={heavy.has(name) ? 2.6 : 1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={color && { color: `var(--${color})` }}
      {...said(label)}
    >
      <Ink name={name} />
    </svg>
  )
}

/** For VoiceOver: a picture with a name, or nothing at all. */
export function said(label: string | undefined) {
  return label ? ({ role: 'img', 'aria-label': label } as const) : ({ 'aria-hidden': true } as const)
}
