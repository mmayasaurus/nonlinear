import type { IconName } from '../../icons/icons.ts'
import { hasWords, plain } from '../../parts/plain.ts'
import type { Color } from '../../theme/palettes.ts'
import type { CrewMember } from '../../wire/CrewMember.ts'
import { doingNow } from '../crew/words.ts'
import { addressOf, type Built } from './screen.ts'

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
  /** Optional element label on the page to focus, when it differs from `name`. */
  focusLabel?: string | undefined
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
  focusLabel?: string | undefined
}

/** One agent on shift shown in the foot strip of the settings list. */
export interface OnShiftAgent {
  id: number
  name: string
  portrait: string | null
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

interface PageMeta {
  words?: readonly string[]
  settings?: readonly SettingEntry[]
}

/** Searchable words and settings beside each page of the stage 1 settings screens. */
export const pageCatalog: Readonly<Record<string, Readonly<Record<string, PageMeta>>>> = {
  '/preferences/:page?': {
    general: {
      words: ['preferences', 'settings', 'mac'],
      settings: [
        { id: 'your-name', name: 'Your name', words: ['owner', 'profile', 'call you', 'username'] },
        { id: 'start-by-itself', name: 'Start by itself', words: ['login', 'log in', 'startup', 'launch', 'boot', 'mac starts'] },
        { id: 'command-non', name: 'The command non', words: ['cli', 'terminal', 'path', 'command line', 'install'] },
        { id: 'tell-me', name: 'Tell me on the Mac', words: ['notices', 'notifications', 'alerts', 'stuck', 'check', 'asks', 'finished', 'pull request'] },
      ],
    },
    look: {
      words: ['look', 'display', 'visual', 'style'],
      settings: [
        { id: 'theme', name: 'Theme', words: ['colors', 'palette', 'fleece', 'black sheep', 'indigo', 'madder'] },
        { id: 'light-or-dark', name: 'Light or dark', words: ['dark mode', 'light mode', 'scheme', 'like my mac', 'match this mac'] },
        { id: 'font', name: 'Font', words: ['typeface', 'text', 'atkinson', 'lexend', 'literata', 'reading'] },
        { id: 'row-height', name: 'Height of a row', words: ['row height', 'roomy', 'compact', 'tight', 'density'] },
      ],
    },
    backups: {
      words: ['backup', 'restore', 'copies', 'snapshots', 'data'],
      settings: [
        { id: 'back-up-now', name: 'Back up now', words: ['save', 'copy', 'snapshot'] },
        { id: 'where-backups-are', name: 'Where your backups are', words: ['folder', 'finder', 'icloud', 'second folder', 'disk', 'cloud'] },
        { id: 'earlier-time', name: 'Go back to an earlier time', words: ['restore', 'look inside', 'hourly', 'daily', 'monthly', 'older'] },
      ],
    },
  },
  '/crew/:page?': {
    crew: {
      words: ['agents', 'who is there', 'shift', 'members'],
      settings: [
        { id: 'add-agent', name: 'Add an agent', words: ['new agent', 'create agent', 'sign on', 'hire'] },
        { id: 'retired', name: 'Retired', words: ['bring back', 'inactive', 'former'] },
      ],
    },
    accounts: {
      words: ['sign in', 'login', 'plans', 'paid key', 'claude', 'codex', 'gemini', 'glm', 'antigravity'],
      settings: [
        { id: 'add-account', name: 'Add an account', words: ['new account', 'sign in', 'claude', 'codex', 'gemini', 'glm'] },
        { id: 'ask-again', name: 'Ask again', words: ['refresh', 'check', 'status', 'signed in'] },
      ],
    },
    hooks: {
      words: ['signs', 'settings.json', 'hooks.json', 'claude', 'codex', 'glm'],
      settings: [
        {
          id: 'manage-hooks',
          name: 'Add or take away hooks',
          words: ['claude', 'codex', 'glm', 'approve', 'terminal', 'signs', 'busy'],
          focusLabel: 'Hooks',
        },
      ],
    },
  },
}

/** Order of the shared settings groups on the first day (SettingsToday). */
const todayOrder = ['/preferences/:page?', '/crew/:page?'] as const

/** Whether a built screen uses the settings left list instead of the main sidebar. */
export function isSettingsScreen(screen: Built): boolean {
  return screen.settings === true || todayOrder.some((address) => address === screen.address)
}

/** Builds the SettingsToday groups from whichever settings screens are built in the window. */
export function buildSettingsGroups(offered: readonly Built[]): SettingsGroup[] {
  const groups: SettingsGroup[] = []
  for (const address of todayOrder) {
    const screen = offered.find((line) => line.address === address)
    if (!screen?.pages) continue
    const entries = Object.entries(screen.pages)
    if (entries.length === 0) continue
    const [first] = entries[0] ?? []
    const meta = pageCatalog[address] ?? {}
    const pages: SettingsPageItem[] = entries.map(([id, name]) => ({
      id,
      name,
      href: addressOf(screen.address, id === first ? {} : { page: id }),
      ...(meta[id]?.words && { words: meta[id].words }),
      ...(meta[id]?.settings && { settings: meta[id].settings }),
    }))
    groups.push({ title: typeof screen.name === 'string' ? screen.name : '', pages })
  }
  return groups
}

/** Finds pages and settings matching all typed words, direct name matches first. */
export function findSettings(groups: readonly SettingsGroup[], query: string): SettingHit[] {
  const typed = query.trim()
  if (typed === '') return []
  const needle = plain(typed)
  const ranked: { rank: number; order: number; hit: SettingHit }[] = []
  let order = 0

  for (const group of groups) {
    for (const page of group.pages) {
      const pageOwn = [page.name, ...(page.words ?? [])].join(' ')
      const pageAll = [pageOwn, group.title].join(' ')
      if (hasWords(pageAll, typed)) {
        const rank = plain(page.name).startsWith(needle)
          ? 0
          : hasWords(page.name, typed)
            ? 1
            : hasWords(pageOwn, typed)
              ? 3
              : 4
        ranked.push({
          rank,
          order: order++,
          hit: { key: `page:${page.href}`, kind: 'page', name: page.name, way: group.title, href: page.href },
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
        if (!hasWords(settingAll, typed)) continue
        const rank = plain(setting.name).startsWith(needle)
          ? 0
          : hasWords(setting.name, typed)
            ? 1
            : hasWords(setting.way ?? '', typed)
              ? 2
              : hasWords(settingOwn, typed)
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
            ...(setting.focusLabel !== undefined && { focusLabel: setting.focusLabel }),
          },
        })
      }
    }
  }

