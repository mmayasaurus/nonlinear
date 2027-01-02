import type { ComponentType } from 'react'
import type { SettingHit } from './settings-find.ts'
import type { LatelyState } from '../command/lately.ts'
import type { IconName } from '../../icons/icons.ts'
import { anId } from '../../parts/pieces.ts'
import type { Does } from '../../keys.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import type { TeamView } from '../../wire/TeamView.ts'

// What a line of the list of screens says, see ../all.ts, and how an address finds its screen.
// Nothing in here knows the router or the store, so it can be tried without either.

/** Where the entry of a screen stands in the sidebar.
    - `head`: a small button beside the team's name, such as "New issue".
    - `news`: at the top, with a number: what needs the owner, and what happened.
    - `team`: a place of the team that the window shows.
    - `project`: one entry for each project of that team.
    - `foot`: at the bottom. */
export type Place = 'head' | 'news' | 'team' | 'project' | 'foot'

/** The screens that the window leads to by itself, beside the entries: from the menu of the team,
    and from "Projects" as long as a team has none. To the first start it leads from `/`, as
    long as there is no team or somebody stopped in the middle of it. It finds them by this name
    and not by what their address happens to be. */
export type KnownAs = 'team-settings' | 'new-team' | 'new-project' | 'first-start'

/** What an address says, looked up: this is what a screen is given.
    - `team`, `project`, `issue`: what `:team`, `:project` and `:issue` in its address stand for.
      They are there if the address has that part. An issue comes by the ID that it has now.
    - `page`: one of the screen's `pages`, the first one if the address names none.
    - `words`: any other part with a colon, such as `:file`, as it stands in the address. */
export interface At {
  team?: TeamView
  project?: ProjectView
  issue?: string
  page?: string
  words: Readonly<Record<string, string>>
}

/** A screen over another one also gets what closes it. */
export interface ScreenProps extends At {
  /** Only for a screen that is `over` another: goes back to the one below. */
  close: () => void
}

export interface Screen {
  /** Where it is, beginning with a slash: `/waiting`, `/issue/:issue`, `/team/:team/issues`,
      `/settings/:page?`. A part with a colon stands for something: `:team` for a team's
      prefix, `:project` for a project's number, `:issue` for an issue's ID, `:page` for one of
      `pages`, and anything else for a plain word. Only letters, digits, `-` and `_`: the server
      takes nothing else for the address of a screen. */
  address: string
  /** What it is called: in the title of the window, in what VoiceOver says when it comes up,
      and in its entry in the sidebar. A function, for one that is named after what it shows. */
  name: string | ((at: At & { row?: IssueRow | undefined }) => string)
  place?: Place
  /** Its own name, if the window leads to it by itself. */
  is?: KnownAs
  icon?: IconName
  /** The key that leads here, by what it does in `keys.ts`. */
  key?: Does
  /** The pages that it has under `:page`, each with its name. */
  pages?: Readonly<Record<string, string>>
  /** It stands over the screen that was there before, as a dialog does: "New issue". */
  over?: true
  /** It makes something new. So it has no entry and no key in a backup that is only looked
      into, where nothing can be made. */
  makes?: true
  /** It stands alone in the window, without the sidebar: the first start. */
  alone?: true
  /** It lives in the settings list, which takes the place of the main sidebar while it is open. */
  settings?: true
  /** The number beside its entry: how many things wait. A hook. Nothing or 0 shows none. */
  useCount?: () => number | undefined
  /** That number is what needs the owner, so it stands out. */
  loud?: true
  /** The screen itself. A line without one is a screen that isn't built yet: it has no entry,
      no key and no address. */
  screen?: ComponentType<ScreenProps>
}

/** Something that is always in the window and has no address: the command menu, the list of
    shortcuts. The window tells it when its key was pressed. */
export interface Always {
  name: string
  /** The key that opens it, by what it does in `keys.ts`. */
  key?: Does
  always: ComponentType<AlwaysProps>
}

export interface AlwaysProps {
  /** Its key was pressed, and it hasn't been closed since. */
  isOpen: boolean
  onClose: () => void
  /** Does what this key does while nothing is open, and says whether it did. */
  press: (does: Does) => boolean
  /** Absent when the main sidebar isn't available, including in Settings. */
  sidebarAction?: string | undefined
  onTeam: (prefix: string) => void
  /** The screens that somebody can go to from anywhere now, in the order of the list: those that
      are built, and need nothing in their address but a team. */
  reach: readonly Reach[]
  /** Opens the guide: this screen’s article without an ID, or the named article. */
  openGuide: (id?: string) => void
  /** The screens that are built and offered in this window. */
  offered?: readonly Built[] | undefined
  chooseSetting?: (hit: SettingHit) => void
  /** The pages opened lately in this data folder, newest first. */
  lately?: LatelyState | undefined
}

