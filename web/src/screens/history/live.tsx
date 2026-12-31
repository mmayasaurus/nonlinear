import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { useBasics, useIssue, useNotNow, usePref, useRow, useStore, useUnsaved, useWhichData } from '../../store/hooks.tsx'
import type { HistoryBy } from '../../wire/HistoryBy.ts'
import { useIsBuilt, useKept } from '../shell/around.ts'
import { useChoice } from '../shell/router.tsx'
import { addressOf, type ScreenProps } from '../shell/screen.ts'
import { undoneBy } from '../shell/undone-by.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { useUntilShown } from '../shell/until-shown.ts'
import { anything } from './anything.ts'
import { History, type Above } from './history.tsx'
import { goesWithOthers, goingBack, type PastLine, type Whose } from './past.ts'
import { reader, STEP, type Part, type Read } from './reader.ts'
import { useHistoryTexts } from './texts.tsx'
import { useOlderRows } from './titles.ts'

// The history of everything, and of one issue, with what the store has.

export function AllHistory() {
  const isBuilt = useIsBuilt()
  const { teams } = useBasics()
  // The team that the window shows, as the sidebar keeps it.
  const [chosen] = usePref<string>('shell.team', '')
  const team = (teams.find(({ prefix }) => prefix === chosen) ?? teams[0])?.prefix
  const all = '/team/:team/issues'
  return <Live issue={null} above={team !== undefined && isBuilt(all) ? [{ name: 'All issues', href: addressOf(all, { team }) }] : []} />
}

export function IssueHistory({ issue: id = '' }: ScreenProps) {
  const isBuilt = useIsBuilt()
  const { projects } = useBasics()
  const row = useRow(id)
  const { issue } = useIssue(id)
  const number = row?.project ?? issue?.project
  const project = projects.find((one) => one.id === number)
  const [ofProject, ofIssue] = ['/project/:project/:page?', '/issue/:issue']
  const above: Above[] = [
    ...(project && isBuilt(ofProject) ? [{ name: project.name, href: addressOf(ofProject, { project: project.id }) }] : []),
    ...(isBuilt(ofIssue) ? [{ name: id, href: addressOf(ofIssue, { issue: id }) }] : []),
  ]
  return <Live key={id} issue={id} above={above} />
}

const kinds: readonly Whose[] = ['everyone', 'agents', 'you']
const byOf: Record<Whose, HistoryBy> = { everyone: 'everyone', agents: 'agents', you: 'owner' }

export function useLines(issue: string | null, by: HistoryBy, count: number, data: number): Read {
  const store = useStore()
  const read = useMemo(() => reader((part) => store.answered(part) as ReturnType<Parameters<typeof reader>[0]>), [store])
  const now = useSyncExternalStore(store.subscribe, () => read(issue, by, count, data))
  const asked = JSON.stringify(now.parts)
  useEffect(() => {
    const ends = (JSON.parse(asked) as Part[]).map((part) => store.watch(part, { anyIssue: true, parts: anything }))
    return () => {
      for (const end of ends) end()
    }
  }, [store, asked])
  return now
}

/** Keep Undo pending through both the request and the reload that shows what it did. */
export function useTakingBack(lines: readonly PastLine[], at: number | undefined, data: number, isEverything: boolean) {
  const store = useStore()
  const undoing = useUndoing()
  const unsaved = useUnsaved()
  const takenBack = useUntilShown<number>(at, data)
  const onUndo = (line: PastLine) => {
    if (store.unsaved().some((one) => undoneBy(one) === line.event) || takenBack.has((event) => event === line.event)) return
    // The page has asked already if it knows that others go along. The window asks else.
    const goes = goingBack(lines, isEverything)(line)
    undoing.undo(line.event, goesWithOthers(goes) ? 0 : line.together, (by) => {
      takenBack.note(line.event, by)
    }, data)
  }
  return { onUndo, undoing: [...unsaved.flatMap((one) => undoneBy(one) ?? []), ...takenBack.done] }
}

function Live({ issue, above }: { issue: string | null; above: readonly Above[] }) {
  const store = useStore()
  const { crew, retired, teams, owner_name: owner } = useBasics()
  const off = useNotNow()
  const data = useWhichData()
  const isBuilt = useIsBuilt()
  const [whose, setWhose] = useChoice<Whose>('by', 'everyone', kinds)
  // Whoever comes back finds as many as there were, and so the same line.
  const [count, setCount] = useKept('lines', STEP)
  const { parts, lines, hasMore, isLoading, at, problem } = useLines(issue, byOf[whose], count, data)
  const texts = useHistoryTexts(lines, data)
  const [isMore, setIsMore] = useState(false)
  if (isMore && !isLoading) setIsMore(false)
  const isEverything = issue === null
  const issueOf = useTitles(isEverything ? lines : [], isBuilt('/issue/:issue'))
  const takingBack = useTakingBack(lines, at, data, isEverything)
  // One of each for all lines: there can be thousands of them.
  const faces = useMemo(() => new Map([...retired, ...crew].map(({ name, portrait }) => [name, portrait])), [crew, retired])
  const kindOf = useMemo(() => {
    const its = issue === null ? teams : teams.filter(({ prefix }) => issue.startsWith(`${prefix}-`))
    const found = new Map<string, string>()
    // Two teams can have a status of the same name. The first one counts.
    for (const { name, kind } of its.flatMap(({ statuses }) => statuses)) if (!found.has(name)) found.set(name, kind)
    return found
  }, [teams, issue])
  return (
    <History
      above={above}
      lines={lines}
      texts={texts}
      data={data}
      {...(isEverything && { issueOf })}
      ownerName={owner ?? 'You'}
      faceOf={(name) => faces.get(name) ?? null}
      statusKind={(name) => kindOf.get(name)}
      {...takingBack}
      whose={whose}
      onWhose={(to) => {
        setWhose(to)
        setCount(STEP)
      }}
      hasMore={hasMore}
      onMore={() => {
        setIsMore(true)
        // What couldn't be read is asked for once more. More of it could ask for the very same part
        // first, and the store asks for that only when something has happened.
        const failed = parts.filter((part) => store.answered(part).problem !== undefined)
        for (const part of failed) store.askAgain(part).catch(() => {
          // The part says itself what went wrong.
        })
        if (failed.length === 0) setCount(count + STEP)
      }}
      // What comes anew by itself is no loading: the button would wait each time an agent works.
      isLoading={isLoading && (isMore || lines.length === 0)}
      problem={problem}
      off={off}
    />
  )
}

/** The titles of the issues in these lines. One in the trash has none. Without a page for an issue
    nothing leads there, and nothing is asked. */
function useTitles(lines: readonly PastLine[], canOpen: boolean) {
  const store = useStore()
  const older = useOlderRows(canOpen ? lines.flatMap(({ issue }) => issue ?? []) : [])
  return (id: string) => {
    const title = (store.row(id) ?? older.get(id))?.title
    return title !== undefined && canOpen ? { title, href: addressOf('/issue/:issue', { issue: id }) } : undefined
  }
}
