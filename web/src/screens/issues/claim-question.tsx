import { createContext, use, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Ago, Lasting } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { restKeys, type ReturnTo } from '../../parts/hanging.ts'
import { few, listed } from '../../parts/listed.ts'
import { Ask } from '../../parts/popup.tsx'
import { toast } from '../../parts/toast.tsx'
import type { Edit } from '../../wire/Edit.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { confirmed, endings, type Ending } from './ends.ts'
import { finishes } from './flags.ts'
import type { Known } from './view.ts'
import { Face, statusOf, whoName } from './words.tsx'

export { few }

/** Changes issues, and asks before that ends somebody's claim. The question hangs on `on`.
    `send`: what is done with them after the yes, if that isn't an edit, such as a card that was
    dragged. It gets them with whom the question named. `then` comes once the question is over,
    whatever the answer was: the table keeps the row in place until then. */
export type ChangeAsked = (edits: Edit[], on: RefObject<Element | null>, also?: { returnTo?: ReturnTo; send?: (edits: Edit[]) => void; then?: () => void }) => void

const Asked = createContext<ChangeAsked | null>(null)

/** For whatever changes a status, such as a menu or the bar for several. It only works
    inside of a `ClaimQuestion`, so that nobody can forget to ask. */
export function useAsked(): ChangeAsked {
  const change = use(Asked)
  if (!change) throw new Error('This changes issues, so it has to stand in a <ClaimQuestion>.')
  return change
}

interface QuestionProps {
  /** All issues of the place, as they are now. */
  rows: readonly IssueRow[]
  /** Those of them that can be seen. Nothing changes an issue that is folded or filtered away,
      also if it was asked about while it still showed. */
  shown: readonly IssueRow[]
  known: Known
  /** They are changed, all in one step. It was asked already if that was needed. */
  onEdit: (edits: Edit[]) => void
  /** Where the focus goes after the question if what had it is gone. */
  returnTo: ReturnTo
  off?: string | undefined
}

/** Goes around everything that changes issues. Before a change ends the claim of an agent it
    asks, once for all of them. Agents go on working meanwhile: if somebody else has one of
    them by now, or one of them can't be seen any more, it asks anew about what is left. If
    nobody has any of those, it goes and says so. */
export function ClaimQuestion({ rows, shown, known, onEdit, returnTo, off, children }: QuestionProps & { children: ReactNode }) {
  const [asked, setAsked] = useState<{ edits: Edit[]; on: RefObject<Element | null>; returnTo: ReturnTo | undefined; send: ((edits: Edit[]) => void) | undefined; who: string; then: (() => void) | undefined } | null>(null)
  const seen = useMemo(() => new Set(shown.map(({ id }) => id)), [shown])
  const edits = asked ? asked.edits.filter(({ what }) => !('issue' in what) || seen.has(what.issue)) : []
  const ends = asked ? endings(rows, edits, known) : []
  const who = whoHas(ends, edits)
  /** What to say after it went by itself, or nothing if it is asked anew. */
  const [news, setNews] = useState<{ says: string | null } | null>(null)
  if (asked && who !== asked.who) {
    setAsked(ends.length > 0 ? { ...asked, edits, who } : null)
    setNews({ says: ends.length > 0 ? null : goneSaid(asked.edits, rows) })
  }
  useLayoutEffect(() => {
    if (!news) return
    // Somebody may be pressing a key for what was asked before.
    restKeys()
    if (news.says !== null) toast({ text: news.says })
  }, [news])

  const latest = useRef(asked)
  useLayoutEffect(() => {
    latest.current = asked
  }, [asked])
  const then = asked?.then
  useEffect(() => then, [then])

  const change: ChangeAsked = (edits, on, { send, then, returnTo: back } = {}) => {
    const now = endings(rows, edits, known)
    if (now.length > 0) setAsked({ edits, on, send, returnTo: back, who: whoHas(now, edits), then })
    else if (edits.length > 0) (send ?? onEdit)(edits)
  }
  return (
    <Asked value={change}>
      {children}
      {asked && ends.length > 0 && (
        <Question
          key={asked.who}
          {...{ ends, known, off }}
          returnTo={asked.returnTo ?? returnTo}
          count={asked.edits.length}
          on={asked.on}
          onAnswer={(isYes) => {
            // An old popup can close after its row went and the question was asked anew. Its answer
            // is about nothing any more.
            if (latest.current !== asked) return
            setAsked(null)
            if (isYes) (asked.send ?? onEdit)(confirmed(edits, ends))
          }}
        />
      )}
    </Asked>
  )
}

