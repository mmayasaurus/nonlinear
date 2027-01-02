import { usePaneSize } from '../../parts/panes/active.ts'
import { StoppedLink } from '../crew/live-stop.tsx'
import { LongList } from '../../parts/long-list.tsx'
import { Actions } from '../../parts/actions/actions.tsx'
import { createElement, Fragment, useEffectEvent, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ComponentProps, type ComponentType, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { Link } from 'react-aria-components/Link'
import { Tooltip, TooltipTrigger } from 'react-aria-components/Tooltip'
import { Icon } from '../../icons/icon.tsx'
import { Logo, ProjectMark, StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { Button, MayBeOff } from '../../parts/button.tsx'
import { restKeys, useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { useNextLine } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuRule, MenuSection } from '../../parts/menu.tsx'
import { Title } from '../../parts/title.tsx'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { useProjectActions, type ActionProps } from '../projects/actions.tsx'
import { useOwnSidebar } from '../yours/own-sidebar.tsx'
import type { OwnSidebar } from '../yours/live-favorites.tsx'
import { Broke } from './broke.tsx'
import { addressOf, entryOf, type Built } from './screen.ts'
import type { OnShiftAgent } from './settings-find.ts'

// The sidebar: the team, what needs the owner, the places of the team and its projects, and at
// the bottom what belongs to the whole of Nonlinear. It shows an entry only for a screen that
// is built. Everything that it shows comes in as props.

/** How wide it can be, in pixels. At the narrowest every entry of ours still has room for its
    name and a number, in the font that needs the most. */
export const ICONS = 58
export const NARROWEST = 212
export const WIDEST = 380
const STEP = 16

/** A small window, as the drawings have it at 960 by 640: the sidebar is narrower there. */
const SMALL_WINDOW = '(max-width: 1100px), (max-height: 700px)'
function onSmallWindow(tell: () => void) {
  const query = window.matchMedia(SMALL_WINDOW)
  query.addEventListener('change', tell)
  return () => {
    query.removeEventListener('change', tell)
  }
}

export function useSmallWindow(): boolean {
  const pane = usePaneSize()
  const small = useSyncExternalStore(onSmallWindow, () => window.matchMedia(SMALL_WINDOW).matches, () => false)
  return pane ? pane.width <= 1100 || pane.height <= 700 : small
}

export type SideFold = [folded: boolean, setFolded: (folded: boolean) => void]

function SideHeading({ id, name, count, fold: [folded, setFolded], returnTo, href, current }: {
  href?: string | undefined
  current?: boolean
  id?: string
  name: string
  count: number
  fold: SideFold
  returnTo?: ReturnTo | undefined
}) {
  const heading = useGoesAway<HTMLHeadingElement>(returnTo)
  const number = useId()
  return (
    <h2 ref={heading} id={id} className="side-label" aria-label={href ? name : undefined}>
      {href && <Link className="side-list-link" href={href} aria-current={current ? 'page' : undefined}>{name}</Link>}
      <MayBeOff
        className="side-fold"
        again
        aria-label={href ? `${folded ? 'Expand' : 'Collapse'} ${name === 'Projects' ? 'projects' : name}` : undefined}
        aria-expanded={!folded}
        aria-describedby={number}
        onPress={() => { setFolded(!folded) }}
      >
        {!href && name}
        <Icon name="chevron" size={13} />
        {folded && <span className="side-count" aria-hidden="true">{count}</span>}
      </MayBeOff>
      <span id={number} hidden>{count} {folded ? 'hidden' : 'shown'}</span>
    </h2>
  )
}

export interface SidebarProps {
  /** The screens that are built. */
  built: readonly Built[]
  teams: readonly TeamView[]
  /** The prefix of the team that the window shows. Nothing if there is no team yet. */
  team: string | undefined
  onTeam: (prefix: string) => void
  /** "New issue", as its key does it: it belongs to the page that shows. */
  onNew: () => void
  /** The projects of that team. */
  projects: readonly ProjectView[]
  projectFold: SideFold
  /** The menu of a project. Without it the projects are only links. */
  ProjectActions?: ComponentType<ActionProps>
  /** Every issue that the window has, for the numbers beside a team. */
  rows: readonly IssueRow[]
  /** Snoozed issues are still open, but don't wait for the owner. */
  snoozed?: ReadonlyMap<string, unknown> | undefined
  /** The line of the screen that is shown, and its project if it is about one. */
  here: { line: Built; project?: number | undefined } | undefined
  /** How wide it is, in pixels. */
  width: number
  /** Nobody chose that width: it is the usual one for this size of window. */
  isUsual: boolean
  /** While it is dragged, each width. `isDone`: that one stays. Nothing for the width: back to
      the usual one. */
  onWidth: (width: number | undefined, isDone: boolean) => void
  /** Above the projects: `Favorites`. */
  favorites?: ReactNode
  own?: OwnSidebar | undefined
  /** Below them: who is on shift. */
  onShift?: ReactNode
}

export function Sidebar({ built, teams, team, onTeam, onNew, projects, projectFold, ProjectActions, rows, snoozed, here, width, isUsual, onWidth, favorites, own, onShift }: SidebarProps) {
  const entries = (place: Built['place']) => built.filter((line) => line.place === place)
  const ofProject = built.find((line) => line.place === 'project')
  const allProjects = built.find((line) => line.address === '/projects')
  const news = entries('news')
  const afterIssues = ['/triage', '/roadmap']
  const places = [...news.filter((line) => !afterIssues.includes(line.address)),
    ...(team === undefined ? [] : entries('team').filter((line) => line.address !== '/team/:team/cycles')),
    ...news.filter((line) => line.address === '/triage'),
    ...(team === undefined ? [] : entries('team').filter((line) => line.address === '/team/:team/cycles')),
    ...news.filter((line) => line.address === '/roadmap')]
  const side = useOwnSidebar(own, places, projects, team, projectFold, (line) => <Badge line={line} />)
  const projectsPage = allProjects && !side.hasVisiblePin(allProjects.address) ? allProjects : undefined
  const separateLink = !side.sections.includes('projects') ? projectsPage : undefined
  const [folded] = side.foldProjects
  const current = ({ id }: ProjectView) => id === here?.project
  const listed = folded ? side.projects.filter(current) : side.projects
  const list = useNextLine()
  const actions = useProjectActions(listed, allProjects && ProjectActions, () => document.querySelector('#side-projects a'),
    (project) => side.menu(side.projectHref(project), 'projects'))
  // Where the projects will be, as long as the team has none.
  const firstProject = team !== undefined && projects.length === 0 ? built.find(({ is }) => is === 'new-project') : undefined
  const makesProject = team !== undefined ? built.find(({ is }) => is === 'new-project') : undefined
  // The menu of the teams isn't there without one, so this is the way to the first.
  const firstTeam = team === undefined ? built.find(({ is }) => is === 'new-team') : undefined
  const isHere = (line: Built) => here?.line === line
  return (
    <nav id="sidebar" className="side-frame" data-icons={width === ICONS ? true : undefined} aria-label="Main" style={{ width }}>
      <div className="side">
        {/* Around the link, and not as its `onClick`: for Enter React Aria calls that only after it has gone. */}
        <div className="side-head" onClickCapture={(event) => {
          // With ⌘ it opens a tab, as every link does.
          if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
          if (!(event.target instanceof Element) || !event.target.closest('a[data-new]')) return
          event.preventDefault()
          onNew()
        }}>
          <Logo />
          <TeamSwitch built={built} teams={teams} team={team} onTeam={onTeam} rows={rows} snoozed={snoozed} />
          {entries('head').map((line) => (
            <Link
              key={line.address}
              className={line.over ? 'icon-button icon-button-framed side-tool' : 'icon-button side-tool'}
              href={entryOf(line, team) ?? '/'}
              aria-label={typeof line.name === 'string' ? line.name : undefined}
              aria-current={isHere(line) ? 'page' : undefined}
              data-new={line.key === 'new' || undefined}
            >
              {line.icon && <Icon name={line.icon} />}
            </Link>
          ))}
        </div>
        <div className="side-scroll" {...side.drag.events}>
          {firstTeam && (
            <ul className="side-group">
              <li data-actions>
                <Link className="side-entry" href={addressOf(firstTeam.address)}>
                  <Icon name="plus" />
                  <span className="side-name">Add a team</span>
                </Link>
                <Actions name="Add a team" href={addressOf(firstTeam.address)} />
              </li>
            </ul>
          )}
          {(side.places.length > 0 || separateLink !== undefined) && (
            <ul className="side-group">
              {side.places.map((line) => (
                <Entry key={line.address} line={line} team={team} isHere={isHere(line)} side={side} />
              ))}
              {separateLink && <Entry line={separateLink} team={team} isHere={isHere(separateLink)} />}
            </ul>
          )}
          {favorites}
          {side.sections.map((key) => key === 'pinned' || key.startsWith('folder ') ? <Fragment key={key}>{side.pinned(key)}</Fragment> :
            key === 'views' ? <Fragment key={key}>{side.links}</Fragment> :
          (allProjects !== undefined || (ofProject !== undefined && projects.length > 0) || firstProject !== undefined) && (
            <section key="projects" className="side-group" aria-labelledby="side-projects">
              <div className="side-label-line" data-actions={own ? true : undefined} {...side.drag.row('projects')}>
                <SideHeading id="side-projects" name={side.groupName('projects')} href={projectsPage?.address} current={!!allProjects && isHere(allProjects)} fold={side.foldProjects} count={folded ? side.projects.length - listed.length : side.projects.length} />
                {makesProject && (!firstProject || folded) && (
                  <Link className="icon-button side-more" href={addressOf(makesProject.address)} aria-label="Add a project">
                    <Icon name="plus" size={15} />
                  </Link>
                )}
                {own && side.heading('projects')}
              </div>
              {(!folded || listed.length > 0) && (
                <LongList label="Projects" rows={listed} first={8} chosen={current}>
                  {(shown) => <ul ref={list} className="side-group" {...actions.events}>
                    {firstProject && (
                      <li data-actions>
                        <Link className="side-entry" href={addressOf(firstProject.address)}>
                          <Icon name="plus" />
                          <span className="side-name">Add a project</span>
                        </Link>
                        <Actions name="Add a project" href={addressOf(firstProject.address)} />
                      </li>
                    )}
                    {ofProject && shown.map((project) => (
                      <li key={project.id} data-key={project.id} data-project-id={project.id} {...side.drag.row(side.projectHref(project))}>
                        <Link
                          className="side-entry side-project"
                          href={addressOf(ofProject.address, { project: project.id })}
                          aria-current={isHere(ofProject) && here?.project === project.id ? 'page' : undefined}
                        >
                          <ProjectMark color={project.color} size={18} />
                          <span className="side-name"><Title lines={1}>{project.name}</Title></span>
                        </Link>
                        {actions.more(project)}
                      </li>
                    ))}
                  </ul>}
                </LongList>
              )}
              {actions.menu}
            </section>
          ))}
          {side.dialogs}
          {onShift}
        </div>
        {entries('foot').length > 0 && (
          <ul className="side-group side-foot">
            {entries('foot').map((line) => (
              <Entry key={line.address} line={line} team={team} isHere={isHere(line)} />
            ))}
          </ul>
        )}
      </div>
      <Edge icons width={width} isUsual={isUsual} onWidth={onWidth} />
    </nav>
  )
}

function Entry({ line, team, isHere, side }: { line: Built; team: string | undefined; isHere: boolean; side?: ReturnType<typeof useOwnSidebar> }) {
  const address = entryOf(line, team)
  if (address === undefined) return null
  return (
    <li data-actions {...side?.drag.row(address)}>
      <Link className="side-entry" href={address} aria-current={isHere ? 'page' : undefined}>
        {line.icon && <Icon name={line.icon} />}
        {/* `faults` refuses an entry with any other name. */}
        <span className="side-name">{typeof line.name === 'string' ? line.name : ''}</span>
        <Badge line={line} />
      </Link>
      <Actions name={typeof line.name === 'string' ? line.name : address} href={address}>{side?.menu(address, 'places')}</Actions>
    </li>
  )
}

function Badge({ line }: { line: Built }) {
  return line.useCount && <Broke as="piece" name={`The number beside “${typeof line.name === 'string' ? line.name : line.address}”`}>
    <Count useCount={line.useCount} loud={line.loud === true} />
  </Broke>
}

/** The number beside an entry. A part of its own, because the number comes from a hook of the
    screen that the entry leads to. */
export function Count({ useCount, loud }: { useCount: () => number | undefined; loud: boolean }) {
  const count = useCount()
  if (count === undefined || count <= 0) return null
  return <span className={loud ? 'side-count side-count-loud' : 'side-count'}>{count}</span>
}

type TeamSwitchProps = Pick<SidebarProps, 'built' | 'teams' | 'team' | 'onTeam' | 'rows' | 'snoozed'>

/** The name of the team at the top, and the menu that leads to another one. */
function TeamSwitch({ built, teams, team, onTeam, rows, snoozed }: TeamSwitchProps) {
  const here = teams.find(({ prefix }) => prefix === team)
  const settings = built.find(({ is }) => is === 'team-settings')
  const add = built.find(({ is }) => is === 'new-team')
  if (!here) {
    return <span className="side-team side-team-none">Nonlinear</span>
  }
  const counts = (prefix: string) => {
    const open = rows.filter((row) => row.team === prefix && row.finished_at === null)
    const waiting = open.filter(({ id, flags }) => !snoozed?.has(id) && (flags.includes('waiting_on_you') || flags.includes('needs_your_check')))
    return { open: open.length, waiting: waiting.length }
  }
  return (
    <span className="side-team">
      <Menu
        label="Teams"
        side="bottom start"
        width={264}
        button={
          <Button look="plain" size="snug" label={`${here.name}, go to another team`}>
            <span className="side-team-name"><Title lines={1}>{here.name}</Title></span>
            <span className="side-team-caret"><Icon name="chevron" size={13} color="mut" /></span>
          </Button>
        }
      >
        <MenuSection label="Teams" value={here.prefix} onChange={onTeam}>
          {teams.map(({ prefix, name }) => {
            const { open, waiting } = counts(prefix)
            return (
              <MenuItem
                key={prefix}
                id={prefix}
                text={name}
                icon={<span className="side-prefix">{prefix}</span>}
                note={
                  <>
                    {open} open
                    {waiting > 0 && (
                      <>
                        , <span className="side-waits">{waiting} {waiting === 1 ? 'waits' : 'wait'} for you</span>
                      </>
                    )}
                  </>
                }
              >
                <Words>{name}</Words>
              </MenuItem>
            )
          })}
        </MenuSection>
        {(settings ?? add) && <MenuRule />}
        {settings && <MenuItem icon="display" href={addressOf(settings.address, { team: here.prefix })}>Team settings</MenuItem>}
        {add && <MenuItem icon="plus" href={addressOf(add.address)}>Add a team</MenuItem>}
      </Menu>
    </span>
  )
}

/** The edge between the sidebar and the screen. It is dragged with the pointer, or moved with
    the arrow keys once Tab has reached it. Enter, or a double press, gives the usual width
    back. */
export function Edge({ width, isUsual, onWidth, icons }: Pick<SidebarProps, 'width' | 'isUsual' | 'onWidth'> & { icons?: boolean }) {
  /** Where the pointer was when it took hold, and how wide the sidebar was then. */
  const held = useRef<{ x: number; width: number }>(undefined)
  const [isHeld, setHeld] = useState(false)
  const minimum = icons ? ICONS : NARROWEST
  const within = (wide: number) => icons && wide < NARROWEST - 32 ? ICONS : Math.round(Math.min(WIDEST, Math.max(NARROWEST, wide)))

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const to =
      event.key === 'ArrowLeft' ? icons && width === NARROWEST ? ICONS : within(width - STEP)
      : event.key === 'ArrowRight' ? within(Math.max(NARROWEST, width + STEP))
      : event.key === 'Home' ? minimum
      : event.key === 'End' ? WIDEST
      : event.key === 'Enter' ? undefined
      : null
    if (to === null) return
    event.preventDefault()
    onWidth(to, true)
  }
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    // The open rail is wider than the space it reserves in the window.
    const panel = event.currentTarget.previousElementSibling
    const start = width === ICONS && panel ? panel.getBoundingClientRect().width : width
    held.current = { x: event.clientX, width: start }
    event.currentTarget.setPointerCapture(event.pointerId)
    setHeld(true)
    // Or the words of the page would be marked while it moves.
    event.preventDefault()
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (held.current) onWidth(within(held.current.width + event.clientX - held.current.x), false)
  }
  const letGo = (event: PointerEvent<HTMLDivElement>) => {
    if (!held.current) return
    const moved = event.clientX - held.current.x
    // A press without a move changes nothing.
    if (moved !== 0) onWidth(within(held.current.width + moved), true)
    held.current = undefined
    setHeld(false)
  }
  return (
    <div
      className="side-edge"
      role="separator"
      aria-orientation="vertical"
      aria-label="Sidebar width"
      aria-controls="sidebar"
      aria-valuemin={minimum}
      aria-valuemax={WIDEST}
      aria-valuenow={width}
      aria-valuetext={width === ICONS ? 'Icons only' : isUsual ? `${String(width)} pixels, the usual width` : `${String(width)} pixels`}
      tabIndex={0}
      data-held={isHeld || undefined}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={letGo}
      onPointerCancel={letGo}
      onLostPointerCapture={letGo}
      onDoubleClick={() => {
        onWidth(undefined, true)
      }}
    />
  )
}

