import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Link } from 'react-aria-components/Link'
import { Icon } from '../../icons/icon.tsx'
import { Logo, ProjectMark } from '../../icons/marks.tsx'
import { Button } from '../../parts/button.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuRule, MenuSection } from '../../parts/menu.tsx'
import { Title } from '../../parts/title.tsx'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { Broke } from './broke.tsx'
import { addressOf, entryOf, type Built } from './screen.ts'

// The sidebar: the team, what needs the owner, the places of the team and its projects, and at
// the bottom what belongs to the whole of Nonlinear. It shows an entry only for a screen that
// is built. Everything that it shows comes in as props.

/** How wide it can be, in pixels. At the narrowest every entry of ours still has room for its
    name and a number, in the font that needs the most. */
export const NARROWEST = 212
export const WIDEST = 380
const STEP = 16

export interface SidebarProps {
  /** The screens that are built. */
  built: readonly Built[]
  teams: readonly TeamView[]
  /** The prefix of the team that the window shows. Nothing if there is no team yet. */
  team: string | undefined
  onTeam: (prefix: string) => void
  /** The projects of that team. */
  projects: readonly ProjectView[]
  /** Every issue that the window has, for the numbers beside a team. */
  rows: readonly IssueRow[]
  /** The line of the screen that is shown, and its project if it is about one. */
  here: { line: Built; project?: number | undefined } | undefined
  /** How wide it is, in pixels. */
  width: number
  /** Nobody chose that width: it is the usual one for this size of window. */
  isUsual: boolean
  /** While it is dragged, each width. `isDone`: that one stays. Nothing for the width: back to
      the usual one. */
  onWidth: (width: number | undefined, isDone: boolean) => void
}

