import { activeScreen } from '../../parts/panes/active.ts'
import { Actions } from '../../parts/actions/actions.tsx'
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { ProjectMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { useClock, When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { dayAt } from '../../parts/days.ts'
import { Empty } from '../../parts/empty.tsx'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { useNextLine } from '../../parts/lines.ts'
import { Leads } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuSection, SubMenu } from '../../parts/menu.tsx'
import { Segments } from '../../parts/segments.tsx'
import { Title } from '../../parts/title.tsx'
import type { ProjectView } from '../../wire/ProjectView.ts'
import { plainName } from '../files/kinds.ts'
import { fileIcon } from '../files/said.tsx'
import type { DocsView, PageLine, ProjectFile } from './made-of.ts'
import { fromTop, insideOf, inTree } from './tree.ts'
import { needsCheck, onlyMe, stateInTable, whoIs } from './words.ts'

export interface DocsTableProps {
  pages: readonly PageLine[]
  /** `undefined`: they are still looked up. */
  files: readonly ProjectFile[] | undefined
  projects: readonly Pick<ProjectView, 'id' | 'name'>[]
  hrefOf: (page: PageLine) => string
  fileHref: (file: ProjectFile) => string
  /** Which of them show. Whoever puts this on a screen keeps it, so that it is the same when somebody
      comes back from a page. */
  view: DocsView
  onView: (view: DocsView) => void
  /** They are all of one project, so nothing says which. */
  isOneProject?: boolean
  ownerName: string
  faceOf: (name: string) => string | null
}

/** So many show at first, and so many more each time. */
const FIRST = 100
/** What can be ticked for pages that belong to no project, and for those that nobody looks after. */
const NONE = 0
const NOBODY = ' nobody'

export const ALL_DOCS: DocsView = { which: 'all', projects: [], owners: [], checks: [] }

const checks = [
  { id: 'good', name: 'Checked' },
  { id: 'due', name: 'Needs a check' },
  { id: 'no', name: 'Not checked yet' },
] as const
const checkOf = ({ checked }: PageLine) => (checked === 'no' ? 'no' : needsCheck(checked) ? 'due' : 'good')

/** One line of the table. A file is on an issue, and nobody checks it. */
type Doc = { page: PageLine; file?: undefined } | { file: ProjectFile; page?: undefined }
const ownerOf = ({ page, file }: Doc) => (page ? page.owner : file.author)
const projectOf = ({ page, file }: Doc) => (page ? page.project : file.project)

/** Every page and file in one table, with what narrows it down. */
export function DocsTable({ pages, files, projects, hrefOf, fileHref, view, onView, isOneProject = false, ownerName, faceOf }: DocsTableProps) {
  const [most, setMost] = useState(FIRST)
  const lines = useNextLine()
  const all = useRef<HTMLDivElement>(null)
  const today = useClock(dayAt)
  const tree = useMemo(() => inTree(pages), [pages])
  const docs = useMemo<readonly Doc[]>(() => [...fromTop(tree).map((page) => ({ page })), ...(files ?? []).map((file) => ({ file }))], [tree, files])
  const due = pages.filter(({ checked }) => needsCheck(checked)).length
  const { which } = view
  const ofKind = docs.filter((doc) =>
    which === 'pages' ? doc.page : which === 'files' ? doc.file : which === 'yours' ? ownerOf(doc) === 'owner' : which === 'check' ? doc.page && needsCheck(doc.page.checked) : true)
  const some = ofKind.filter((doc) =>
    (view.projects.length === 0 || view.projects.includes(projectOf(doc) ?? NONE)) &&
    (view.owners.length === 0 || view.owners.includes(ownerOf(doc) ?? NOBODY)) &&
    (view.checks.length === 0 || (doc.page !== undefined && view.checks.includes(checkOf(doc.page)))))
  const rest = some.length - most
  const filters = view.projects.length + view.owners.length + view.checks.length
  const change = (more: Partial<DocsView>) => {
    onView({ ...view, ...more })
    setMost(FIRST)
  }
  const clear = () => {
    change({ projects: [], owners: [], checks: [] })
  }
  return (
    <section aria-label={isOneProject ? 'Everything in this project' : 'All pages and files'}>
      <div className="docs-table-bar">
        <Segments<DocsView['which']>
          label="Which pages and files"
          size="medium"
          value={which}
          onChange={(to) => {
            change({ which: to })
          }}
          choices={[
            { id: 'all', name: 'Everything' },
            { id: 'pages', name: 'Pages' },
            { id: 'files', name: 'Files' },
            { id: 'yours', name: 'Yours' },
            { id: 'check', name: due === 0 ? 'Needs a check' : `Needs a check ${String(due)}` },
          ]}
        />
        <span className="docs-table-filter">
          {filters > 0 && (
            <>
              <span role="status">{some.length.toLocaleString('en')} of {ofKind.length.toLocaleString('en')}</span>
              <ClearFilters onPress={clear} />
            </>
          )}
          <Filter {...{ docs, projects, view, isOneProject, filters, ownerName, faceOf }} onView={change} />
        </span>
      </div>
      {some.length === 0 ? (
        <Nothing {...{ which, isOneProject }} isLooking={files === undefined} isFiltered={filters > 0} />
      ) : (
        <div ref={all} className="docs-table" data-one-project={isOneProject || undefined} role="group" aria-label="Pages and files table" tabIndex={0}>
          <table>
            <thead>
              <tr>
                {['Name', ...(isOneProject ? [] : ['Project']), 'Owner', 'Last change', 'Checked'].map((head) => <th key={head} scope="col">{head}</th>)}
              </tr>
            </thead>
            <tbody ref={lines}>
              {some.slice(0, most).map((doc) => {
                const { page, file } = doc
                const id = projectOf(doc)
                const place = isOneProject ? undefined : id === null ? 'All projects' : (projects.find((one) => one.id === id)?.name ?? '')
                return page
                  ? <PageRow key={page.id} {...{ page, today, ownerName, faceOf, place }} inside={insideOf(tree, page.id).length} href={hrefOf(page)} />
                  : <FileRow key={`file ${String(file.id)}`} {...{ file, ownerName, faceOf, place }} href={fileHref(file)} />
              })}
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
  )
}

function Nothing({ which, isFiltered, isLooking, isOneProject }: { which: DocsView['which']; isFiltered: boolean; isLooking: boolean; isOneProject: boolean }) {
  if (isFiltered) return <Empty title="Nothing matches these filters" icon="filter">Clear the filters to see the rest.</Empty>
  if (which === 'files' && isLooking) return <p className="docs-about-note" aria-busy="true">Loading files…</p>
  const { title, says } = {
    all: { title: 'Nothing here yet', says: 'Pages and files show up here.' },
    pages: { title: 'No pages yet', says: 'Create a page to record decisions or instructions.' },
    files: { title: 'No files yet', says: `Files attached to ${isOneProject ? 'this project’s issues' : 'the issues of a project'} show up here.` },
    yours: { title: 'No pages or files of yours yet', says: 'Pages you create and files you attach show up here.' },
    check: { title: 'Nothing needs a check', says: 'A page shows up here when its review date has passed, or when someone changes it after it was checked.' },
  }[which]
  return <Empty title={title}>{says}</Empty>
}

interface FilterProps extends Pick<DocsTableProps, 'projects' | 'view' | 'ownerName' | 'faceOf'> {
  docs: readonly Doc[]
  isOneProject: boolean
  filters: number
  onView: (more: Partial<DocsView>) => void
}

/** Only what is there can be ticked: a project without a page or file would leave nothing. */
function Filter({ docs, projects, view, isOneProject, filters, ownerName, faceOf, onView }: FilterProps) {
  const [isOpen, setOpen] = useState(false)
  const has = useMemo(() => ({ projects: new Set(docs.map((doc) => projectOf(doc) ?? NONE)), owners: new Set(docs.map((doc) => ownerOf(doc) ?? NOBODY)) }), [docs])
  const owners = [...new Set([...has.owners, ...view.owners])].sort((a, b) => Number(b === 'owner') - Number(a === 'owner') || Number(a === NOBODY) - Number(b === NOBODY) || a.localeCompare(b, 'en'))
  return (
    <Menu
      label="Filter"
      width={208}
      isOpen={isOpen}
      onOpenChange={setOpen}
      button={<Button look="quiet" size="snug" icon="filter" {...(filters > 0 && { label: `Filter, ${String(filters)} on` })}>{filters === 0 ? 'Filter' : `Filter ${String(filters)}`}</Button>}
    >
      {isOpen && !isOneProject && (
        <SubMenu label="Project" icon={<ProjectMark color={null} />} width={246}>
          <MenuSection label="Project" several value={view.projects} onChange={(to: number[]) => { onView({ projects: to }) }}>
            {projects.filter(({ id }) => has.projects.has(id) || view.projects.includes(id)).map(({ id, name }) => <MenuItem key={id} id={id} text={name}><Words>{name}</Words></MenuItem>)}
            {(has.projects.has(NONE) || view.projects.includes(NONE)) && <MenuItem id={NONE}>All projects</MenuItem>}
          </MenuSection>
        </SubMenu>
      )}
      {isOpen && (
        <SubMenu label="Owner" icon="person" width={246}>
          <MenuSection label="Owner" several value={view.owners} onChange={(to: string[]) => { onView({ owners: to }) }}>
            {owners.map((name) => name === NOBODY
              ? <MenuItem key={name} id={name} icon="nobody">Nobody</MenuItem>
              : (
                <MenuItem key={name} id={name} text={whoIs(name)} icon={<Portrait name={name === 'owner' ? ownerName : name} face={faceOf(name)} owner={name === 'owner'} size={20} silent />}>
                  <Words>{whoIs(name)}</Words>
                </MenuItem>
              ))}
          </MenuSection>
        </SubMenu>
      )}
      {isOpen && (
        <SubMenu label="Checked" icon="seal">
          <MenuSection label="Checked" several value={view.checks} onChange={(to: DocsView['checks'][number][]) => { onView({ checks: to }) }}>
            {checks.map(({ id, name }) => <MenuItem key={id} id={id}>{name}</MenuItem>)}
          </MenuSection>
        </SubMenu>
      )}
    </Menu>
  )
}

function ClearFilters({ onPress }: { onPress: () => void }) {
  const box = useGoesAway<HTMLSpanElement>(() => activeScreen().querySelector<HTMLElement>('.docs-table-filter > .button'))
  return <span ref={box}><Button look="text" onPress={onPress}>Clear filters</Button></span>
}

function ShowMore({ count, onPress, returnTo }: { count: number; onPress: () => void; returnTo: ReturnTo }) {
  const box = useGoesAway<HTMLDivElement>(returnTo)
  return (
    <div ref={box} className="docs-more">
      <Button again onPress={onPress}>{`Show ${String(count)} more`}</Button>
    </div>
  )
}

interface RowProps extends Pick<DocsTableProps, 'ownerName' | 'faceOf'> {
  href: string
  /** The project. `undefined`: it goes without saying. */
  place: string | undefined
}

function PageRow({ page: { id, name, owner, at, checked, private: isPrivate }, inside, today, ...rest }: RowProps & { page: PageLine; inside: number; today: string }) {
  const { says, icon, color } = isPrivate ? onlyMe : stateInTable(checked, today)
  return (
    <Row
      {...rest}
      {...{ name, owner, at }}
      line={String(id)}
      icon="file"
      kind={inside === 0 ? 'Page' : `Page with ${inside.toLocaleString('en')} inside`}
      checked={<span className="docs-fact" data-says={color} style={{ color: `var(--${color})` }}>{icon && <Icon name={icon} size={17} />}{says}</span>}
    />
  )
}

function FileRow({ file, ...rest }: RowProps & { file: ProjectFile }) {
  const { id, name, issue, author, author_is_person: isPerson, at, versions } = file
  return (
    <Row
      {...rest}
      name={plainName(name)}
      owner={author}
      isPerson={isPerson}
      at={at}
      line={`file ${String(id)}`}
      icon={fileIcon(name)}
      kind={`File on ${issue}${versions > 1 ? `, ${String(versions)} versions` : ''}`}
      checked={<span className="unseen">Files aren’t checked</span>}
    />
  )
}

interface CellsProps extends RowProps {
  line: string
  name: string
  icon: IconName
  /** Below the name. */
  kind: string
  owner: string | null
  /** Somebody outside of the crew, who has no portrait. */
  isPerson?: boolean
  at: number
  checked: ReactNode
}

function Row({ line, name, icon, kind, place, owner, isPerson = false, at, checked, href, ownerName, faceOf }: CellsProps) {
  return (
    <tr data-key={line} data-actions={!line.startsWith('file ') || undefined} tabIndex={-1}>
      <th scope="row">
        <span>
          <Icon name={icon} size={20} />
          <span>
            <Leads href={href} className="docs-table-name">
              <Title>{name}</Title>
            </Leads>
            <small>{kind}</small>
          </span>
          {!line.startsWith('file ') && <Actions href={href} name={name} />}
        </span>
      </th>
      {place !== undefined && <td><Title>{place}</Title></td>}
      <td>
        {owner === null ? 'Nobody' : (
          <span className="docs-fact">
            {!isPerson && <Portrait name={owner === 'owner' ? ownerName : owner} face={faceOf(owner)} owner={owner === 'owner'} silent />}
            <Words>{isPerson ? owner : whoIs(owner)}</Words>
          </span>
        )}
      </td>
      <td className="docs-table-when"><When at={at} form="day" /></td>
      <td>{checked}</td>
    </tr>
  )
}
