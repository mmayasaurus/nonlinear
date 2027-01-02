import { matches, normalize } from '../../parts/find-words.ts'
import type { Color } from '../../theme/palettes.ts'
import type { CrewMember } from '../../wire/CrewMember.ts'
import { doingFor } from '../crew/words.ts'
import { outside, settingById, settingsHref, settingsPages, SETTINGS, projectSettings, teamSettingById, teamSettingsHref, teamSettingsPages, type TeamSettingsPageId, type OutsideEntry, type SettingEntry, type SettingsPage } from '../settings/table.ts'
import { agentPage, type Built } from './screen.ts'

// Data and search logic for the settings left list. Kept separate from the React view so every
// search, return-path, and live-agent rule can be tested cleanly without a browser.

/** One page in a group of the settings list. */
export interface SettingsPageItem {
  id: string
  name: string
  href: string
  /** Extra words people may type to find this page. */
  words?: readonly string[] | undefined
  /** Settings that live on this page. */
  settings?: readonly SettingEntry[] | undefined
  /** The page that this one stands behind: it has an entry in the list, and this one has none. */
  behind?: { name: string; href: string } | undefined
  /** See `SettingsPage`. */
  keeps?: readonly string[] | undefined
}

/** A group of settings pages under a muted heading. */
export interface SettingsGroup {
  title: string
  pages: readonly SettingsPageItem[]
}

/** One search result shown above the settings list. */
export interface SettingHit {
  key: string
  /** `app`: it stands in the app and not in Settings. */
  kind: 'page' | 'setting' | 'app'
  name: string
  way: string
  /** The address of its page. */
  href: string
  /** What the address says behind that: the setting. */
  choices?: string | undefined
  settingId?: string | undefined
  /** What its page keeps of its address, see `SettingsPage`. */
  keeps?: readonly string[] | undefined
}

/** One agent on shift shown in the foot strip of the settings list. */
export interface OnShiftAgent {
  id: number
  name: string
  portrait: string | null
  strengths?: string
  state: string
  color: Color
  loud: boolean
  href: string
}

/** Where the user was before entering settings. */
export interface ReturnPlace {
  path: string
  choices: string
  step: number | undefined
}

/** Whether a built screen uses the settings left list instead of the main sidebar. */
export function isSettingsScreen(screen: Built): boolean {
  return screen.settings === true
}

/** The pages of the list, in their groups, as far as the window has them. */
export function buildSettingsGroups(offered: readonly Built[]): SettingsGroup[] {
  const here = offered.find(({ address }) => address === SETTINGS)
  if (!here) return []
  const all = Object.entries(settingsPages as Readonly<Record<string, SettingsPage>>).filter(([id]) => here.pages && Object.hasOwn(here.pages, id))
  const hrefOf = (id: string) => settingsHref(id as keyof typeof settingsPages)
  const groups: { title: string; pages: SettingsPageItem[] }[] = []
  for (const [id, { name, group: title, behind, words, keeps, settings }] of all) {
    const before = behind === undefined ? undefined : all.find(([other]) => other === behind)
    const page: SettingsPageItem = {
      id, name, href: hrefOf(id), settings,
      ...(before && { behind: { name: before[1].name, href: hrefOf(before[0]) } }),
      ...(words && { words }),
      ...(keeps && { keeps }),
    }
    const group = groups.find((one) => one.title === title)
    if (group) group.pages.push(page)
    else groups.push({ title, pages: [page] })
  }
  return groups
}

/** The list of one team's settings, under the team's name. */
export const buildTeamGroups = ({ name, prefix }: { name: string; prefix: string }): SettingsGroup[] => [{
  title: name,
  pages: Object.entries(teamSettingsPages).map(([id, page]) => ({ id, ...page, href: teamSettingsHref(prefix, id as TeamSettingsPageId) })),
}]

/** What people look for in Settings and what stands in the app, if the window has it. */
export const buildOutside = (offered: readonly Built[]): OutsideEntry[] =>
  outside.filter(({ screen }) => offered.some(({ address }) => address === screen))

/** The entry of the list that is marked while this page is open: its own, or that of the page
    that it stands behind. */
export function entryFor(groups: readonly SettingsGroup[], current: string): string {
  return groups.flatMap(({ pages }) => pages).find(({ href }) => href === current)?.behind?.href ?? current
}

/** Finds pages and settings matching all typed words, direct name matches first. `app`: what
    stands in the app, from `buildOutside`. */