export interface Reach {
  name: string
  /** The line of the list, and where it leads now. */
  line: Screen
  address: string
}

export type Line = Screen | Always

/** A screen that is there. */
export type Built = Screen & { screen: ComponentType<ScreenProps> }

export const isBuilt = (line: Line): line is Built => 'screen' in line && line.screen !== undefined
export const isAlways = (line: Line): line is Always => 'always' in line

/** What the server takes for the address of a screen: `is_a_screen` in
    crates/server/src/pages.rs. A sign in percent form is left out here, because no address of
    ours needs one. */
const plainPart = /^[A-Za-z0-9_-]+$/
const partOfAnAddress = /^(?:[a-z][a-z0-9-]*|:[a-z]+\??)$/

/** What is wrong with a list of screens, in sentences. Nothing if it is fine. A test asks this
    of the real list, so that a wrong line is found before anybody opens the window. */
export function faults(lines: readonly Line[]): string[] {
  const said: string[] = []
  const seen = new Map<string, string>()
  const keys = new Map<string, string>()
  const named = new Map<KnownAs, string>()
  let ofProject: string | undefined
  for (const line of lines) {
    if (isAlways(line)) {
      if (line.key !== undefined) {
        const taken = keys.get(line.key)
        if (taken !== undefined) said.push(`${line.name}: the key for "${line.key}" leads to ${taken} already.`)
        keys.set(line.key, line.name)
      }
      continue
    }
    const { address, name, pages, key, place, icon, is } = line
    const parts = address.split('/').slice(1)
    // These belong to the server: what programs ask, and the files of the page.
    if (address === '/' || parts[0] === 'v1' || parts[0] === 'assets') {
      said.push(`${address}: no screen is at "/", under "/v1" or under "/assets".`)
      continue
    }
    if (!address.startsWith('/') || parts.some((part) => !partOfAnAddress.test(part))) {
      said.push(`${address}: an address is made of small letters, digits and "-", and of parts with a colon such as ":team".`)
      continue
    }
    if (parts.some((part, at) => part.endsWith('?') && at !== parts.length - 1)) {
      said.push(`${address}: only the last part can be left out.`)
    }
    if (parts.includes(':page') || parts.includes(':page?')) {
      if (!pages || Object.keys(pages).length === 0) said.push(`${address}: it has ":page", so it needs "pages".`)
      else if (Object.keys(pages).some((page) => !plainPart.test(page))) said.push(`${address}: the name of a page is a plain word.`)
    } else if (pages) {
      said.push(`${address}: it has "pages", so its address needs ":page".`)
    }
    // Two addresses are the same one if only the names of their parts differ.
    const shape = parts.map((part) => (part.startsWith(':') ? ':' : part)).join('/')
    const other = seen.get(shape)
    if (other !== undefined) said.push(`${address}: ${other} is the same address.`)
    seen.set(shape, address)
    if (key !== undefined) {
      const taken = keys.get(key)
      if (taken !== undefined) said.push(`${address}: the key for "${key}" leads to ${taken} already.`)
      keys.set(key, address)
    }
    /** It needs something else than that: then an entry wouldn't know where it leads. */
    const needsMoreThan = (one: string) => parts.some((part) => part.startsWith(':') && part !== ':page?' && part !== one)
    if (place === 'team' && !parts.includes(':team')) said.push(`${address}: a place of a team needs ":team" in its address.`)
    if (place === 'project' && !parts.includes(':project')) said.push(`${address}: the entry of a project needs ":project" in its address.`)
    if ((place === 'team' || place === 'project') && needsMoreThan(`:${place}`)) {
      said.push(`${address}: its entry knows nothing but ":${place}", so the address can't need more.`)
    }
    if (place === 'project') {
      if (ofProject !== undefined) said.push(`${address}: ${ofProject} is already where a project leads.`)
      ofProject = address
    } else if (place !== undefined && (typeof name !== 'string' || name.trim() === '')) {
      said.push(`${address}: an entry needs a name that is always the same, and not a function.`)
    }
    if (place === 'head' && icon === undefined) said.push(`${address}: a button beside the team's name needs an icon.`)
    if (is !== undefined) {
      const other = named.get(is)
      if (other !== undefined) said.push(`${address}: ${other} is "${is}" already.`)
      named.set(is, address)
      const about = is === 'team-settings' ? ':team' : ''
      if (about !== '' && (!parts.includes(about) || needsMoreThan(about))) said.push(`${address}: "${is}" needs "${about}" in its address, and nothing else.`)
      if (about === '' && needsMoreThan('')) said.push(`${address}: "${is}" is about nothing that is there, so its address can't need anything.`)
    }
    if ((place === 'head' || place === 'news' || place === 'foot') && needsMoreThan('')) {
      said.push(`${address}: an entry that is always in the sidebar can't need a team, a project or an issue.`)
    }
    // A key leads to one place, so nothing may be left open in its address but the team.
    if (key !== undefined && needsMoreThan(':team')) {
      said.push(`${address}: a key can't lead to a screen that needs a project or an issue.`)
    }
  }
  return said
}

