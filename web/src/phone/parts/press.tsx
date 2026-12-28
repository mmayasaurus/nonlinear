import { useEffect, type ReactElement, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { AnyWords } from '../../parts/any-words.tsx'
import { Lead, MayBeOff } from '../../parts/button.tsx'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { Leads } from '../../parts/link.tsx'

// What a finger presses. All of it is at least 44 by 44 pixels, whatever it says, and nothing
// needs a pointer that can rest on it.

interface Does {
  onPress: () => void
  /** On its way: it keeps the focus and can't be pressed again. */
  isPending?: boolean | undefined
  /** It waits for something here, such as a field that is still empty. */
  isDisabled?: boolean | undefined
  href?: undefined
}
interface Goes {
  href: string
  onPress?: undefined
  isPending?: undefined
  isDisabled?: undefined
}
type Pressed = Does | Goes

/** One way or the other, the same look. */
function Any({ className, label, children, ...way }: Pressed & { className: string; label?: string | undefined; children: ReactNode }) {
  if (way.href !== undefined) return <Leads href={way.href} label={label} className={className}>{children}</Leads>
  return (
    <MayBeOff className={className} aria-label={label} onPress={way.onPress} isPending={way.isPending ?? false} isDisabled={way.isDisabled ?? false}>
      {children}
    </MayBeOff>
  )
}

type BigProps = Pressed & {
  children: ReactNode
  /** `yes`: the one thing to do here. `other`: another way. `quiet`: only words. `danger`: what
      an agent or somebody else would lose something by. */
  look?: 'yes' | 'other' | 'quiet' | 'danger'
  icon?: IconName | ReactElement
  /** Below its words: whose advice it is. */
  note?: string | undefined
}

/** As wide as the screen, where the thumb is. */
export function Big({ children, look = 'other', icon, note, ...way }: BigProps) {
  return (
    <Any {...way} className={`big big-${look}`}>
      <Lead icon={icon} size={21} />
      <span className="big-words">
        <AnyWords>{children}</AnyWords>
        {note !== undefined && <span className="big-note"><AnyWords>{note}</AnyWords></span>}
      </span>
    </Any>
  )
}

/** Only an icon. `label` says what it does. */
export function Round({ icon, label, size = 25, tone = 'acc', ...way }: Pressed & { icon: IconName; label: string; size?: number; tone?: 'acc' | 'mut' }) {
  return (
    <Any {...way} label={label} className={`round round-${tone}`}>
      <Icon name={icon} size={size} />
    </Any>
  )
}

/** Only words, in the accent color: "Later", "Cancel", "Take back". */
export function Say({ children, isStrong = false, label, ...way }: Pressed & { children: string; isStrong?: boolean; label?: string }) {
  return <Any {...way} label={label} className={isStrong ? 'say say-strong' : 'say'}>{children}</Any>
}

/** A value that can be changed, with its mark. `label` names what it is of: "Status: To do". */
export function Pill({ children, icon, label, isPending = false, onPress }: { children: string; icon: IconName | ReactElement; label: string; isPending?: boolean; onPress: () => void }) {
  return (
    <Any onPress={onPress} isPending={isPending} label={label} className="pill">
      <Lead icon={icon} size={19} />
      <span><AnyWords>{children}</AnyWords></span>
    </Any>
  )
}

type LineProps = Pressed & {
  children: ReactNode
  icon?: IconName | ReactElement
  /** At its end: what is chosen now. */
  now?: ReactNode
  /** It opens another page of choices. */
  leads?: boolean
  tone?: 'stuck'
}

/** One line of a list of things to do or to set. */
export function Line({ children, icon, now, leads = false, tone, ...way }: LineProps) {
  return (
    <Any {...way} className={tone ? `line line-${tone}` : 'line'}>
      <Lead icon={icon} size={23} />
      <span className="line-words"><AnyWords>{children}</AnyWords></span>
      {now !== undefined && <span className="line-now"><AnyWords>{now}</AnyWords></span>}
      {leads && <Icon name="chevron" size={18} color="mut" />}
    </Any>
  )
}


/** A button that is there only once something was typed. It would come up behind the keyboard,
    and nobody would know of it, so it brings itself into sight. Once it was pressed it goes, and
    `returnTo` says where the focus goes then: to the field. */
export function ComesUp({ returnTo, children }: { returnTo: ReturnTo; children: ReactNode }) {
  const box = useGoesAway<HTMLDivElement>(returnTo)
  useEffect(() => { box.current?.scrollIntoView({ block: 'nearest' }) }, [box])
  return <div ref={box}>{children}</div>
}