export function findSettings(groups: readonly SettingsGroup[], query: string, app: readonly OutsideEntry[] = []): SettingHit[] {
  const needle = normalize(query)
  if (needle === '') return []
  const words = needle.split(' ')
  const ranked: { rank: number; order: number; hit: SettingHit }[] = []
  const rankOf = (name: string, way: string, own: string, all: string) =>
    !matches(all, words) ? undefined
      : normalize(name).startsWith(needle) ? 0
        : matches(name, words) ? 1
          : matches(way, words) ? 2
            : matches(own, words) ? 3
              : 4
  const add = (rank: number | undefined, hit: SettingHit) => {
    if (rank !== undefined) ranked.push({ rank, order: ranked.length, hit })
  }
  for (const group of groups) {
    for (const page of group.pages) {
      const pageOwn = [page.name, ...(page.words ?? [])].join(' ')
      add(rankOf(page.name, '', pageOwn, `${pageOwn} ${group.title}`),
        { key: `page:${page.href}`, kind: 'page', name: page.name, way: page.behind ? page.behind.name : group.title, href: page.href })
      for (const { id, name, section, words: others = [] } of page.settings ?? []) {
        const own = [name, section ?? '', ...others].join(' ')
        add(rankOf(name, section ?? '', own, [own, pageOwn, group.title].join(' ')), {
          key: `setting:${id}`, kind: 'setting', name, href: page.href, settingId: id, choices: choicesFor(id),
          ...(page.keeps && { keeps: page.keeps }),
          way: section === undefined || section === name ? page.name : `${page.name}, ${section}`,
        })
      }
    }
  }
  for (const { id, name, section, screen, words: others = [] } of app) {
    const own = [name, section ?? '', ...others].join(' ')
    add(rankOf(name, '', own, own), {
      key: `app:${id}`, kind: 'app', name, href: screen, way: `${section === undefined ? '' : `${section} · `}Opens in the app`,
      ...(section !== undefined && { settingId: id, choices: choicesFor(id) }),
    })
  }
  return ranked.sort((a, b) => a.rank - b.rank || a.order - b.order).map(({ hit }) => hit)
}

const choicesFor = (id: string) => `?${new URLSearchParams({ setting: id }).toString()}`

/** What the window looks for on the page of a setting. */
export function targetOf(id: string): SettingTarget | undefined {
  const setting: SettingEntry | undefined = settingById(id) ?? teamSettingById(id) ?? projectSettings.find((one) => one.id === id)
  return setting && { id, name: setting.name, ifMissing: setting.ifMissing }
}

/** Whether the window looks for the setting that an address names. `again`: somebody chose it just now.
    Going back leads to where one was. An entry that this window hasn't shown yet has no such place:
    after a reload, in a new window or in a new tab the setting is looked for there, too. */
export function looksForSetting(
  named: string | undefined,
  now: { came: 'new' | 'back' | 'instead'; path: string; isSeen: boolean; mayFocus: boolean },
  was: { path: string; named: string | undefined },
  again: boolean,
): boolean {
  if (named === undefined) return false
  if (now.came === 'back') return !now.isSeen && now.mayFocus
  return again || was.path !== now.path || was.named !== named
}

/** The address of a page of the list, or of a setting that was found. On the page that is open it
    keeps what the page is about, such as the project whose reviews it shows. */
export function addressIn({ href, choices = '', keeps = [] }: Pick<SettingHit, 'href' | 'choices' | 'keeps'>, open: { path: string; choices: string }): string {
  if (href !== open.path) return href + choices
  const [now, next] = [new URLSearchParams(open.choices), new URLSearchParams(choices)]
  for (const name of keeps) {
    const value = now.get(name)
    if (value !== null) next.set(name, value)
  }
  return next.size === 0 ? href : `${href}?${next.toString()}`
}

/** Validates a `ReturnPlace` stored in the current history entry's state. */
export function readReturnPlace(raw: unknown): ReturnPlace | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined
  const { path, choices, step } = raw as Record<string, unknown>
  if (typeof path !== 'string' || !/^\/(?!\/)/.test(path)) return undefined
  if (typeof choices !== 'string') return undefined
  if (step !== undefined && typeof step !== 'number') return undefined
  return { path, choices, step }
}

/** When a new page is pushed at or before a remembered `before.step`, the browser has discarded
    the old forward entry at that step number. Forget the step, and keep the address. */