/** What is known of the data, to look up what an address names. */
export interface Known {
  teams: readonly TeamView[]
  projects: readonly ProjectView[]
}

/** What an address leads to.
    - `screen`: this one, with what it is given.
    - `elsewhere`: the same thing has another address, and that one is the right one. `whole`: it
      has its choices with it already.
    - `nowhere`: nothing is there. `why` says what is missing, and `named` what the address
      called it. `nothing`: the window has no screen at all. `no team`: every screen there is needs
      a team, and there is none. `screen` is the one that makes a team, if it is there. */
export type Leads =
  | { to: 'screen'; screen: Built; at: At; parts: Readonly<Record<string, string>> }
  | { to: 'elsewhere'; address: string; whole?: true }
  | { to: 'nowhere'; why: 'address' | 'team' | 'project' | 'issue' | 'page' | 'nothing' | 'no team'; named?: string; screen?: Built }

/** The address of a screen: `addressOf('/issue/:issue', { issue: 'TST-14' })`. A part that can
    be left out, and isn't named, is left out. */
export function addressOf(address: string, parts: Readonly<Record<string, string | number>> = {}): string {
  const made = address
    .split('/')
    .slice(1)
    .flatMap((part) => {
      if (!part.startsWith(':')) return [part]
      const name = part.replace(/^:|\?$/g, '')
      const value = parts[name]
      if (value === undefined) {
        if (part.endsWith('?')) return []
        throw new Error(`The address ${address} needs "${name}".`)
      }
      if (!plainPart.test(String(value))) throw new Error(`"${String(value)}" can't be a part of an address.`)
      return [String(value)]
    })
  return `/${made.join('/')}`
}

export function agentPage(id: number, crew = '/crew') {
  return `${crew}${crew.includes('?') ? '&' : '?'}agent=${String(id)}`
}

/** Looks up what the parts of an address stand for. `parts` is what the address `asked` has for
    each part with a colon, as the router found them. If the same thing is written in another
    way there, such as in small letters, the right address comes back. */
export function lookUp(screen: Built, parts: Readonly<Record<string, string | undefined>>, { teams, projects }: Known, asked: string): Leads {
  const at: { -readonly [K in keyof At]: At[K] } = { words: {} }
  const words: Record<string, string> = {}
  /** The parts as they should stand in the address. */
  const right: Record<string, string> = {}
  for (const [name, value] of Object.entries(parts)) {
    if (value === undefined) continue
    right[name] = value
    if (name === 'team') {
      const team = teams.find(({ prefix }) => prefix.toLowerCase() === value.toLowerCase())
      if (!team) return { to: 'nowhere', why: 'team', named: value }
      at.team = team
      right[name] = team.prefix
    } else if (name === 'project') {
      const project = /^[1-9]\d{0,15}$/.test(value) ? projects.find(({ id }) => id === Number(value)) : undefined
      if (!project) return { to: 'nowhere', why: 'project', named: value }
      at.project = project
      at.team = teams.find(({ prefix }) => prefix === project.team)
    } else if (name === 'issue') {
      // Whether there is such an issue, and what it is called now, only the server knows. But
      // not everything can be an ID.
      if (!anId.test(value)) return { to: 'nowhere', why: 'issue', named: value }
      at.issue = value
    } else if (name === 'page') {
      if (!screen.pages || !Object.hasOwn(screen.pages, value)) return { to: 'nowhere', why: 'page', named: value, screen }
      at.page = value
    } else {
      words[name] = value
    }
  }
  const [first] = Object.keys(screen.pages ?? {})
  if (screen.pages && at.page === undefined) at.page = first
  // The first page has two addresses, with its name and without. The short one counts.
  if (at.page === first) delete right['page']
  if (Object.values(right).some((part) => !plainPart.test(part))) return { to: 'nowhere', why: 'address' }
  const address = addressOf(screen.address, right)
  if (address !== asked) return { to: 'elsewhere', address }
  return { to: 'screen', screen, at: { ...at, words }, parts: right }
}