/** What shows when it is pointed at is its own name, and VoiceOver has said that already. */
const described = (domProps: { 'aria-label'?: string | undefined }) => (domProps['aria-label'] === undefined ? {} : { 'aria-describedby': undefined })

/** A React Aria Link with roving tabIndex: only the current stop in a list is in the Tab order
    so Tab leaves the list while Arrow keys move across every item. */
export function RovingLink({ tabStop, ...props }: ComponentProps<typeof Link> & { tabStop: boolean }) {
  return (
    <Link
      {...props}
      render={(domProps) =>
        'href' in domProps
          ? createElement('a', { ...domProps, ...described(domProps), tabIndex: tabStop ? 0 : -1 })
          : createElement('span', { ...domProps, ...described(domProps), tabIndex: tabStop ? 0 : -1 })
      }
    />
  )
}

/** Picks which agent stands in the same spot after the focused agent goes off shift. Returns the
    same agent if it is still on shift (even if reordered), or undefined if none are left. */
export function nextAgentAfter(
  was: readonly { id: number }[],
  now: readonly { id: number }[],
  focusedId: number | undefined,
): number | undefined {
  if (focusedId === undefined || now.length === 0) return undefined
  if (now.some(({ id }) => id === focusedId)) return focusedId
  const at = was.findIndex(({ id }) => id === focusedId)
  if (at < 0) return undefined
  return now[Math.min(at, now.length - 1)]?.id
}