export function afterNavigation(
  before: ReturnPlace | undefined,
  came: 'new' | 'back' | 'instead',
  step: number | undefined,
): ReturnPlace | undefined {
  if (!before || before.step === undefined || came !== 'new' || step === undefined) return before
  return step <= before.step ? { path: before.path, choices: before.choices, step: undefined } : before
}

/** Where "Back to app" and Esc lead: back in history to the screen before settings when safely
    behind the current step, else directly to its address, else to the window's first screen. */
export function settingsTarget(
  before: ReturnPlace | undefined,
  currentStep: number | undefined,
  home: string | undefined,
  entries?: readonly string[],
): { kind: 'by'; steps: number } | { kind: 'to'; address: string } | undefined {
  if (before) {
    const address = before.path + before.choices
    if (before.step !== undefined && currentStep !== undefined && before.step < currentStep) {
      // Trimming a long tab can move the remembered page to an earlier step.
      const step = entries && entries[before.step] !== address ? entries.lastIndexOf(address, currentStep - 1) : before.step
      if (step >= 0) return { kind: 'by', steps: step - currentStep }
    }
    return { kind: 'to', address }
  }
  return home === undefined ? undefined : { kind: 'to', address: home }
}

/** Who is on shift, for the sidebar and the list of settings. */
export function onShiftFrom(members: readonly CrewMember[], crewHref: string): OnShiftAgent[] {
  return members
    .filter(({ crew }) => crew.on_shift)
    .map((member) => {
      const { crew } = member
      const { word, color } = doingFor(member)
      const loud = color === 'ask' || color === 'stuck' || color === 'prog'
      return {
        id: crew.id,
        name: crew.name,
        portrait: crew.portrait,
        ...(crew.strengths && { strengths: crew.strengths }),
        state: word,
        color: loud ? color : 'mut',
        loud,
        href: agentPage(crew.id, crewHref),
      }
    })
}

const FOCUSABLE =
  'input:not(:disabled):not([tabindex="-1"]), textarea:not(:disabled):not([tabindex="-1"]), ' +
  'select:not(:disabled):not([tabindex="-1"]), button:not(:disabled):not([tabindex="-1"]), ' +
  'a[href]:not([tabindex="-1"]), [role=switch]:not([tabindex="-1"]), ' +
  '[role=checkbox]:not([tabindex="-1"]), [tabindex="0"]'

/** Picks the primary interactive control inside a matched setting section, preferring a checked
    radio or a control beside the name of a row over a link in its hint
    or a heading's little "i" button. */
function controlInside(root: HTMLElement): HTMLElement {
  const scope = (root.matches('.set-row') ? root.querySelector<HTMLElement>('.set-value') : root.querySelector<HTMLElement>('.prefs-value')) ?? root
  const checked = scope.querySelector<HTMLElement>('input[type="radio"]:checked, [role="radio"][aria-checked="true"]')
  if (checked) return checked
  const candidates = [...scope.querySelectorAll<HTMLElement>(FOCUSABLE)]
  const primary = candidates.find((el) => el.closest('h2, h3') === null) ?? candidates[0]
  if (primary) return primary
  if (!root.hasAttribute('tabindex')) root.tabIndex = -1
  return root
}

/** What `bringSetting` looks for on a settings page. */
export interface SettingTarget {
  id: string
  name: string
  ifMissing?: string | undefined
}

const MODIFIER_KEYS = new Set(['Shift', 'Meta', 'Control', 'Alt', 'CapsLock'])

/** Leads to a searched setting, and stays with it until whoever came presses, types or scrolls, or leaves.

    A page can be there before its answers are. So the setting may come later, be drawn anew, or be pushed out of
    sight by what comes in above it. Each time it gets the focus again and is brought back into sight.

    How a page signals loading: a page whose content is already there does nothing special (no
    element has `aria-busy="true"`). A page that loads late marks its container with
    `aria-busy="true"` while waiting for the server (for example `<CrewScreen page="crew"
    isLoading={problem === undefined}>` in `LiveCrew`) and removes `aria-busy` once its content
    or an error is rendered. Only once no `[aria-busy="true"]` remains does `onMissing` fire.

    Returns a cleanup function that stops watching. */
