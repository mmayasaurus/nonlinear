import type { ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { MayBeOff } from '../../parts/button.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import { useClock, when } from '../../parts/ago.tsx'
import { Segments } from '../../parts/segments.tsx'
import type { IconName } from '../../icons/icons.ts'
import { Words } from '../../parts/long-words.tsx'
import { WhileHere } from '../../parts/while-here.tsx'
import { whoName } from '../issues/words.tsx'
import { About } from '../said/about.tsx'
import type { Health, HealthSaid, Scope, Which } from './made-of.ts'
import { healthName } from './words.ts'
import '../team/step.css'
import '../usage/usage.css'
import './planning.css'

/** Narrower than this, in pixels, a page of planning has one column. The style sheets say it too. */
export const SMALL = 1001

/** Opens the issues behind a number. `day`: as it stood at the end of that day, and `null` is now. */
export type OnShow = (of: Scope, which: Which, day: string | null) => void
/** Opens a list with these issues. `title` says what they have in common. */
export type OnShowIssues = (issues: string[], title: string) => void

const shapes: Record<Health, ReactNode> = {
  on_track: <circle cx="6" cy="6" r="5" />,
  at_risk: <path d="M6 .8 11.6 11H.4z" />,
  off_track: <path d="M6 0l6 6-6 6-6-6z" />,
}

/** How it is going, as somebody said it. Its shape says it too, and never the color alone. */
export function HealthWord({ health, size = 14 }: { health: Health; size?: 14 | 15 | 17 }) {
  return (
    <span className="health" data-health={health} data-size={size}>
      <svg viewBox="0 0 12 12" width={size - 2} height={size - 2} fill="currentColor" aria-hidden="true">{shapes[health]}</svg>
      {healthName(health)}
    </span>
  )
}

/** "You, on Monday" */
export function SaidBy({ said: { by, at } }: { said: HealthSaid }) {
  const day = useClock((now) => {
    const words = when(at, now, 'on')
    return words === 'today' || words === 'yesterday' ? words : `on ${words}`
  })
  return <span className="plan-quiet"><Words>{`${whoName(by)}, ${day}`}</Words></span>
}

/** How much is done, as a thin bar. The numbers always stand beside it. */
export function Progress({ done, all }: { done: number; all: number }) {
  const width = `${String(all > 0 ? Math.min(100, (done / all) * 100) : 0)}%`
  return (
    <svg className="plan-bar" aria-hidden="true">
      {done > 0 && <rect width={width} height="6" rx="3" />}
    </svg>
  )
}

export interface Way<K extends string> {
  id: K
  name: string
  icon: IconName
}

interface WaysProps<K extends string> {
  /** What they are ways to look at, for VoiceOver. */
  label: string
  /** Those that are there. With one alone there is nothing to choose, and nothing shows. */
  ways: readonly Way<K>[]
  way: K
  onWay: (way: K) => void
}

/** A few ways to look at the same thing, below the head of a page. */
export function Ways<K extends string>({ label, ways, way, onWay }: WaysProps<K>) {
  if (ways.length < 2) return null
  return (
    <WhileHere className="plan-ways">
      <Segments label={label} size="medium" choices={ways} value={way} onChange={onWay} />
    </WhileHere>
  )
}

export function AboutCycles() {
  return (
    <About what="About cycles">
      A cycle has a start and end date. Choose what to finish in that time. In team settings, you can carry unfinished issues over automatically. Issues in Backlog or Triage stay put. Agents see urgent issues first. Within each urgency group, projects waiting on others come last. Otherwise, issues in the current cycle come first.
    </About>
  )
}

/** Instead of numbers that aren't here: they come, or why they can't. */
export function Counting({ off }: { off: string | undefined }) {
  return <p className="plan-quiet">{off === undefined ? 'Counting…' : 'Nonlinear isn’t responding. The numbers will appear when it reconnects.'}</p>
}

/** The drafts of something, with a way to say what stood there: `writeOver(name, text, shown)`, as
    the store's `write(about, name, text, from)`. Then it can be told if somebody else changed it. */
export interface DraftsOver extends Drafting {
  writeOver: (name: string, text: string, shown: string) => void
}

/** Looks like `MoreOptions` while it is folded. What it leads to is set in a place of its own. */
export function MoreLine({ count, about, onPress, off }: { count: number; about: string; onPress: () => void; off?: string | undefined }) {
  return (
    <div className="more-options plan-more">
      <MayBeOff className="more-options-button" aria-haspopup="dialog" off={off} onPress={onPress}>
        <span className="more-options-caret"><Icon name="chevron" size={14} color="mut" /></span>
        <strong>More options</strong>
        <span>{count}</span>
        <span>{about}</span>
      </MayBeOff>
    </div>
  )
}
