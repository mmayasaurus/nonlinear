import type { IconName } from '../../icons/icons.ts'
import { matches, normalize } from '../../parts/find-words.ts'
import { plain } from '../../parts/plain.ts'
import type { Color } from '../../theme/palettes.ts'
import type { CrewMember } from '../../wire/CrewMember.ts'
import { crewSearch } from '../crew/settings-search.ts'
import { doingFor } from '../crew/words.ts'
import { preferencesSearch } from '../preferences/settings-search.ts'
import { addressOf, agentPage, type Built } from './screen.ts'

// Data and search logic for the settings left list. Kept separate from the React view so every
// search, return-path, and live-agent rule can be tested cleanly without a browser.

/** One setting on a page, searchable in "Find a setting". */
export interface SettingEntry {
  /** Stable identifier for the setting, used to find and focus it on the page. */
  id: string
  /** Name shown in search results, e.g. "Your name", "Theme", "Back up now". */
  name: string
  /** Optional sub-place inside the page, shown after the page name in results. */
  way?: string | undefined
  /** Extra words people may type to find this setting. */
  words?: readonly string[] | undefined
  /** The part of the page that it is on, as the address says it: `?part=fonts`. */
  choices?: string | undefined
  /** Optional element label on the page to focus, when it differs from `name`. */
  focusLabel?: string | undefined
  /** Plain-English message shown if this setting isn't on the page today (e.g. no backups yet). */
  ifMissing?: string | undefined
}

/** Searchable metadata standing beside one page of a settings area. */
export interface SettingsPageMeta {
  /** The page that this one stands behind, by its name in `pages`. It has no entry of its own in
      the list then: a line on that page leads to it, and so does the search. While it is open,
      the entry of that page is the one that is marked. */
  behindPage?: string
  words?: readonly string[]
  settings?: readonly SettingEntry[]
}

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
}

/** A group of settings pages under a muted heading. */
export interface SettingsGroup {
  title: string
  pages: readonly SettingsPageItem[]
}

/** A link at the bottom of the list that leads to the other settings area (for split lists). */
export interface SettingsOther {
  icon: IconName
  name: string
  href: string
}

