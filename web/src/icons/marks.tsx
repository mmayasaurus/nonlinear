import type { ReactNode } from 'react'
import { AnyWords } from '../parts/any-words.tsx'
import type { Color } from '../theme/palettes.ts'
import type { Flag as FlagOfRow } from '../wire/Flag.ts'
import type { LabelView } from '../wire/LabelView.ts'
import { Icon, said } from './icon.tsx'
import type { IconName } from './icons.ts'
import { IconsProvider } from './ink.tsx'
import './icons.css'

interface MarkProps {
  /** In pixels, both ways. */
  size?: number
  /** The same words stand beside it, so VoiceOver needn't say them twice. */
  silent?: boolean
}

function Mark({
  size,
  color,
  label,
  children,
}: {
  size: number
  color: Color
  label: string | undefined
  children: ReactNode
}) {
  return (
    <svg
      className="mark"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ color: `var(--${color})` }}
      {...said(label)}
    >
      {children}
    </svg>
  )
}

// ---------- Status: a ring that fills up as the work moves along ----------

const ring =
  'M12.2 4.3c4.4-.1 7.6 3.3 7.5 7.6-.1 4.4-3.4 7.7-7.7 7.6-4.3-.1-7.6-3.3-7.5-7.7.1-4.3 3.3-7.4 7.7-7.5z'

