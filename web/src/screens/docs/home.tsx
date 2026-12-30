import { useMemo, useRef, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { pickedColors, ProjectMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { useClock, When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { dayAt } from '../../parts/days.ts'
import { Empty } from '../../parts/empty.tsx'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { useNextLine } from '../../parts/lines.ts'
import { Leads } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Segments } from '../../parts/segments.tsx'
import { Title } from '../../parts/title.tsx'
import type { ProjectView } from '../../wire/ProjectView.ts'
import { Quiet, Screen } from '../panes/panes.tsx'
import { useSending } from '../panes/sending.tsx'
import { Refused } from '../said/refused.tsx'
import type { PageLine } from './made-of.ts'
import { fromTop, insideOf, inTree } from './tree.ts'
import { needsCheck, onlyMe, stateInTable, whoIs } from './words.ts'
import './docs.css'

export interface DocsProps {
  /** All pages, those of each project together. */
  pages: readonly PageLine[]
  projects: readonly Pick<ProjectView, 'id' | 'name' | 'goal' | 'color'>[]
  hrefOf: (page: PageLine) => string
  /** The tab "Pages" of a project. */
  projectHref: (project: number) => string
  /** Makes a page for all projects, and opens it. */
  onNew: (name: string) => Promise<unknown>
  onExport?: (page: number | null) => void
  ownerName: string
  faceOf: (name: string) => string | null
  off?: string | undefined
}

type Which = 'all' | 'yours' | 'check'
/** So many of the pages show at first, and so many more each time. */
const FIRST = 100
/** So many pages of a project stand on its card. */
const ON_CARD = 2

/** "Docs": the pages of all projects together. */
export function Docs({ pages, projects, hrefOf, projectHref, onNew, onExport, ownerName, faceOf, off }: DocsProps) {
  const [which, setWhich] = useState<Which>('all')
  const [most, setMost] = useState(FIRST)
  const lines = useNextLine()
  const all = useRef<HTMLDivElement>(null)
  const today = useClock(dayAt)
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('new')
  const tree = useMemo(() => inTree(pages), [pages])
  const order = fromTop(tree)
  const due = order.filter(({ checked }) => needsCheck(checked))
  const some = which === 'all' ? order : which === 'yours' ? order.filter(({ owner }) => owner === 'owner') : due
  const rest = some.length - most
  const make = () => {
    send('new', async () => {
      await onNew('New page')
    })
  }
  const button = <NewPage {...{ off, isSending }} onPress={make} />
  const refused = problem !== undefined && <Refused what="There is no new page.">{problem}</Refused>
  if (pages.length === 0) {
    return (
      <Screen title="Docs" sub="Pages from every project">
        <Quiet>
          <Empty icon="docs" title="No pages yet" actions={<>{button}{refused}</>}>
            Write down what should last: how something works, what you decided, what you found out. A page can have lists, tables and pictures, and other pages inside it.
          </Empty>
        </Quiet>
      </Screen>
    )
  }
  return (
    <Screen title="Docs" sub="Pages from every project" right={<>{onExport && <Button look="quiet" onPress={() => { onExport(null) }}>Export shared pages…</Button>}{button}</>}>
      <Scroller label="Docs" className="docs-home-scroll">
        <div className="docs-home">
          {refused}
          <section aria-labelledby="docs-wikis">
            <h2 id="docs-wikis">Project wikis</h2>
            <ul className="docs-wikis">
              {projects.flatMap(({ id, name, goal, color }) => {
                const first = order.filter((page) => page.project === id).slice(0, ON_CARD)
                if (first.length === 0) return []
                return [
                  <li key={id}>
                    <Leads href={projectHref(id)} className="docs-wiki">
                      <span className="docs-wiki-name">
                        <ProjectMark color={pickedColors.find((one) => one === color) ?? 'mut'} size={22} />
                        <Title>{name}</Title>
                      </span>
                      {goal !== '' && <span className="docs-wiki-goal"><Title>{goal}</Title></span>}
                      {first.map((page) => (
                        <span key={page.id} className="docs-wiki-page">
                          <Icon name="file" size={17} />
                          <Title lines={1}>{page.name}</Title>
                        </span>
                      ))}
                    </Leads>
                  </li>,
                ]
              })}
            </ul>
          </section>
          <section aria-label="All pages">
            <Segments<Which>
              label="Which pages"
              size="medium"
              value={which}
              onChange={(to) => {
                setWhich(to)
                setMost(FIRST)
              }}
              choices={[
                { id: 'all', name: 'Everything' },
                { id: 'yours', name: 'Yours' },
                { id: 'check', name: due.length === 0 ? 'Needs a check' : `Needs a check ${String(due.length)}` },
              ]}
            />
            {some.length === 0 ? (
              <Empty title={which === 'yours' ? 'You look after no page' : 'Nothing needs a check'}>
                {which === 'yours' ? 'A page that you make is yours.' : 'A page stands here once its day is over, or once somebody else has changed it since it was checked.'}
              </Empty>
            ) : (
              <div ref={all} className="docs-table" role="group" aria-label="Pages, the table" tabIndex={0}>
                <table>
                  <thead>
                    <tr>
                      {['Name', 'Project', 'Owner', 'Last change', 'Checked'].map((head) => <th key={head} scope="col">{head}</th>)}
                    </tr>
                  </thead>
                  <tbody ref={lines}>
                    {some.slice(0, most).map((page) => (
                      <Row
                        key={page.id}
                        {...{ page, today, ownerName, faceOf }}
                        inside={insideOf(tree, page.id).length}
                        href={hrefOf(page)}
                        project={projects.find(({ id }) => id === page.project)?.name}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {rest > 0 && (
              <ShowMore
                count={Math.min(rest, FIRST)}
                onPress={() => {
                  setMost(most + FIRST)
                }}
                // It goes with the last of them, and the first line that came has the focus. A line,
                // and not its link: Enter twice would open a page that nobody has seen.
                returnTo={() => all.current?.querySelector<HTMLElement>(`tbody > tr:nth-child(${String(most + 1)})`)}
              />
            )}
          </section>
        </div>
      </Scroller>
    </Screen>
  )
}

/** It stands in the middle while there is no page, and at the top from then on. Whoever is at the one
    is at the other then. */
function NewPage({ onPress, isSending, off }: { onPress: () => void; isSending: boolean; off: string | undefined }) {
  const box = useGoesAway<HTMLSpanElement>(() => document.querySelector<HTMLElement>('.docs-home-new button'))
  return (
    <span ref={box} className="docs-home-new">
      <Button look="primary" icon="plus" off={off} isPending={isSending} onPress={onPress}>
        New page
      </Button>
    </span>
  )
}

function ShowMore({ count, onPress, returnTo }: { count: number; onPress: () => void; returnTo: ReturnTo }) {
  const box = useGoesAway<HTMLDivElement>(returnTo)
  return (
    <div ref={box} className="docs-more">
      <Button again onPress={onPress}>{`Show ${String(count)} more`}</Button>
    </div>
  )
}

interface RowProps extends Pick<DocsProps, 'ownerName' | 'faceOf'> {
  page: PageLine
  inside: number
  href: string
  project: string | undefined
  today: string
}

function Row({ page: { id, name, owner, at, checked, private: isPrivate }, inside, href, project, today, ownerName, faceOf }: RowProps) {
  const { says, icon, color } = isPrivate ? onlyMe : stateInTable(checked, today)
  return (
    <tr data-key={id} tabIndex={-1}>
      <th scope="row">
        <span>
          <Icon name="file" size={20} />
          <span>
            <Leads href={href} className="docs-table-name">
              <Title>{name}</Title>
            </Leads>
            <small>{inside === 0 ? 'Page' : `Page with ${inside.toLocaleString('en')} inside`}</small>
          </span>
        </span>
      </th>
      <td>{project === undefined ? 'All projects' : <Title>{project}</Title>}</td>
      <td>
        {owner === null ? 'Nobody' : (
          <span className="docs-fact">
            <Portrait name={owner === 'owner' ? ownerName : owner} face={faceOf(owner)} owner={owner === 'owner'} silent />
            <Words>{whoIs(owner)}</Words>
          </span>
        )}
      </td>
      <td className="docs-table-when"><When at={at} form="day" /></td>
      <td>
        <span className="docs-fact" data-says={color} style={{ color: `var(--${color})` }}>
          {icon && <Icon name={icon} size={17} />}
          {says}
        </span>
      </td>
    </tr>
  )
}