/** What the question is about, for telling whether it still is: who has which of them, and how
    many would change. */
function whoHas(ends: readonly Ending[], edits: readonly Edit[]): string {
  return `${ends.map(({ row, crew }) => `${row.id} ${crew} ${String(row.claim?.since)}`).join(', ')} of ${String(edits.length)}`
}

function goneSaid(edits: readonly Edit[], rows: readonly IssueRow[]): string {
  const ids = edits.flatMap(({ what }) => ('issue' in what ? [what.issue] : []))
  if (rows.some(({ id, claim }) => claim && ids.includes(id))) return 'Something changed meanwhile, so nothing was changed here.'
  return `Nobody has ${ids.length === 1 ? (ids[0] ?? '') : 'these'} any more, so nothing was changed.`
}

function Question({ ends, count, known, on, off, returnTo, onAnswer }: Pick<QuestionProps, 'known' | 'off' | 'returnTo'> & {
  ends: readonly Ending[]
  /** So many issues change, also those that nobody has. */
  count: number
  on: RefObject<Element | null>
  onAnswer: (isYes: boolean) => void
}) {
  const [first] = ends
  if (!first) return null
  const { row, crew } = first
  const names = [...new Set(ends.map((one) => whoName(one.crew)))]
  const isAlone = count === 1
  const claims = names.length > 3 ? `the claims of ${String(names.length)} agents end` : `the ${ends.length === 1 ? 'claim' : 'claims'} of ${listed(names)} ${ends.length === 1 ? 'ends' : 'end'}`
  const them = isAlone ? 'it' : `all ${String(count)}`
  return (
    <Ask
      title={isAlone ? `${whoName(crew)} has this` : `${names.length > 2 ? `${String(names.length)} agents have` : `${listed(names)} ${names.length === 1 ? 'has' : 'have'}`} ${someOf(ends.length, count)}`}
      about={ends.length === 1 ? `${row.id}, ${row.title}` : few(ends.map((one) => one.row.id))}
      note={isAlone && row.claim ? <>For <Lasting since={row.claim.since} />, heard from <Ago at={row.claim.last_heard} short /></> : undefined}
      lead={names.length === 1 ? <Face name={crew} known={known} size={32} /> : undefined}
      anchor={on}
      isOpen
      side={isAlone ? 'bottom start' : 'top'}
      returnTo={returnTo}
      onClose={() => {
        onAnswer(false)
      }}
      answers={
        <>
          <Button
            look="primary"
            off={off}
            onPress={() => {
              onAnswer(true)
            }}
          >
            Move {them}, end the {ends.length === 1 ? 'claim' : 'claims'}
          </Button>
          <Button
            onPress={() => {
              onAnswer(false)
            }}
          >
            Leave {them}
          </Button>
        </>
      }
    >
      {whyEnds(first, known, ends.length === 1 ? 'it' : 'them')}, so {claims}. What {names.length === 1 ? names[0] : 'they'} found out stays with the {ends.length === 1 ? 'issue' : 'issues'}.
    </Ask>
  )
}

/** "one of these 3", "2 of these 5", "all 3 of these" */
function someOf(some: number, all: number): string {
  if (some === all) return all === 2 ? 'both of these' : `all ${String(all)} of these`
  return `${some === 1 ? 'one' : String(some)} of these ${String(all)}`
}

/** Why it ends, as `endsClaim` has it. */
function whyEnds({ row, to }: Ending, known: Known, them: string): string {
  // A status can be called "In progress", and "In In progress" would be odd.
  const there = /^in /i.test(to.name) ? to.name : `In ${to.name}`
  if (finishes(to.kind)) return `${there} the work on ${them} is over`
  if (to.kind === 'needs_check') return `${there} somebody else has to look at ${them}`
  if (['triage', 'backlog', 'todo'].includes(to.kind)) return `${there} nobody works on ${them}`
  return `Out of ${statusOf(row, known)} nobody checks ${them} any more`
}