function Ring({ full = false, dashed = false, sign }: { full?: boolean; dashed?: boolean; sign?: string }) {
  return (
    <>
      <path
        d={ring}
        fill={full ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="butt"
        strokeLinejoin="miter"
        strokeDasharray={dashed ? '2.6 3' : undefined}
      />
      {sign && <path d={sign} stroke="var(--ko)" strokeWidth="2.3" />}
    </>
  )
}

const filled = (d: string) => (
  <>
    <Ring />
    <path d={d} fill="currentColor" />
  </>
)

interface StatusLook {
  name: string
  color: Color
  draw?: ReactNode
  icon?: IconName
}

/** By the kind of a status, as the server names it, and `stuck`, which is a flag. */
const statuses = {
  triage: { name: 'Triage', color: 'mut', icon: 'away' },
  backlog: { name: 'Backlog', color: 'mut', draw: <Ring dashed /> },
  todo: { name: 'To do', color: 'mut', draw: <Ring /> },
  progress: {
    name: 'In progress',
    color: 'prog',
    draw: filled(
      'M12.1 7.6c-2.4 0-4.3 1.9-4.3 4.3s1.9 4.3 4.3 4.3c-.2-2.9-.2-5.7 0-8.6z',
    ),
  },
  review: {
    name: 'In review',
    color: 'rev',
    draw: filled(
      'M12.1 7.6c-2.4 0-4.3 1.9-4.3 4.3s1.9 4.3 4.3 4.3 4.3-1.9 4.3-4.3c-1.4.1-2.9.1-4.3 0 .1-1.4.1-2.9 0-4.3z',
    ),
  },
  needs_check: {
    name: 'Needs a check',
    color: 'check',
    draw: (
      <>
        <Ring />
        <circle cx="12.1" cy="11.9" r="4.5" fill="currentColor" />
      </>
    ),
  },
  done: {
    name: 'Done',
    color: 'done',
    draw: <Ring full sign="M8.5 12.2c1.1.9 2 1.8 2.8 2.9 1.4-2.3 2.9-4.2 4.6-5.9" />,
  },
  canceled: { name: 'Canceled', color: 'mut', icon: 'blocked' },
  duplicate: { name: 'Duplicate', color: 'mut', icon: 'same' },
  stuck: {
    name: 'Stuck',
    color: 'stuck',
    draw: <Ring full sign="M12.1 8.2l-.1 4.3M12 15.6v.1" />,
  },
} satisfies Record<string, StatusLook>

export type StatusKind = keyof typeof statuses
export const statusKinds = Object.keys(statuses) as StatusKind[]

/** What a kind looks like. One that isn't known here is a plain ring. */
function statusLook(kind: string): StatusLook {
  return Object.hasOwn(statuses, kind) ? statuses[kind as StatusKind] : { ...statuses.todo, name: kind }
}

interface StatusMarkProps extends MarkProps {
  /** One of `statusKinds`, as `status_kind` of a row says it. */
  kind: string
  /** What the team calls this status, if that is something else. */
  name?: string
}

export function StatusMark({ kind, name, size = 18, silent = false }: StatusMarkProps) {
  const look = statusLook(kind)
  const label = silent ? undefined : (name ?? look.name)
  if (look.icon) {
    // As every status, it looks the same whatever set of icons is on.
    return (
      <IconsProvider set="pencil">
        <Icon name={look.icon} size={size} color={look.color} label={label} />
      </IconsProvider>
    )
  }
  return (
    <Mark size={size} color={look.color} label={label}>
      {look.draw}
    </Mark>
  )
}

/** What a status is called as long as the team hasn't given it another name. */
export function statusName(kind: string): string {
  return statusLook(kind).name
}

// ---------- Priority ----------

/** 1 is urgent, then 2, 3 and 4. 0 is none. As the server counts. */
export type Priority = 0 | 1 | 2 | 3 | 4
export const priorities: readonly Priority[] = [1, 2, 3, 4, 0]
const priorityNames = ['No priority', 'Urgent', 'High', 'Medium', 'Low'] as const

export function priorityName(level: number): string {
  return priorityNames[level] ?? priorityNames[0]
}

const bars = ['M5.5 15.5l.1 3.3', 'M12 10.8l-.1 8', 'M18.4 5.6l.1 13.2'] as const
/** Nothing chosen: only where the bars would stand. */
const feet = 'M5.6 18.7v.1M11.9 18.7v.1M18.5 18.7v.1'

interface PriorityMarkProps extends MarkProps {
  /** As `priority` of a row says it. Anything else than 1 to 4 is none. */
  level: number
}

export function PriorityMark({ level, size = 16, silent = false }: PriorityMarkProps) {
  const none = level === 0 || !(level in priorityNames)
  const name = priorityName(level)
  const label = silent ? undefined : none ? name : `${name} priority`
  if (level === 1) {
    return (
      <Mark size={size} color="stuck" label={label}>
        <path
          d="M5 4.8c4.7-.3 9.4-.3 14.1 0 .3 4.8.3 9.6 0 14.4-4.7.3-9.4.3-14.1 0-.3-4.8-.3-9.6 0-14.4z"
          fill="currentColor"
        />
        <path d="M12.1 8l-.1 5M12 16.3v.1" stroke="var(--ko)" strokeWidth="2.4" />
      </Mark>
    )
  }
  return (
    <Mark size={size} color="mut" label={label}>
      <g stroke="currentColor" strokeWidth="3.2">
        {none ? (
          <path d={feet} />
        ) : (
          bars.map((d, i) => <path key={d} d={d} opacity={i < 5 - level ? undefined : 0.28} />)
        )}
      </g>
    </Mark>
  )
}

// ---------- Flags: why an issue needs a look ----------

interface FlagLook {
  name: string
  color: Color
  /** Without one it is the mark of the status `stuck`. */
  icon?: IconName
}

/** In this order on a card, in a row, in the filter and in the command menu. The names
    are the server's, and `overdue`, which the window works out by itself. */
const flags = {
  stuck: { name: 'Stuck', color: 'stuck' },
  waiting_on_you: { name: 'Waiting on you', color: 'ask', icon: 'waiting' },
  needs_your_check: { name: 'Needs your review', color: 'check', icon: 'seal' },
  needs_owner: { name: 'Unclaimed in review', color: 'prog', icon: 'nobody' },
  running_quiet: { name: 'Quiet', color: 'prog', icon: 'quiet' },
  blocked: { name: 'Blocked', color: 'mut', icon: 'blocked' },
  same_files: { name: 'Same files', color: 'mut', icon: 'same' },
  overdue: { name: 'Overdue', color: 'prog', icon: 'calendar' },
  flagged: { name: 'Flagged by you', color: 'ink', icon: 'flag' },
} satisfies Record<KindOf<FlagOfRow> | 'overdue', FlagLook>

/** A flag of a row is a word, or a word with what belongs to it. */
type KindOf<F> = F extends string ? F : keyof F

/** Which one a flag of a row is. */
export function flagKind(flag: FlagOfRow): FlagKind {
  return typeof flag === 'string' ? flag : (Object.keys(flag)[0] as KindOf<typeof flag>)
}

export type FlagKind = keyof typeof flags
export const flagKinds = Object.keys(flags) as FlagKind[]

export function flagName(kind: FlagKind): string {
  return flags[kind].name
}

interface FlagMarkProps extends MarkProps {
  kind: FlagKind
}

export function FlagMark({ kind, size = 15, silent = false }: FlagMarkProps) {
  const { name, color, icon }: FlagLook = flags[kind]
  if (!icon) return <StatusMark kind="stuck" size={size} silent={silent} />
  return <Icon name={icon} size={size} color={color} label={silent ? undefined : name} />
}

interface FlagProps {
  kind: FlagKind
  /** More than its name, such as "Overdue by 2 days". */
  children?: ReactNode
  /** On a chosen row or line. There only the mark keeps its color, so that the words can
      be read. */
  tinted?: boolean
}

/** A flag's mark with its words. */
export function Flag({ kind, children, tinted = false }: FlagProps) {
  const { name, color }: FlagLook = flags[kind]
  const quiet = color === 'mut'
  return (
    <span
      className={quiet ? 'flag flag-quiet' : 'flag'}
      style={{ color: `var(--${tinted && !quiet ? 'ink' : color})` }}
    >
      <FlagMark kind={kind} silent />
      <AnyWords inRow>{children ?? name}</AnyWords>
    </span>
  )
}

// ---------- Projects and labels ----------

/** The colors that a project or a label can have. They are kept by these names, so they
    fit every theme. */
export const pickedColors = ['prog', 'rev', 'check', 'done', 'stuck', 'acc', 'mut'] as const
export type PickedColor = (typeof pickedColors)[number]

const colorNames: Record<PickedColor, string> = {
  prog: 'Ochre',
  rev: 'Sky',
  check: 'Plum',
  done: 'Moss',
  stuck: 'Rust',
  acc: 'Indigo',
  mut: 'Stone',
}

/** What a person reads where they pick one. */
export function colorName(color: PickedColor): string {
  return colorNames[color]
}

function picked(color: string | null | undefined): PickedColor {
  return pickedColors.find((one) => one === color) ?? 'mut'
}

interface PickedProps {
  /** One of `pickedColors`. Anything else is gray. */
  color: string | null | undefined
}

/** A project's mark. Its name always stands beside it. */
export function ProjectMark({ color, size = 16 }: PickedProps & { size?: number }) {
  return (
    <Mark size={size} color={picked(color)} label={undefined}>
      <path
        d="M4.2 14.5c2.3-7.3 5-8 6.7-3.6 1.7 4.4 4.2 5.5 6.2.9.6-1.5 1.6-2.8 3.1-3.6"
        stroke="currentColor"
        strokeWidth="3.6"
      />
    </Mark>
  )
}

/** A label's dot. Its name always stands beside it. */
export function LabelDot({ color }: PickedProps) {
  return (
    <span
      className="label-dot"
      aria-hidden="true"
      style={{ background: `var(--${picked(color)})` }}
    />
  )
}

/** A label as it is named outside its group: with its group, if it is in one. Two groups can have
    a label of the same name. */
export function labelName({ group, name }: Pick<LabelView, 'group' | 'name'>): string {
  return group === null ? name : `${group} › ${name}`
}

const dots = [3, 8, 13].flatMap((y) => [2, 8].map((x) => [x, y] as const))

/** Behind what came from another place, such as GitHub: nobody of the crew wrote it. */
export function FromOutside() {
  return (
    <span className="outside-mark">
      <Icon name="cloud" size={15} />
      From outside
    </span>
  )
}

/** Where a line of a list is held to move it. What it stands in says so in words. */
export function Grip() {
  return (
    <svg className="mark grip" width="10" height="16" viewBox="0 0 10 16" fill="currentColor" aria-hidden="true">
      {dots.map(([x, y]) => (
        <circle key={`${String(x)} ${String(y)}`} cx={x} cy={y} r="1.3" />
      ))}
    </svg>
  )
}

/** Nonlinear's own mark. */
export function Logo({ size = 24 }: { size?: number }) {
  return (
    <Mark size={size} color="acc" label={undefined}>
      <path
        d="M2.5 15.5c2.7-9.3 5.9-10.3 7.9-4.6 1.9 5.7 4.9 7.3 7.2 1.3.7-1.9 1.9-3.6 3.9-4.7"
        stroke="currentColor"
        strokeWidth="3"
      />
    </Mark>
  )
}