export function ShiftGroup({ agents, fold, isRow, returnTo, stopped }: {
  stopped?: boolean
  agents: readonly OnShiftAgent[]
  fold: SideFold
  isRow: boolean
  returnTo: ReturnTo
}) {
  return (
    <>
      {stopped && <StoppedLink returnTo={returnTo} />}
      {agents.length > 0 && <SideHeading name="On shift now" fold={fold} count={agents.length} returnTo={returnTo} />}
      {/* Keep the list mounted when the last agent leaves so it can hand the focus back. */}
      {!fold[0] && <AgentsOnShift agents={agents} isRow={isRow} returnTo={returnTo} />}
    </>
  )
}

/** Agents currently on shift, shown at the foot of a sidebar. All agents share one stop for Tab,
    with Up/Down/Home/End moving between them. If the focused agent goes off shift, focus moves
    to the agent now standing in its spot, or else to `returnTo`.

    `isRow`: only their faces, beside each other, for a window that is too low for a line each. A
    sign says who waits for the owner and who is stuck, and each name shows when it is pointed at. */
export function AgentsOnShift({
  agents,
  isRow = false,
  returnTo,
}: {
  agents: readonly OnShiftAgent[]
  isRow?: boolean
  returnTo?: (() => HTMLElement | null | undefined) | undefined
}) {
  const [focusedId, setFocusedId] = useState<number>()
  const listRef = useRef<HTMLUListElement>(null)
  const prevAgents = useRef<readonly OnShiftAgent[]>(agents)
  const wasInside = useRef(false)
  const fallback = useEffectEvent(() => returnTo?.())

  useLayoutEffect(() => {
    const prev = prevAgents.current
    prevAgents.current = agents
    if (!wasInside.current || focusedId === undefined) return
    if (agents.some(({ id }) => id === focusedId)) return
    const active = document.activeElement
    if (active && active !== document.body) {
      wasInside.current = false
      return
    }
    // Enter may still be meant for the agent who just left.
    restKeys()
    const nextId = nextAgentAfter(prev, agents, focusedId)
    if (nextId !== undefined) {
      const el = listRef.current?.querySelector<HTMLElement>(`a[data-agent-id="${String(nextId)}"]`)
      if (el) {
        el.focus()
        el.scrollIntoView({ block: 'nearest' })
        return
      }
    }
    wasInside.current = false
    fallback()?.focus()
  }, [agents, focusedId])

  if (agents.length === 0) return null
  const tabId = focusedId !== undefined && agents.some(({ id }) => id === focusedId) ? focusedId : agents[0]?.id

  const onKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    const links = [...event.currentTarget.querySelectorAll<HTMLElement>('a[data-agent-id]')]
    const at = links.findIndex((link) => link === document.activeElement)
    if (at < 0) return
    const next =
      event.key === 'ArrowDown' || (isRow && event.key === 'ArrowRight')
        ? Math.min(links.length - 1, at + 1)
        : event.key === 'ArrowUp' || (isRow && event.key === 'ArrowLeft')
          ? Math.max(0, at - 1)
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? links.length - 1
              : -1
    if (next < 0) return
    event.preventDefault()
    const dest = links[next]
    if (!dest) return
    const id = Number(dest.dataset['agentId'])
    if (!Number.isNaN(id)) setFocusedId(id)
    dest.focus()
    dest.scrollIntoView({ block: 'nearest' })
  }

  return (
    <ul
      ref={listRef}
      className={isRow ? 'side-faces' : 'set-side-agents'}
      aria-label="Agents on shift"
      onKeyDown={onKeyDown}
      onBlur={(event) => {
        if (event.relatedTarget instanceof Node) {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            wasInside.current = false
            setFocusedId(undefined)
          }
          return
        }
        // Focus went to nothing: either the agent just went off shift (removed from the DOM),
        // or the user clicked empty space outside the list.
        const target = event.target
        queueMicrotask(() => {
          if (target instanceof Element && target.isConnected && target !== document.activeElement) {
            wasInside.current = false
            setFocusedId(undefined)
          }
        })
      }}
    >
      {agents.map((agent) => (
        <li key={agent.id}>
          <AgentOnShift
            agent={agent}
            isRow={isRow}
            tabStop={agent.id === tabId}
            onFocus={() => {
              wasInside.current = true
              setFocusedId(agent.id)
            }}
          />
        </li>
      ))}
    </ul>
  )
}

