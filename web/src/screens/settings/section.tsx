import { use, useId, useState, type ReactNode, type Ref } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { AnyWords } from '../../parts/any-words.tsx'
import { MayBeOff } from '../../parts/button.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Around } from '../shell/around.ts'
import { settingIn } from './table.ts'
import './section.css'

// What every page of Settings is made of: sections with a heading, each with its rows in a card,
// and under "More options" what hardly anybody needs. ./table.ts says what stands where.

interface SectionProps {
  /** Its heading. Without one the card stands by itself. */
  name?: string
  /** Its heading for VoiceOver alone, if none is in sight. */
  label?: string
  /** The setting that the whole section is. */
  setting?: string | undefined
  /** What a word of the heading means: an `About`. */
  about?: ReactNode
  /** At the right of the heading. */
  end?: ReactNode
  /** Below the heading. */
  note?: ReactNode
  /** The rows bring their own card, or need none. */
  bare?: boolean
  /** The name by which the page finds its own lines. */
  place?: string
  children: ReactNode
  ref?: Ref<HTMLElement>
}

export function Section({ name, label, setting, about, end, note, bare = false, place, children, ref }: SectionProps) {
  const id = useId()
  return (
    <section ref={ref} tabIndex={-1} className="set-section" data-place={place} data-setting={setting} aria-labelledby={name === undefined && label === undefined ? undefined : id}>
      {name === undefined && label !== undefined && <h2 id={id} className="unseen">{label}</h2>}
      {name !== undefined && (
        <div className="set-heading">
          <h2 id={id}>{name}</h2>
          {about}
          {end !== undefined && <span className="set-heading-end">{end}</span>}
        </div>
      )}
      {note !== undefined && <p className="set-note"><AnyWords>{note}</AnyWords></p>}
      {bare ? children : <div className="set-card">{children}</div>}
    </section>
  )
}

interface SettingProps {
  /** Its `id` in ./table.ts. A row without one is no setting of its own, such as a folder. */
  id?: string | undefined
  name: string
  children?: ReactNode
  /** What to know about it, below the name. */
  hint?: ReactNode
  /** What a word of it means: an `About`. It stands behind the name. */
  about?: ReactNode
  /** What it is set to needs the whole width, below the name. */
  wide?: boolean
}

/** One row: what it is at the left, what it is set to at the right. */
export function Setting({ id, name, children, hint, about, wide = false }: SettingProps) {
  return (
    <section className="set-row" data-setting={id} data-wide={wide || undefined} aria-label={name}>
      <div className="set-words">
        <h3><Words>{name}</Words>{about}</h3>
        {hint !== undefined && <p className="set-hint"><AnyWords>{hint}</AnyWords></p>}
      </div>
      {children !== undefined && <div className="set-value">{children}</div>}
    </section>
  )
}

interface MoreProps {
  /** How many settings are folded. */
  count?: number
  /** Which ones, in a few words. */
  about?: string
  /** Something in it isn't saved yet, so it is open at first. */
  isBegun?: boolean
  /** Why it can't be closed: a protection in it is off, and nobody may overlook that. */
  stays?: string | undefined
  /** The settings in it. It opens for whoever looks for one of them. */
  holds: readonly string[]
  children: ReactNode
}

/** What hardly anybody needs, folded. Never put in it what grants a right, costs money, can lose
    something or weakens a protection, and nothing that is wrong right now. */
export function More({ count, about, isBegun = false, stays, holds, children }: MoreProps) {
  const around = use(Around)
  const asked = settingIn(around?.choices ?? '')
  const turn = asked !== undefined && holds.includes(asked) ? around?.entry : undefined
  const [isOpen, setOpen] = useState(isBegun || turn !== undefined)
  const [seen, setSeen] = useState(turn)
  if (seen !== turn) {
    setSeen(turn)
    if (turn !== undefined) setOpen(true)
  }
  // Afterwards it stays open until somebody closes it, or it would go from under whoever set the limit again.
  if (stays !== undefined && !isOpen) setOpen(true)
  return (
    <div className="set-more">
      <MayBeOff again off={stays} className="set-more-button" aria-expanded={isOpen} onPress={() => { setOpen(!isOpen) }}>
        <span className="set-more-caret"><Icon name="chevron" size={14} color="mut" /></span>
        <strong>More options</strong>
        {count !== undefined && <span>{count}</span>}
        {about !== undefined && !isOpen && <span>{about}</span>}
      </MayBeOff>
      {isOpen && children}
    </div>
  )
}
