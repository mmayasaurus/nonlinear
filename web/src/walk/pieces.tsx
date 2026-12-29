import { use, type ReactElement, type ReactNode } from 'react'
import { Button as Pressed } from 'react-aria-components/Button'
import { Disclosure, DisclosurePanel } from 'react-aria-components/Disclosure'
import { Heading } from 'react-aria-components/Heading'
import { Icon } from '../icons/icon.tsx'
import { StatusMark } from '../icons/marks.tsx'
import { Button } from '../parts/button.tsx'
import { useGoesAway, type ReturnTo } from '../parts/hanging.ts'
import { webAddress } from '../parts/link.tsx'
import { Words } from '../parts/long-words.tsx'
import { clean } from '../parts/markdown.tsx'
import '../parts/press.ts'
import { About } from '../screens/said/about.tsx'
import type { Go } from '../wire/Go.ts'
import type { MacPane } from '../wire/MacPane.ts'
import { wordsOf, type How } from './how.ts'
import { Explains } from './props.ts'

/** A text of a walk. A name that somebody gave at a company can be in it, between backticks. So
    nothing in it is ever more than words and signs, and none of those turns the writing around. With `explain` a word that is explained has its little "i". */
export function Say({ children, explain = false }: { children: string; explain?: boolean }) {
  const explained = use(Explains).filter(({ word }) => explain && children.includes(word))
  return (
    <>
      {wordsOf(clean(children)).map(({ is, text }, i) =>
        is === 'signs' ? <code key={i}><Words>{text}</Words></code> : <Words key={i}>{text}</Words>,
      )}
      {explained.map(({ word, says }) => (
        <Goes key={word} returnTo={headHere}><About what={`What “${word}” means`}>{says}</About></Goes>
      ))}
    </>
  )
}

/** What the person said, and nobody checked. It is never green. */
export function SaidTick({ size = 18 }: { size?: number }) {
  return (
    <span className="walk-said" style={{ width: size, height: size }} aria-hidden="true">
      <Icon name="check" size={size - 6} />
    </span>
  )
}

/** How a step stands, as a mark. The words beside it say it too. */
export function HowMark({ how, isHere = false, size = 18 }: { how: How; isHere?: boolean; size?: number }) {
  if (how === 'said') return <SaidTick size={size} />
  if (how === 'cant_tell') return <StatusMark kind="backlog" size={size} silent />
  const kind = how === 'checked' ? 'done' : how === 'failed' ? 'stuck' : isHere ? 'progress' : 'todo'
  return <StatusMark kind={kind} size={size} silent />
}

export const howWords: Readonly<Record<How, string>> = {
  todo: '',
  said: 'You said so',
  checked: 'Checked',
  failed: 'Didn’t pass',
  cant_tell: 'Can’t tell',
}

export function Pill({ tone = 'mut', children }: { tone?: 'mut' | 'stuck' | 'prog' | 'acc'; children: string }) {
  return <span className="walk-pill" data-tone={tone}>{children}</span>
}

interface GoButtonProps {
  go: Go | null
  /** The button's own words, if the walk has some. */
  says: string | null
  /** Whose page it is, if it is somebody's. */
  company: string | null
  /** The step that it belongs to, for VoiceOver, where several stand on one page. */
  of?: string
  look?: 'primary' | 'secondary' | 'text'
  onOpenMac: (pane: MacPane) => void
}

/** The button that opens exactly the right place. An address on the internet has to be a safe
    one, and otherwise there is no button. */
export function GoButton({ go, says, company, of, look = 'secondary', onOpenMac }: GoButtonProps) {
  if (go === null) return null
  const words = says ?? ('mac' in go ? 'Open System Settings' : 'here' in go ? 'Open it here' : company === null ? 'Open the page' : `Open the page at ${company}`)
  const label = of === undefined ? {} : { label: `${words}: ${of}` }
  if ('mac' in go) return <Button look={look} icon="mac" {...label} onPress={() => { onOpenMac(go.mac) }}>{words}</Button>
  if ('here' in go) return <Button look={look} {...label} href={go.here}>{words}</Button>
  if (webAddress(go.page)?.protocol !== 'https:') return null
  return <Button look={look} icon="link" {...label} href={go.page}>{words}</Button>
}

interface FoldProps {
  title: string
  /** How many things are in there. */
  count?: number
  /** At the right, more quietly. It is there while the rest is folded, too. */
  note?: ReactNode
  /** Something else to press, at the right. */
  action?: ReactNode
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
  children: ReactNode
}

/** A box of which only the title shows until somebody opens it. */
export function Fold({ title, count, note, action, isOpen, onOpenChange, children }: FoldProps) {
  return (
    <Disclosure className="walk-fold" isExpanded={isOpen} onExpandedChange={onOpenChange}>
      <div className="walk-fold-head">
        <Heading level={2}>
          <Pressed slot="trigger" className="walk-fold-button">
            <Icon name="chevron" size={13} color="mut" />
            <Words>{title}</Words>
            {count !== undefined && <span className="walk-fold-count">{count}</span>}
          </Pressed>
        </Heading>
        {note !== undefined && <span className="walk-fold-note">{note}</span>}
        {action}
      </div>
      <DisclosurePanel className="walk-fold-inside">{children}</DisclosurePanel>
    </Disclosure>
  )
}

/** Around something that can go while it has the focus. */
export function Goes({ returnTo, children }: { returnTo: ReturnTo; children: ReactNode }) {
  return <span ref={useGoesAway<HTMLSpanElement>(returnTo)} className="walk-goes">{children}</span>
}

/** The head of the page that is open. It has the focus after a change, so it is read out. */
export const headHere: ReturnTo = () => document.querySelector<HTMLElement>('.walk h1')

interface HeadProps {
  /** Above the name. */
  over?: ReactNode
  mark?: ReactElement
  name: string
  children?: ReactNode
  /** "I know how this works". */
  action?: ReactNode
}

export function Head({ over, mark, name, children, action }: HeadProps) {
  return (
    <header className="walk-head" data-marked={mark !== undefined || undefined}>
      {mark}
      <div>
        {over !== undefined && <div className="walk-over">{over}</div>}
        <h1 tabIndex={-1}><Say>{name}</Say></h1>
        {children}
      </div>
      {action}
    </header>
  )
}

/** A small picture of the page that one should see, drawn by us and never a photo of it. */
export function Picture({ title, label, children }: { title: string; label: string; children: ReactNode }) {
  return (
    <figure className="walk-picture" aria-label={label}>
      <div className="walk-picture-top"><i /><i /><Words>{title}</Words></div>
      <div className="walk-picture-page">{children}</div>
    </figure>
  )
}