  return ranked.sort((a, b) => a.rank - b.rank || a.order - b.order).map(({ hit }) => hit)
}

/** Where "Back to app" and Esc lead: back in history to the screen before settings when safely
    behind the current step, else directly to its address, else to the window's first screen. */
export function settingsTarget(
  before: ReturnPlace | undefined,
  currentStep: number | undefined,
  home: string | undefined,
): { kind: 'by'; steps: number } | { kind: 'to'; address: string } | undefined {
  if (before) {
    const by = before.step !== undefined && currentStep !== undefined ? before.step - currentStep : 0
    if (by < 0) return { kind: 'by', steps: by }
    return { kind: 'to', address: before.path + before.choices }
  }
  return home === undefined ? undefined : { kind: 'to', address: home }
}

/** Converts live crew members to the quiet awareness strip items for the foot of SettingsSide. */
export function onShiftFrom(members: readonly CrewMember[], crewHref: string): OnShiftAgent[] {
  return members
    .filter(({ on_shift }) => on_shift)
    .map(({ crew, work, on_shift }) => {
      const { word, color } = doingNow(work, on_shift)
      const loud = color === 'ask' || color === 'stuck' || color === 'prog'
      return {
        id: crew.id,
        name: crew.name,
        portrait: crew.portrait,
        state: word,
        color: loud ? color : 'mut',
        loud,
        href: crewHref,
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

/** Moves keyboard focus to a matched setting inside `<main>`, returning true if found. */
export function focusSetting(
  container: HTMLElement,
  target: { id?: string | undefined; name: string; focusLabel?: string | undefined },
): boolean {
  const focus = (el: HTMLElement) => {
    const dest = el.matches(FOCUSABLE) ? el : controlInside(el)
    dest.focus()
    dest.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    return container.contains(document.activeElement)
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
