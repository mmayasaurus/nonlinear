import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { useAllDrafts, useBasics, useDrafts, useNotNow, useSend, useStore, useUnsaved } from '../../store/hooks.tsx'
import type { Store } from '../../store/store.ts'
import type { BrainPage } from '../../wire/BrainPage.ts'
import type { FactView } from '../../wire/FactView.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import { useMarkResult } from '../find/passage.ts'
import { Problem } from '../panes/sending.tsx'
import { useSaidHere } from '../panes/said-here.ts'
import { useIsBuilt } from '../shell/around.ts'
import { useNotedEdit, useNotedField } from '../shell/noted.ts'
import { rulesPageOf } from '../house-rules/live.tsx'
import { useWords } from '../shell/router.tsx'
import { addressOf } from '../shell/screen.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { Brain, factOf } from './brain.tsx'
import { lineOf } from './line.ts'
import { useToday } from './today.ts'

/** The server gives so many at once, and fewer if they are long. */
const PAGE = 1_000
const asks = (project: number | null, before: number | null) => ({ window: { brain: { project, before, limit: PAGE } } }) as const

interface Pages {
  /** Where each page begins. */
  begins: readonly (number | null)[]
  /** All of them, as soon as the last one is there. */
  lines: readonly FactView[] | undefined
  problem: string | undefined
}

/** The pages as far as they are here. Where the next one begins is always asked of the one before
    it: a new line at the top pushes the others down. */
function pagesOf(store: Store, project: number | null): { begins: (number | null)[]; pages: BrainPage[]; problem: string | undefined; isWhole: boolean } {
  const begins: (number | null)[] = []
  const pages: BrainPage[] = []
  let before: number | null = null
  for (;;) {
    begins.push(before)
    const { answer, problem } = store.answered(asks(project, before))
    if (answer === undefined) return { begins, pages, problem, isWhole: false }
    const page = answer as unknown as BrainPage
    pages.push(page)
    const last = page.lines.at(-1)
    if (!page.more || !last) return { begins, pages, problem, isWhole: true }
    before = last.id
  }
}

const NONE: Pages = { begins: [], lines: undefined, problem: undefined }

/** Every line of the shared brain that counts in this project. `null`: those of all projects.
    Without any, nothing is asked. */
function useFacts(project: number | null | undefined): Pages {
  const store = useStore()
  const last = useRef<Pages & { pages: readonly BrainPage[] }>({ begins: [], pages: [], lines: undefined, problem: undefined })
  const seen = useSyncExternalStore(
    store.subscribe,
    useCallback(() => {
      if (project === undefined) return NONE
      const now = pagesOf(store, project)
      const was = last.current
      const isSame = <T,>(some: readonly T[], others: readonly T[]) => some.length === others.length && some.every((one, i) => one === others[i])
      if (isSame(now.begins, was.begins) && isSame(now.pages, was.pages) && now.problem === was.problem) return was
      // Until the rest is here again, what was there before stays.
      const lines = now.isWhole ? now.pages.flatMap((page) => page.lines) : was.lines
      last.current = { ...now, lines }
      return last.current
    }, [store, project]),
  )
  const begins = JSON.stringify(seen.begins)
  useEffect(() => {
    if (project === undefined) return
    // The names of the crew and of issues are in it too.
    const ends = (JSON.parse(begins) as (number | null)[]).map((before) => store.watch(asks(project, before), { parts: ['brain', 'asks', 'crew'] }))
    return () => {
      // Watch the next pages first, or the store can forget pages we still need.
      queueMicrotask(() => {
        for (const end of ends) end()
      })
    }
  }, [store, project, begins])
  return seen
}

const anIssue = /^[A-Za-z][A-Za-z0-9]{0,6}-[1-9]\d{0,15}$/

/** The shared brain of a project, with what the store has. */
export function ProjectBrain({ project }: { project: ProjectView }) {
  // Another project begins anew: not one line of this one shows there.
  return <Inside key={project.id} project={project} />
}

function Inside({ project }: { project: ProjectView }) {
  const store = useStore()
  const { crew } = useBasics()
  const off = useNotNow()
  const today = useToday()
  const undoing = useUndoing()
  const edit = useNotedEdit()
  const send = useSaidHere()
  const hasPage = useIsBuilt()('/issue/:issue')
  const { lines, problem } = useFacts(project.id)
  // Whoever wrote a line says in their own words where it is from.
  const hrefOf = useCallback(
    (issue: string) => (hasPage && anIssue.test(issue) ? addressOf('/issue/:issue', { issue }) : undefined),
    [hasPage],
  )
  const shown = useMemo(() => lines?.flatMap((fact) => lineOf(fact, hrefOf) ?? []), [lines, hrefOf])
  // Whoever wrote new words for a line that isn't here may have done that for another project.
  const drafts = useAllDrafts()
  const isMissing = lines !== undefined && drafts.some(({ about, name }) => {
    const id = name === 'text' ? factOf(about) : undefined
    return id !== undefined && !lines.some((line) => line.id === id)
  })
  const { lines: all } = useFacts(isMissing ? null : undefined)
  const everywhere = useMemo(() => all && new Set(all.map(({ id }) => id)), [all])
  const [fact] = useWords('fact')
  useMarkResult(shown && /^\d+$/.test(fact) ? `.brain li[data-key="${fact}"]` : undefined)
  if (!shown) return <Problem>{problem}</Problem>
  return (
    <Brain
      {...{ project, crew, hrefOf, today, off, edit, useSend, useUnsaved, useDrafts, useAllDrafts }}
      useField={useNotedField}
      rulesHref={rulesPageOf('for', `project-${String(project.id)}`)}
      lines={shown}
      everywhere={everywhere}
      write={store.write}
      onTrash={async (id) => {
        const answer = send({ owner: { trash: [{ kind: 'fact', id: String(id) }] } }, (events) => {
          undoing.changed('Moved a shared brain entry to Trash.', events ?? [], [])
        })
        undoing.sent(answer)
        await answer
      }}
    />
  )
}