/** One agent on shift, as a line or as a face in a small window. Keeping the same `TooltipTrigger`
    and `RovingLink` mounted in both layouts preserves keyboard focus across resizes. */
function AgentOnShift({
  agent: { id, href, name, portrait, strengths, state, color, loud },
  isRow,
  tabStop,
  onFocus,
}: {
  agent: OnShiftAgent
  isRow: boolean
  tabStop: boolean
  onFocus: () => void
}) {
  const words = `${name}: ${state}`
  const [tip, setTip] = useState(false)
  if (!isRow && tip) setTip(false)
  return (
    <TooltipTrigger isDisabled={!isRow} isOpen={isRow && tip} onOpenChange={setTip} delay={250} closeDelay={0}>
      <RovingLink
        href={href}
        tabStop={tabStop}
        data-agent-id={id}
        onFocus={onFocus}
        className={isRow ? 'side-face' : 'set-side-agent'}
        {...(isRow && { 'aria-label': words })}
      >
        <Portrait name={name} face={portrait} size={isRow ? 22 : 18} silent />
        {isRow ? (
          <>
            {color === 'ask' && <span className="side-face-sign"><Icon name="waiting" size={15} color="ask" /></span>}
            {color === 'stuck' && <span className="side-face-sign"><StatusMark kind="stuck" size={14} silent /></span>}
          </>
        ) : (
          <>
            <span className="set-side-agent-name">
              <Title lines={1}>{name}</Title>
            </span>
            <span
              className="set-side-agent-state"
              data-loud={loud || undefined}
              style={{ color: `var(--${color})` }}
            >
              {state}
            </span>
          </>
        )}
      </RovingLink>
      {isRow && <Tooltip className="off-why" placement="top" offset={7}><Words>{words}</Words>{strengths && <><br /><Words>{strengths}</Words></>}</Tooltip>}
    </TooltipTrigger>
  )
}
