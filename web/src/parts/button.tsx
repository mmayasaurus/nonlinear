import { createContext, use, type ReactElement, type ReactNode, type Ref } from 'react'
import { Button as Pressed, type ButtonProps as PressedProps } from 'react-aria-components/Button'
import { ProgressBar } from 'react-aria-components/ProgressBar'
import { Icon } from '../icons/icon.tsx'
import type { IconName } from '../icons/icons.ts'
import { StatusMark } from '../icons/marks.tsx'
import { AnyWords } from './any-words.tsx'
import './composing.ts'
import './letters.ts'
import { Leads, type Leading } from './link.tsx'
import { AllOff, useOff, type CanBeOff } from './off.tsx'
import './press.ts'
import './button.css'

// A head can leave just the icon when the words no longer fit.
export const HeadButtons = createContext(false)

type MayBeOffProps = PressedProps &
  CanBeOff & {
    ref?: Ref<HTMLButtonElement>
    /** It is meant to be pressed again and again, such as "The month after". Of any other
        button the second half of a double press does nothing. */
    again?: boolean
  }
type Base = Omit<MayBeOffProps, 'className' | 'style' | 'children' | 'aria-label'>

interface ButtonLook {
  children: ReactNode
  /** `primary`: the one thing to do here, once on a screen. `danger`: what can't be taken
      back. `quiet`: no edge, in muted words. `plain`: no edge, in ink, for the bar over
      several issues. `text`: only words, in the accent color. */
  look?: 'primary' | 'secondary' | 'quiet' | 'plain' | 'danger' | 'text'
  /** 20, 28, 30, 32, 34 or 38 pixels high. `tiny` is for the "+2" behind flags. */
  size?: 'tiny' | 'small' | 'snug' | 'medium' | 'tall' | 'large'
  /** What VoiceOver says, if the words alone aren't enough: "2 more, show all". */
  label?: string
  /** Goes before the words: an icon by its name, or a mark. */
  icon?: IconName | ReactElement
  /** In a narrow head show this icon alone. With true, keep the usual icon. */
  compactIcon?: IconName | true
  /** The keys that do the same, such as `⌘ Enter`. */
  keys?: string
}
type ButtonProps = ButtonLook & ((Base & { href?: undefined }) | Leading)

/** A button that may be off. React Aria's `isPending` does what that needs: it keeps the
    focus and the pointer, and nothing that is pressed gets through, not even to a menu that
    the button opens. */
export function MayBeOff({ off, again = false, caption, ...rest }: MayBeOffProps & { caption?: string | undefined }) {
  const { isOff, whileOff, describedBy, why } = useOff(off, false, caption)
  return (
    <>
      <Pressed
        {...rest}
        {...whileOff}
        {...(again && { 'data-again': true })}
        {...(isOff && { 'aria-describedby': describedBy, isPending: true })}
      />
      {why}
    </>
  )
}

/** A button. `isPending` while it works: it keeps the focus and can't be pressed again.
    `isDisabled` while it waits for something here, such as a field that is still empty.
    With an `href` it leads somewhere instead, and is a link. */
export function Button({
  children,
  look = 'secondary',
  size = 'medium',
  icon,
  compactIcon,
  keys,
  label,
  ...rest
}: ButtonProps) {
  const className = `button button-${look} button-${size}`
  const inHead = use(HeadButtons)
  const compact = (typeof compactIcon === 'string' || (!!icon && (inHead || compactIcon))) && typeof children === 'string'
  const name = compact ? label ?? children : label
  const words = (
    <>
      <AnyWords inRow>{children}</AnyWords>
      {keys && (
        <span className="button-keys" aria-hidden="true">
          <AnyWords>{keys}</AnyWords>
        </span>
      )}
    </>
  )
  const caption = compact ? <span className="button-caption">{words}</span> : words
  const isAllOff = use(AllOff) !== undefined
  const mark = typeof compactIcon === 'string' ? <span className="button-compact"><Icon name={compactIcon} size={16} /></span> : <Lead icon={icon} />
  if (rest.href !== undefined) {
    const Link = compact ? CompactLink : Leads
    return <Link href={rest.href} label={name} className={className}>{mark}{caption}</Link>
  }
  return (
    <MayBeOff {...rest} aria-label={keys ? label : name} caption={compact ? name : undefined} className={className}>
      {rest.isPending && rest.off === undefined && !isAllOff ? <Working /> : mark}
      {caption}
      {/* With a shortcut the words name the button. Keep them for VoiceOver in the icon-only view. */}
      {compact && keys && !label && <span className="button-compact unseen">{children}</span>}
    </MayBeOff>
  )
}

function CompactLink(props: Parameters<typeof Leads>[0]) {
  const { whileOff, why } = useOff(undefined, true, props.label)
  return <><Leads {...props} {...whileOff} />{why}</>
}

interface IconButtonProps extends Base {
  icon: IconName
  /** What it does, for whoever can't see it or doesn't know the icon. */
  label: string
  /** Its own size in pixels, both ways, and that of the icon in it. */
  size?: 26 | 28 | 30 | 32 | 34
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
    <MayBeOff
      {...rest}
      aria-label={label}
      className={framed ? 'icon-button icon-button-framed' : 'icon-button'}
      style={{ width: size, height: size }}
    >
      <Icon name={icon} size={iconSize} />
    </MayBeOff>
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