export function Sidebar({ built, teams, team, onTeam, projects, rows, here, width, isUsual, onWidth }: SidebarProps) {
  const entries = (place: Built['place']) => built.filter((line) => line.place === place)
  const ofProject = built.find((line) => line.place === 'project')
  // Where the projects will be, as long as the team has none.
  const firstProject = team !== undefined && projects.length === 0 ? built.find(({ is }) => is === 'new-project') : undefined
  const makesProject = team !== undefined ? built.find(({ is }) => is === 'new-project') : undefined
  // The menu of the teams isn't there without one, so this is the way to the first.
  const firstTeam = team === undefined ? built.find(({ is }) => is === 'new-team') : undefined
  const isHere = (line: Built) => here?.line === line
  const places = [...entries('news'), ...(team === undefined ? [] : entries('team'))]
  return (
    <nav id="sidebar" className="side-frame" aria-label="Main" style={{ width }}>
      <div className="side">
        <div className="side-head">
          <Logo />
          <TeamSwitch built={built} teams={teams} team={team} onTeam={onTeam} rows={rows} />
          {entries('head').map((line) => (
            <Link
              key={line.address}
              className={line.over ? 'icon-button icon-button-framed side-tool' : 'icon-button side-tool'}
              href={entryOf(line, team) ?? '/'}
              aria-label={typeof line.name === 'string' ? line.name : undefined}
              aria-current={isHere(line) ? 'page' : undefined}
            >
              {line.icon && <Icon name={line.icon} />}
            </Link>
          ))}
        </div>
        {firstTeam && (
          <ul className="side-group">
            <li>
              <Link className="side-entry" href={addressOf(firstTeam.address)}>
                <Icon name="plus" />
                <span className="side-name">Add a team</span>
              </Link>
            </li>
          </ul>
        )}
        {places.length > 0 && (
          <ul className="side-group">
            {places.map((line) => (
              <Entry key={line.address} line={line} team={team} isHere={isHere(line)} />
            ))}
          </ul>
        )}
        {((ofProject && projects.length > 0) || firstProject) && (
          <section className="side-group" aria-labelledby="side-projects">
            <div className="side-label-line">
              <h2 id="side-projects" className="side-label">Projects</h2>
              {makesProject && !firstProject && (
                <Link className="icon-button side-more" href={addressOf(makesProject.address)} aria-label="Make a project">
                  <Icon name="plus" size={15} />
                </Link>
              )}
            </div>
            <ul className="side-group">
              {firstProject && (
                <li>
                  <Link className="side-entry" href={addressOf(firstProject.address)}>
                    <Icon name="plus" />
                    <span className="side-name">Add a project</span>
                  </Link>
                </li>
              )}
              {ofProject && projects.map(({ id, name, color }) => (
                <li key={id}>
                  <Link
                    className="side-entry side-project"
                    href={addressOf(ofProject.address, { project: id })}
                    aria-current={isHere(ofProject) && here?.project === id ? 'page' : undefined}
                  >
                    <ProjectMark color={color} size={18} />
                    <span className="side-name"><Title lines={1}>{name}</Title></span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        {entries('foot').length > 0 && (
          <ul className="side-group side-foot">
            {entries('foot').map((line) => (
              <Entry key={line.address} line={line} team={team} isHere={isHere(line)} />
            ))}
          </ul>
        )}
      </div>
      <Edge width={width} isUsual={isUsual} onWidth={onWidth} />
    </nav>
  )
}

function Entry({ line, team, isHere }: { line: Built; team: string | undefined; isHere: boolean }) {
  const address = entryOf(line, team)
  if (address === undefined) return null
  return (
    <li>
      <Link className="side-entry" href={address} aria-current={isHere ? 'page' : undefined}>
        {line.icon && <Icon name={line.icon} />}
        {/* `faults` refuses an entry with any other name. */}
        <span className="side-name">{typeof line.name === 'string' ? line.name : ''}</span>
        {line.useCount && (
          <Broke as="piece" name={`The number beside “${typeof line.name === 'string' ? line.name : address}”`}>
            <Count useCount={line.useCount} loud={line.loud === true} />
          </Broke>
        )}
      </Link>
    </li>
  )
}

/** The number beside an entry. A part of its own, because the number comes from a hook of the
    screen that the entry leads to. */
function Count({ useCount, loud }: { useCount: () => number | undefined; loud: boolean }) {
  const count = useCount()
  if (count === undefined || count <= 0) return null
  return <span className={loud ? 'side-count side-count-loud' : 'side-count'}>{count}</span>
}

type TeamSwitchProps = Pick<SidebarProps, 'built' | 'teams' | 'team' | 'onTeam' | 'rows'>

/** The name of the team at the top, and the menu that leads to another one. */
function TeamSwitch({ built, teams, team, onTeam, rows }: TeamSwitchProps) {
  const here = teams.find(({ prefix }) => prefix === team)
  const settings = built.find(({ is }) => is === 'team-settings')
  const add = built.find(({ is }) => is === 'new-team')
  if (!here) {
    return <span className="side-team side-team-none">Nonlinear</span>
  }
  const counts = (prefix: string) => {
    const open = rows.filter((row) => row.team === prefix && row.finished_at === null)
    const waiting = open.filter(({ flags }) => flags.includes('waiting_on_you') || flags.includes('needs_your_check'))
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
        {settings && <MenuItem icon="display" href={addressOf(settings.address, { team: here.prefix })}>Settings of this team</MenuItem>}
        {add && <MenuItem icon="plus" href={addressOf(add.address)}>Add a team</MenuItem>}
      </Menu>
    </span>
  )
}

/** The edge between the sidebar and the screen. It is dragged with the pointer, or moved with
    the arrow keys once Tab has reached it. Enter, or a double press, gives the usual width
    back. */
function Edge({ width, isUsual, onWidth }: Pick<SidebarProps, 'width' | 'isUsual' | 'onWidth'>) {
  /** Where the pointer was when it took hold, and how wide the sidebar was then. */
  const held = useRef<{ x: number; width: number }>(undefined)
  const [isHeld, setHeld] = useState(false)
  const within = (wide: number) => Math.round(Math.min(WIDEST, Math.max(NARROWEST, wide)))

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const to =
      event.key === 'ArrowLeft' ? within(width - STEP)
      : event.key === 'ArrowRight' ? within(width + STEP)
      : event.key === 'Home' ? NARROWEST
      : event.key === 'End' ? WIDEST
      : event.key === 'Enter' ? undefined
      : null
    if (to === null) return
    event.preventDefault()
    onWidth(to, true)
  }
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    held.current = { x: event.clientX, width }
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
      aria-label="Width of the sidebar"
      aria-controls="sidebar"
      aria-valuemin={NARROWEST}
      aria-valuemax={WIDEST}
      aria-valuenow={width}
      aria-valuetext={isUsual ? `${String(width)} pixels, the usual width` : `${String(width)} pixels`}
      tabIndex={0}
      data-held={isHeld || undefined}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={letGo}
      onPointerCancel={letGo}
      onDoubleClick={() => {
        onWidth(undefined, true)
      }}
    />
  )
}