/** The team that an address is about: that of its project or its issue too. An issue has the
    team's prefix in its ID. One that was moved leads to its new ID, and so to its new team. */
export function teamOf({ team, issue }: At, teams: readonly TeamView[]): TeamView | undefined {
  if (team || issue === undefined) return team
  const [written = ''] = issue.split('-')
  return teams.find(({ prefix }) => prefix.toLowerCase() === written.toLowerCase())
}

/** What a screen is called, with what it shows. */
export function nameOf({ name, pages, settings }: Screen, at: At, row?: IssueRow): string {
  let own = 'This screen'
  try {
    own = typeof name === 'string' ? name : name({ ...at, row })
  } catch {
    // A name that can't be made takes no window down: the screen itself says what it shows.
  }
  const page = at.page !== undefined && pages && (settings || at.page !== Object.keys(pages)[0]) ? pages[at.page] : undefined
  return page === undefined ? own : `${own}: ${page}`
}

/** What can stand for a part with a colon, for `samples`: the shortest and the longest. */
const sampleParts: Readonly<Record<string, readonly [string, string]>> = {
  team: ['T', 'A1B2C3D'],
  project: ['1', '9007199254740991'],
  issue: ['T-1', 'A1B2C3D-9007199254740991'],
  chat: ['1', '9007199254740991'],
}

/** Addresses that the lines of a list can make, of every form that each has. The server has
    to take every one of them for the address of a screen, also of a line that isn't built yet.
    They are written into ../addresses.txt, where a test of the server reads them. `old`: those from
    before, which still lead somewhere. */
export function samples(lines: readonly Line[], old: readonly string[] = []): string[] {
  const made = new Set<string>(old)
  for (const line of lines) {
    if (isAlways(line)) continue
    const names = line.address.split('/').flatMap((part) => (part.startsWith(':') ? [part.replace(/^:|\?$/g, '')] : []))
    const pages = Object.keys(line.pages ?? {})
    for (const which of [0, 1] as const) {
      for (const page of pages.length > 0 ? [undefined, ...pages] : [undefined]) {
        const parts: Record<string, string> = {}
        for (const name of names) {
          if (name === 'page') {
            if (page !== undefined) parts[name] = page
          } else {
            parts[name] = (sampleParts[name] ?? ['a', 'A-b_9'])[which]
          }
        }
        if (names.includes('page') && page === undefined && !line.address.endsWith('?')) continue
        made.add(addressOf(line.address, parts))
      }
    }
  }
  return [...made].sort()
}

/** Where the entry of a line leads: its address for this team, on its first page. Nothing if
    it needs a team and there is none, or needs more than that. */
export function entryOf(line: Screen, team: string | undefined): string | undefined {
  const names = line.address.split('/').filter((part) => part.startsWith(':') && !part.endsWith('?'))
  if (names.some((name) => name !== ':team') || (names.length > 0 && team === undefined)) return undefined
  return addressOf(line.address, team === undefined ? {} : { team })
}

/** What Esc leads to from a page that was opened from another one, if there is no way back: the
    list that it belongs to. Nothing for a screen that stands in the sidebar, whichever of its pages
    shows. Only the inner pages of a project are left by Esc, too. */
export function listOf(line: Screen, at: At, home: string | undefined): string | undefined {
  const isInner = at.page !== undefined && at.page !== Object.keys(line.pages ?? {})[0]
  if (line.place !== undefined && !(line.place === 'project' && isInner)) return undefined
  if (at.project) return addressOf('/project/:project/:page?', { project: String(at.project.id) })
  if (at.issue !== undefined) {
    return line.address === '/issue/:issue' ? addressOf('/team/:team/issues', { team: at.issue.slice(0, at.issue.lastIndexOf('-')) }) : addressOf('/issue/:issue', { issue: at.issue })
  }
  return home
}

/** Where somebody can go from anywhere: to each of these screens that knows its name and its
    address without anything else. */
export function reachOf(lines: readonly Built[], team: string | undefined): Reach[] {
  return lines.flatMap((line) => {
    const address = line.alone ? undefined : entryOf(line, team)
    return address !== undefined && typeof line.name === 'string' ? [{ name: line.name, line, address }] : []
  })
}

/** Where the window begins, and where it leads from an address with nothing at it: the first
    entry of the sidebar. Never a page of the settings: from there "Back to app" leads here. */
export function homeOf(built: readonly Built[], team: string | undefined): string | undefined {
  for (const place of ['news', 'team', 'foot'] as const) {
    for (const line of built) {
      const address = line.place === place && !line.over && line.settings !== true ? entryOf(line, team) : undefined
      if (address !== undefined) return address
    }
  }
  return undefined
}