/** One search result shown above the settings list. */
export interface SettingHit {
  key: string
  kind: 'page' | 'setting'
  name: string
  way: string
  href: string
  settingId?: string | undefined
  choices?: string | undefined
  focusLabel?: string | undefined
  ifMissing?: string | undefined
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

/** Searchable words and settings beside each area's pages, in the order shown in SettingsToday. */
export const pageCatalog: Readonly<Record<string, Readonly<Record<string, SettingsPageMeta>>>> = {
  '/preferences/:page?': preferencesSearch,
  '/crew/:page?': crewSearch,
}

const catalogOrder = Object.keys(pageCatalog)

/** Whether a built screen uses the settings left list instead of the main sidebar. */
export function isSettingsScreen(screen: Built): boolean {
  return screen.settings === true
}

/** Builds the settings groups from every built screen marked `settings: true`. */
export function buildSettingsGroups(offered: readonly Built[]): SettingsGroup[] {
  const rank = (address: string) => {
    const at = catalogOrder.indexOf(address)
    return at < 0 ? catalogOrder.length : at
  }
  const screens = offered
    .filter(isSettingsScreen)
    .map((screen, order) => ({ screen, order }))
    .sort((a, b) => rank(a.screen.address) - rank(b.screen.address) || a.order - b.order)

  const groups: SettingsGroup[] = []
  for (const { screen } of screens) {
    if (!screen.pages) continue
    const entries = Object.entries(screen.pages)
    if (entries.length === 0) continue
    const [first] = entries[0] ?? []
    const meta = pageCatalog[screen.address] ?? {}
    const hrefOf = (id: string) => addressOf(screen.address, id === first ? {} : { page: id })
    const behind = (id: string | undefined) => {
      const name = id === undefined ? undefined : screen.pages?.[id]
      return id === undefined || name === undefined ? undefined : { name, href: hrefOf(id) }
    }
    const pages: SettingsPageItem[] = entries.map(([id, name]) => ({
      id,
      name,
      href: hrefOf(id),
      ...(meta[id]?.behindPage !== undefined && { behind: behind(meta[id].behindPage) }),
      ...(meta[id]?.words && { words: meta[id].words }),
      ...(meta[id]?.settings && { settings: meta[id].settings }),
    }))
    groups.push({ title: typeof screen.name === 'string' ? screen.name : '', pages })
  }
  return groups
}

/** The entry of the list that is marked while this page is open: its own, or that of the page
    that it stands behind. */
export function entryFor(groups: readonly SettingsGroup[], current: string): string {
  return groups.flatMap(({ pages }) => pages).find(({ href }) => href === current)?.behind?.href ?? current
}

/** Finds pages and settings matching all typed words, direct name matches first. */
export function findSettings(groups: readonly SettingsGroup[], query: string): SettingHit[] {
  const needle = normalize(query)
  if (needle === '') return []
  const words = needle.split(' ')
  const ranked: { rank: number; order: number; hit: SettingHit }[] = []
  let order = 0

  for (const group of groups) {
    for (const page of group.pages) {
      const pageOwn = [page.name, ...(page.words ?? [])].join(' ')
      const pageAll = [pageOwn, group.title].join(' ')
      if (matches(pageAll, words)) {
        const rank = normalize(page.name).startsWith(needle)
          ? 0
          : matches(page.name, words)
            ? 1
            : matches(pageOwn, words)
              ? 3
              : 4
        ranked.push({
          rank,
          order: order++,
          hit: { key: `page:${page.href}`, kind: 'page', name: page.name, way: page.behind ? `${group.title}, ${page.behind.name}` : group.title, href: page.href },
        })
      }

      for (const setting of page.settings ?? []) {
        const way =
          setting.way !== undefined
            ? `${page.name}, ${setting.way}`
            : group.title !== '' && group.title !== page.name
              ? `${group.title}, ${page.name}`
              : page.name
        const settingOwn = [setting.name, setting.way ?? '', ...(setting.words ?? [])].join(' ')
        const settingAll = [settingOwn, page.name, ...(page.words ?? []), group.title].join(' ')
        if (!matches(settingAll, words)) continue
        const rank = normalize(setting.name).startsWith(needle)
          ? 0
          : matches(setting.name, words)
            ? 1
            : matches(setting.way ?? '', words)
              ? 2
              : matches(settingOwn, words)
                ? 3
                : 4
        ranked.push({
          rank,
          order: order++,
          hit: {
            key: `setting:${page.href}#${setting.id}`,
            kind: 'setting',
            name: setting.name,
            way,
            href: page.href,
            settingId: setting.id,
            ...(setting.choices !== undefined && { choices: setting.choices }),
            ...(setting.focusLabel !== undefined && { focusLabel: setting.focusLabel }),
            ...(setting.ifMissing !== undefined && { ifMissing: setting.ifMissing }),
          },
        })
      }
    }
  }

  return ranked.sort((a, b) => a.rank - b.rank || a.order - b.order).map(({ hit }) => hit)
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
    radio or a control inside `.prefs-value` over a heading's little "i" button. */
function controlInside(root: HTMLElement): HTMLElement {
  const scope = root.querySelector<HTMLElement>('.prefs-value') ?? root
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
  id?: string | undefined
  name: string
  focusLabel?: string | undefined
  ifMissing?: string | undefined
}

const MODIFIER_KEYS = new Set(['Shift', 'Meta', 'Control', 'Alt', 'CapsLock'])

/** Keeps trying to focus a searched setting until the page has finished loading, watching DOM
    changes as `bringBack` does and giving up as soon as the user types, presses, or leaves.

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
  if (!blocked()) {
    if (focusSetting(frame, target)) return () => undefined
    if (!frame.contains(document.activeElement)) frame.focus()
  }

  let stopped = false
  let next = 0
  const isLoading = () => frame.querySelector('[aria-busy="true"]') !== null
  const missingMessage = target.ifMissing ?? `${target.name} isn’t on this page right now.`

  const stop = () => {
    if (stopped) return
    stopped = true
    cancelAnimationFrame(next)
    watching.disconnect()
    for (const name of ['pointerdown', 'keydown'] as const) window.removeEventListener(name, giveUp, true)
  }

  const giveUp = (event: Event) => {
    if (typeof event === 'object' && 'key' in event) {
      const key = (event as KeyboardEvent).key
      if (MODIFIER_KEYS.has(key)) return
      if ((event as KeyboardEvent).repeat && key === 'Enter') return
    }
    stop()
  }

  const check = () => {
    if (stopped || blocked()) return
    if (focusSetting(frame, target)) {
      stop()
      return
    }
    if (isLoading()) {
      if (!frame.contains(document.activeElement)) frame.focus()
      return
    }
    if (!frame.contains(document.activeElement)) frame.focus()
    stop()
    onMissing(missingMessage)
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
  for (const name of ['pointerdown', 'keydown'] as const) window.addEventListener(name, giveUp, true)
  if (!isLoading()) next = requestAnimationFrame(check)

  return stop
}

/** Returns true only when the matched control or its row took focus. */
export function focusSetting(
  container: HTMLElement,
  target: { id?: string | undefined; name: string; focusLabel?: string | undefined },
): boolean {
  const focus = (el: HTMLElement) => {
    const dest = el.matches(FOCUSABLE) ? el : controlInside(el)
    dest.focus()
    dest.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    return document.activeElement === dest
  }

  if (target.id !== undefined) {
    const explicit = container.querySelector<HTMLElement>(`[data-setting="${CSS.escape(target.id)}"]`)
    if (explicit) return focus(explicit)
  }

  const wanted = plain(target.focusLabel ?? target.name)
  if (wanted === '') return false

  // 1. Sections / regions / lists whose aria-label matches (all Preferences Setting rows and Backups/Hooks sections).
  for (const el of container.querySelectorAll<HTMLElement>('section[aria-label], ul[aria-label], div[aria-label]')) {
    if (plain(el.getAttribute('aria-label') ?? '') === wanted) return focus(el)
  }

  // 2. Headings matching the setting name.
  for (const heading of container.querySelectorAll<HTMLElement>('h2, h3')) {
    if (plain(heading.textContent) === wanted) {
      return focus(heading.closest<HTMLElement>('section, li') ?? heading)
    }
  }

  // 3. Direct focusable controls whose label or visible text matches (e.g. "Back up now", "Add an agent").
  for (const control of container.querySelectorAll<HTMLElement>(FOCUSABLE)) {
    const label = plain(control.getAttribute('aria-label') ?? '')
    const text = plain(control.textContent)
    if (label === wanted || text === wanted) return focus(control)
  }

  return false
}