export function bringSetting(
  frame: HTMLElement,
  target: SettingTarget,
  onMissing: (message: string) => void,
): () => void {
  const blocked = () => frame.closest('[inert]') !== null
  const isLoading = () => frame.querySelector(BUSY) !== null
  const missingMessage = target.ifMissing ?? `${target.name} isn’t on this page right now.`
  let stopped = false
  let next = 0
  let hasArrived = false
  /** What stays in sight: where the focus is, or the setting that still waits for its answer. */
  let shown: HTMLElement | undefined
  let grows: ResizeObserver | undefined
  /** How far everything around it was scrolled, and how long that was then. */
  const stood = new Map<Element, { top: number; height: number }>()

  const toSight = () => {
    if (stopped || !shown?.isConnected) return
    shown.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    stood.clear()
    for (let one = shown.parentElement; one && frame.contains(one); one = one.parentElement) stood.set(one, { top: one.scrollTop, height: one.scrollHeight })
  }
  const show = (one: HTMLElement) => {
    if (one !== shown) {
      shown = one
      grows?.disconnect()
      // Before the picture with what came in above is drawn, so that nothing jumps.
      grows = new ResizeObserver(toSight)
      for (let around = one.parentElement; around && around !== frame; around = around.parentElement) grows.observe(around)
    }
    toSight()
  }
  const focusFrame = () => { if (!frame.contains(document.activeElement)) frame.focus() }

  const stop = () => {
    if (stopped) return
    stopped = true
    cancelAnimationFrame(next)
    watching.disconnect()
    grows?.disconnect()
    for (const name of ['pointerdown', 'keydown', 'wheel'] as const) window.removeEventListener(name, giveUp, true)
    window.removeEventListener('scroll', onScroll, true)
  }

  const giveUp = (event: Event) => {
    if (typeof event === 'object' && 'key' in event) {
      const key = (event as KeyboardEvent).key
      if (MODIFIER_KEYS.has(key)) return
      if ((event as KeyboardEvent).repeat && key === 'Enter') return
    }
    // The list of the settings can still roll on after the press there.
    if (event.type === 'wheel' && !(event.target instanceof Node && frame.contains(event.target))) return
    stop()
  }
  /** The scrollbar: what is around the setting is as long as before, and stands elsewhere. */
  const onScroll = ({ target: box }: Event) => {
    const before = box instanceof Element ? stood.get(box) : undefined
    if (before && box instanceof Element && box.scrollHeight === before.height && Math.abs(box.scrollTop - before.top) > 1) stop()
  }

  /** Whether there is nothing more to do for now. */
  const arrive = (): boolean => {
    const row = rowOf(frame, target.id)
    const at = document.activeElement
    if (hasArrived) {
      if (at !== row && row?.contains(at)) {
        toSight()
        return true
      }
      // Something else took the focus, such as a dialog. It is only looked for if it went with what was drawn anew.
      if (at !== null && at !== document.body && at !== frame && at !== row) {
        stop()
        return true
      }
    }
    if (focusSetting(frame, target.id)) {
      hasArrived = true
      if (document.activeElement instanceof HTMLElement) show(document.activeElement)
      return true
    }
    focusFrame()
    if (!row || !isWaiting(row)) return false
    show(row)
    return true
  }
  const check = () => {
    if (stopped || blocked() || arrive() || isLoading()) return
    stop()
    if (!hasArrived) onMissing(missingMessage)
  }

  const watching = new MutationObserver(() => {
    if (stopped) return
    cancelAnimationFrame(next)
    next = requestAnimationFrame(check)
  })

  // The command menu may release the window after the first frame.
  watching.observe(document, { subtree: true, attributes: true, attributeFilter: ['inert'] })
  watching.observe(frame, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['aria-busy', 'data-setting', 'aria-label'],
  })
  for (const name of ['pointerdown', 'keydown', 'wheel'] as const) window.addEventListener(name, giveUp, { capture: true, passive: true })
  window.addEventListener('scroll', onScroll, true)
  if ((blocked() || !arrive()) && !isLoading()) next = requestAnimationFrame(check)

  return stop
}

const BUSY = '[aria-busy="true"]'
const rowOf = (container: HTMLElement, id: string) => container.querySelector<HTMLElement>(`[data-setting="${CSS.escape(id)}"]`)
/** What still waits for its answer is drawn anew with it, and the focus would be gone. */
const isWaiting = (row: HTMLElement) => row.matches(BUSY) || row.querySelector(BUSY) !== null

/** Returns true only when the control of the setting, or its row, took the focus. It goes by `data-setting` and
    never by a name: while the accounts are still asked for, "Refresh" would be that of a program further down. */
export function focusSetting(container: HTMLElement, id: string): boolean {
  const row = rowOf(container, id)
  if (!row || isWaiting(row)) return false
  const dest = row.matches(FOCUSABLE) ? row : controlInside(row)
  dest.focus()
  dest.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  return document.activeElement === dest
}
