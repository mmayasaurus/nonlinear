import type { ReactElement, ReactNode } from 'react'
import { Button as Pressed, type ButtonProps as PressedProps } from 'react-aria-components/Button'
import { ProgressBar } from 'react-aria-components/ProgressBar'
import { Icon } from '../icons/icon.tsx'
import type { IconName } from '../icons/icons.ts'
import { StatusMark } from '../icons/marks.tsx'
import './button.css'

type Base = Omit<PressedProps, 'className' | 'style' | 'children' | 'aria-label'>

interface ButtonProps extends Base {
  children: ReactNode
  /** `primary`: the one thing to do here, once on a screen. `danger`: what can't be taken
      back. `quiet`: no edge, in muted words. `text`: only words, in the accent color. */
  look?: 'primary' | 'secondary' | 'quiet' | 'danger' | 'text'
  /** 28, 30, 32 or 38 pixels high. */
  size?: 'small' | 'snug' | 'medium' | 'large'
  /** Goes before the words: an icon by its name, or a mark. */
  icon?: IconName | ReactElement
  /** The keys that do the same, such as `⌘ Enter`. */
  keys?: string
}

/** A button. `isPending` while it works: it keeps the focus and can't be pressed again. */
export function Button({
  children,
  look = 'secondary',
  size = 'medium',
  icon,
  keys,
  ...rest
}: ButtonProps) {
  return (
    <Pressed {...rest} className={`button button-${look} button-${size}`}>
      {rest.isPending ? <Working /> : <Lead icon={icon} />}
      {children}
      {keys && (
        <span className="button-keys" aria-hidden="true">
          {keys}
        </span>
      )}
    </Pressed>
  )
}

interface IconButtonProps extends Base {
  icon: IconName
  /** What it does, for whoever can't see it or doesn't know the icon. */
  label: string
  /** Its own size in pixels, both ways, and that of the icon in it. */
  size?: 26 | 28 | 30 | 32
  iconSize?: number
  /** With an edge of its own. */
  framed?: boolean
}

/** A button that is only an icon. */
export function IconButton({
  icon,
  label,
  size = 30,
  iconSize = 16,
  framed = false,
  ...rest
}: IconButtonProps) {
  return (
    <Pressed
      {...rest}
      aria-label={label}
      className={framed ? 'icon-button icon-button-framed' : 'icon-button'}
      style={{ width: size, height: size }}
    >
      <Icon name={icon} size={iconSize} />
    </Pressed>
  )
}

/** What goes before the words of a button, a line or a field. */
export function Lead({
  icon,
  size = 16,
}: {
  icon: IconName | ReactElement | undefined
  size?: number
}) {
  return typeof icon === 'string' ? <Icon name={icon} size={size} /> : icon
}

function Working() {
  return (
    <ProgressBar isIndeterminate aria-label="Working on it" className="working">
      <StatusMark kind="backlog" size={16} silent />
    </ProgressBar>
  )
}
