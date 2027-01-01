import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { LinksProvider } from '../../parts/link.tsx'
import { ALL_DOCS } from './docs-table.tsx'
import { Docs } from './home.tsx'
import type { PageLine } from './made-of.ts'

const page = (id: number, name: string, more: Partial<PageLine> = {}): PageLine => ({
  id, name, parent: null, project: 1, owner: 'owner', checked: 'no', writer: 'owner', at: 0, private: false, only_owner_writes: false, ...more,
})

test('a project card shows its first pages in list order, including nested ones and projects with no top-level page', () => {
  const pages: PageLine[] = [
    page(1, 'Top one', { project: 1 }),
    page(2, 'Inside one', { project: 1, parent: 1 }),
    page(3, 'Second top', { project: 1 }),
    page(4, 'Only nested', { project: 2, parent: 1 }),
    page(5, 'Top three', { project: 3 }),
    page(6, 'Inside three', { project: 3, parent: 5 }),
  ]
  const projects = [
    { id: 1, name: 'First', goal: '', color: 'prog' },
    { id: 2, name: 'Second', goal: '', color: 'rev' },
    { id: 3, name: 'Third', goal: '', color: 'check' },
  ]
  const html = renderToStaticMarkup(
    <LinksProvider openLink={() => undefined} issue={() => undefined}>
      <Docs
        pages={pages}
        projects={projects}
        hrefOf={({ id }) => `#page-${String(id)}`}
        projectHref={(id) => `#project-${String(id)}`}
        files={[]}
        fileHref={() => '#'}
        view={ALL_DOCS}
        onView={() => undefined}
        onNew={() => Promise.resolve()}
        ownerName="Owner"
        faceOf={() => null}
      />
    </LinksProvider>,
  )
  const cards = [...html.matchAll(/<li [^>]*class="docs-wiki"[^>]*>(.*?)<\/li>/g)].map(([, body = '']) => [Number(/#project-(\d+)/.exec(body)?.[1]), body.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()])
  expect(cards).toEqual([
    [1, 'First Top one Inside one 3 pages in this wiki'],
    [2, 'Second Only nested'],
    [3, 'Third Top three Inside three'],
  ])
})
