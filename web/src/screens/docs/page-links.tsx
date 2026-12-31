import { use, useMemo, type ReactNode } from 'react'
import { PagesAround, type PageHref } from '../../parts/markdown.tsx'
import { useAnswer } from '../../store/hooks.tsx'
import type { PageLine } from '../../wire/PageLine.ts'
import type { PageSource } from '../../wire/PageSource.ts'
import { pageHref } from '../find/leads.ts'
import { Around } from '../shell/around.ts'

/** Pages by their names. A name that several have leads to none of them, so no link is offered for it. */
function byName(all: readonly PageLine[]) {
  const alone = new Map<string, PageLine | undefined>()
  for (const line of all) alone.set(line.name, alone.has(line.name) ? undefined : line)
  return { alone, byId: new Map(all.map((line) => [line.id, line])), names: [...alone].flatMap(([name, line]) => (line ? [name] : [])) }
}

export function usePageNames() {
  const { answer: all } = useAnswer({ pages: { project: null, words: '' } }, { parts: ['pages'] })
  const known = useMemo(() => byName(all ?? []), [all])
  function href(name: string, target?: number) {
    if (!all) return undefined
    const page = target === undefined ? known.alone.get(name) : known.byId.get(target)
    // Empty Trash clears the saved number. Until then a reused title must never take its place.
    if (page) return pageHref(page)
    return target === undefined ? undefined : '/trash'
  }
  return { all, names: known.names, href }
}

export function useIssuePages(id: string): PageHref {
  const { href } = usePageNames()
  const { answer } = useAnswer({ window: { issue_page_links: { id } } }, { issues: [id], parts: ['pages'] })
  return (name, comment) => answer && href(name, answer.find(([source, title]) => source === (comment ?? null) && title === name)?.[2])
}

/** Only texts that name a page need to ask for saved targets. */
export function PageLinks({ source, children, text }: { source: PageSource | { issue: string }; children: ReactNode; text: string }) {
  const around = use(Around)
  if (!text.includes('[[') || !around?.isBuilt('/docs')) return children
  return 'issue' in source
    ? <IssueLinks id={source.issue}>{children}</IssueLinks>
    : <TextLinks source={source}>{children}</TextLinks>
}

function IssueLinks({ id, children }: { id: string; children: ReactNode }) {
  return <PagesAround value={useIssuePages(id)}>{children}</PagesAround>
}

function TextLinks({ source, children }: { source: PageSource; children: ReactNode }) {
  const { href } = usePageNames()
  const { answer } = useAnswer({ window: { text_page_links: { source } } }, { parts: ['pages'], anyIssue: 'comment' in source })
  return <PagesAround value={(name) => answer && href(name, answer.find(([title]) => name === title)?.[1])}>{children}</PagesAround>
}
