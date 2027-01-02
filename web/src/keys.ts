// Every shortcut of the window, in one list. What a key does, the list on the screen and the
// keys in the command menu all come from here, so they can't say different things.
import { isComposing } from './parts/composing.ts'

/** A key counts in one of these. `go` is what comes after G. `board`: only where the issues of a team
    or a project stand, and not in "My issues". The guide lists the keys of a screen by these. */
type Area = 'anywhere' | 'go' | 'list' | 'board' | 'issue' | 'triage' | 'chat' | 'code' | 'docs'

/** Where the keyboard is. `list`: at an issue in a list or on the board, or some are selected.
    `issue`: the page of an issue. `triage`: in Triage, while an issue is open there. `chat`: the
    page of the chats. `dialog`: a dialog, a menu or anything else is open over the page. `page`:
    anywhere else. */
export type Where = 'page' | 'views' | 'list' | 'issue' | 'triage' | 'chat' | 'code' | 'docs' | 'dialog'

/** Which areas count there. Behind a dialog nothing does: it has keys of its own. */
export const areas: Record<Where, readonly Area[]> = {
  page: ['anywhere'],
  views: ['anywhere', 'board'],
  list: ['anywhere', 'list', 'board', 'issue'],
  issue: ['anywhere', 'issue'],
  triage: ['anywhere', 'triage'],
  chat: ['anywhere', 'chat'],
  dialog: [],
  docs: ['anywhere', 'docs'],
  code: ['anywhere', 'code'],
}

interface Binding<Id extends string> {
  id: Id
  area: Area
  /** Each does the same: `C`, `⌘K`, `↑`, `Enter`, `Space`, `Esc`. */
  keys: readonly string[]
  /** It counts while somebody types, too. */
  typing?: true
  /** It goes on while the key is held down. */
  held?: true
}

interface Line<Id extends string> {
  words: string
  does: readonly Binding<Id>[]
}

interface Group<Id extends string> {
  title: string
  /** On the screen: the left column or the right one. */
  side: 'left' | 'right'
  /** Its screen can't be reached in the window yet, so the list on the screen leaves it out.
      Whoever puts that screen in takes this away, and sees to it that all still has room. */
  waits?: true
  lines: readonly Line<Id>[]
}

export const issueViews = [
  { id: 'list', name: 'List', icon: 'list', key: 'view-list' },
  { id: 'board', name: 'Board', icon: 'board', key: 'view-board' },
  { id: 'table', name: 'Table', icon: 'table', key: 'view-table' },
  { id: 'calendar', name: 'Calendar', icon: 'calendar', key: 'view-calendar' },
  { id: 'timeline', name: 'Timeline', icon: 'timeline', key: 'view-timeline' },
  { id: 'map', name: 'Map', icon: 'map', key: 'view-map' },
] as const

export const mineViews = issueViews.filter(({ id }) => id === 'board' || id === 'list' || id === 'calendar' || id === 'table')

const all = [
  {
    title: 'Anywhere',
    side: 'left',
    lines: [
      { words: 'Find a command or issue', does: [{ id: 'command', area: 'anywhere', keys: ['⌘K'], typing: true }] },
      { words: 'New issue from a template', does: [{ id: 'new-template', area: 'anywhere', keys: ['⌥C'] }] },
      { words: 'New issue', does: [{ id: 'new', area: 'anywhere', keys: ['C'] }] },
      { words: 'Toggle notifications for the current issue, project, or view', does: [{ id: 'bell', area: 'anywhere', keys: ['⇧S'] }] },
      { words: 'Search everything', does: [{ id: 'search', area: 'anywhere', keys: ['/'] }] },
      // While somebody types, this is the field's own: it takes back what was typed.
      { words: 'Undo last change', does: [{ id: 'undo', area: 'anywhere', keys: ['⌘Z'] }] },
      { words: 'Settings', does: [{ id: 'settings', area: 'anywhere', keys: ['⌘,'], typing: true }] },
      { words: 'Show shortcuts', does: [{ id: 'shortcuts', area: 'anywhere', keys: ['?'] }] },
      { words: 'Show or hide the main sidebar', does: [{ id: 'main-sidebar', area: 'anywhere', keys: ['⌃⌘S'], typing: true }] },
      { words: 'Open guide for this screen', does: [{ id: 'guide', area: 'anywhere', keys: ['⌘?'], typing: true }] },
      { words: 'Close, stop a chat answer, or go back', does: [{ id: 'back', area: 'anywhere', keys: ['Esc'], typing: true }] },
    ],
  },
  {
    title: 'Go to: press G, then',
    side: 'left',
    lines: [
      { words: 'Waiting on you', does: [{ id: 'waiting', area: 'go', keys: ['W'] }] },
      { words: 'Inbox', does: [{ id: 'inbox', area: 'go', keys: ['I'] }] },
      { words: 'My issues', does: [{ id: 'mine', area: 'go', keys: ['M'] }] },
      { words: 'All issues', does: [{ id: 'all', area: 'go', keys: ['A'] }] },
      { words: 'Projects', does: [{ id: 'projects', area: 'go', keys: ['P'] }] },
      { words: 'Chats', does: [{ id: 'chats', area: 'go', keys: ['H'] }] },
      { words: 'Crew', does: [{ id: 'crew', area: 'go', keys: ['C'] }] },
    ],
  },
  {
    title: 'In Chats',
    side: 'left',
    lines: [
      { words: 'New chat', does: [{ id: 'new-chat', area: 'chat', keys: ['⌥⌘N'], typing: true }] },
      { words: 'Next chat that needs you', does: [{ id: 'next-chat', area: 'chat', keys: ['⌥⌘A'], typing: true }] },
      { words: 'Change model', does: [{ id: 'chat-model', area: 'chat', keys: ['⇧⌘I'], typing: true }] },
      { words: 'Change effort', does: [{ id: 'chat-effort', area: 'chat', keys: ['⇧⌘E'], typing: true }] },
      { words: 'Find in this chat', does: [{ id: 'chat-find', area: 'chat', keys: ['⌘F'], typing: true }] },
      { words: 'Go to the end', does: [{ id: 'chat-end', area: 'chat', keys: ['End'] }] },
      { words: 'Expand or restore a chat', does: [{ id: 'fill-page', area: 'chat', keys: ['⇧⌘Enter'], typing: true }] },
      { words: 'Show or hide the sidebar', does: [{ id: 'sidebar', area: 'chat', keys: ['⌥⌘B'], typing: true }] },
      { words: 'Reopen a closed chat sidebar tab (when the sidebar has focus)', does: [{ id: 'reopen-side-tab', area: 'chat', keys: ['⇧⌘T'], typing: true }] },
    ],
  },
  {
    title: 'In lists and on boards',
    side: 'right',
    lines: [
      {
        words: 'Up and down',
        does: [
          { id: 'up', area: 'list', keys: ['↑', 'K'], held: true },
          { id: 'down', area: 'list', keys: ['↓', 'J'], held: true },
        ],
      },
      { words: 'Open the issue', does: [{ id: 'open', area: 'list', keys: ['Enter'] }] },
      { words: 'Preview issue', does: [{ id: 'look', area: 'list', keys: ['Space'] }] },
      { words: 'Select the issue', does: [{ id: 'select', area: 'list', keys: ['X'] }] },
      { words: 'Change cycle', does: [{ id: 'cycle', area: 'list', keys: ['⇧C'] }] },
      { words: 'Select all', does: [{ id: 'select-all', area: 'list', keys: ['⌘A'] }] },
      // A card moves for as long as ⌥ is held, and stays where it is when that is let go.
      {
        words: 'Move a card',
        does: [
          { id: 'move-left', area: 'board', keys: ['⌥←'], held: true },
          { id: 'move-up', area: 'board', keys: ['⌥↑'], held: true },
          { id: 'move-down', area: 'board', keys: ['⌥↓'], held: true },
          { id: 'move-right', area: 'board', keys: ['⌥→'], held: true },
        ],
      },
      { words: 'Save a view', does: [{ id: 'save-view', area: 'board', keys: ['⌥V'] }] },
      { words: 'Switch between views', does: issueViews.map(({ key }, at) => ({ id: key, area: 'board' as const, keys: [`⌃⌘${String(at + 1)}`] })) },
      { words: 'Search in this view', does: [{ id: 'search-here', area: 'board', keys: ['⌘F'], typing: true }] },
    ],
  },
  {
    title: 'On the current issue or selection',
    side: 'right',
    lines: [
      { words: 'Status', does: [{ id: 'status', area: 'issue', keys: ['S'] }] },
      { words: 'Priority', does: [{ id: 'priority', area: 'issue', keys: ['P'] }] },
      { words: 'Label', does: [{ id: 'label', area: 'issue', keys: ['L'] }] },
      { words: 'Owner', does: [{ id: 'owner', area: 'issue', keys: ['A'] }] },
      { words: 'Estimate', does: [{ id: 'estimate', area: 'issue', keys: ['⇧E'] }] },
      { words: 'Send or create', does: [{ id: 'send', area: 'issue', keys: ['⌘Enter'], typing: true }] },
    ],
  },
  {
    title: 'In Triage',
    side: 'right',
    lines: [
      {
        words: 'Accept, decline, duplicate, snooze',
        does: [
          { id: 'take', area: 'triage', keys: ['1'] },
          { id: 'decline', area: 'triage', keys: ['2'] },
          { id: 'duplicate', area: 'triage', keys: ['3'] },
          { id: 'put-away', area: 'triage', keys: ['H'] },
        ],
      },
    ],
  },
  {
    title: 'On a Docs page',
    side: 'right',
    lines: [
      { words: 'Leave a note on selected text', does: [{ id: 'page-note', area: 'docs', keys: ['⌥⌘M'], typing: true }] },
      { words: 'Leave a note on a read-only page', does: [{ id: 'read-note', area: 'docs', keys: ['N'] }] },
    ],
  },
  {
    title: 'In the Code tab',
    side: 'right',
    lines: [
      { words: 'Save the file', does: [{ id: 'save-code', area: 'code', keys: ['⌘S'], typing: true }] },
      { words: 'Find files and code', does: [{ id: 'find-code', area: 'code', keys: ['⌘P'], typing: true }] },
    ],
  },
] as const satisfies readonly Group<string>[]

/** What a shortcut does. */
export type Does = (typeof all)[number]['lines'][number]['does'][number]['id']

const groups: readonly Group<Does>[] = all
/** The list as it stands on the screen. */
export const keyGroups = groups.filter(({ waits }) => !waits)

const bindings = groups.flatMap(({ lines }) => lines.flatMap(({ does }) => does))

/** These are the Mac's, the menu's of the app or the web view's. None may become ours. ⌘Z and
    ⌘A are in that menu too, for texts. They are ours only where nobody types. ⌘, is in it as well, and
     leads to Settings there and here. */
export const taken: readonly string[] = [
  '⌘Q', '⌘H', '⌥⌘H', '⌘M', '⌘C', '⌘X', '⌘V', '⇧⌘Z', '⌘`', '⌘Tab', '⌘Space', '⌃⌘F', '⌃⌘Space',
  '⌘N', '⌘O', '⌘G', '⌘R', '⌘L', '⌘[', '⌘]', '⌘+', '⌘-', '⌘0', '⌘.',
]

/** How long G waits for its letter, in milliseconds. */
export const LINGERS = 1_500
const GO = 'G'

/** As much of a `KeyboardEvent` as counts here. A key that an input method takes never gets
    this far: `parts/composing.ts` holds it at the window. */
export type KeyPress = Pick<KeyboardEvent, 'key' | 'code' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'repeat'>

export interface Situation {
  where: Where
  /** The keyboard is in something to write in. */
  isTyping: boolean
  /** When G was pressed, if it was the key before this one. What `readKey` gave back. */
  begun: number | undefined
  /** On the same clock as `begun`. */
  now: number
}

export interface KeyRead {
  does?: Does
  /** To hand in with the next key. */
  begun?: number | undefined
  /** It came after G, so it belongs to G and to nobody else. If it leads nowhere it is used up
      all the same: whoever meant to go somewhere doesn't want to change an issue. */
  took?: true
}

const caps: Record<string, string> = {
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', ' ': 'Space', Escape: 'Esc',
}
/** Keys that do nothing by themselves: somebody holds them for the next key or press. */
export const onlyHeld: ReadonlySet<string> = new Set(['Shift', 'Meta', 'Alt', 'Control', 'CapsLock', 'Fn'])

/** The Latin letter that a key has by its place on the keyboard: `KeyK` is K. */
const placed = /^Key([A-Z])$/

/** What a key says. A keyboard for Russian, Hebrew or Thai gives a letter that no shortcut has,
    also with ⌘. Then the place of the key counts, as it does in the menus of the Mac. A
    keyboard that gives Latin letters in other places, such as a French one, counts by its
    letters. */
function said({ key, code }: Pick<KeyPress, 'key' | 'code'>): string {
  const isOther = key.length === 1 && /\p{L}/u.test(key) && !/[a-z]/i.test(key.normalize('NFD'))
  return (isOther && placed.exec(code)?.[1]) || key
}

/** The letter that a key writes, as the shortcuts have it: `H`. For a part that hears a key by itself. */
export const letterOf = (press: Pick<KeyPress, 'key' | 'code'>): string => said(press).toUpperCase()

/** A number may need Shift. On French keyboards the same key without Shift writes a sign. */
export function tabDigit({ key, code, shiftKey }: Pick<KeyPress, 'key' | 'code' | 'shiftKey'>) {
  if (/^[1-9]$/.test(key)) return key
  return !shiftKey && key !== '+' && key !== '-' ? /^Digit([1-9])$/.exec(code)?.[1] : undefined
}

/** A key as the list writes it: `⌘K`. With Shift, a letter is another key. A sign such as `?`
    is what it is, because it needs Shift on some keyboards and not on others. On a Mac, ⇧⌘ with
    the key for `?` arrives as `/` in WebKit across layouts, so that reads as `⌘?` too. */
function written(press: KeyPress): string {
  const { metaKey, ctrlKey, altKey, shiftKey } = press
  // Option can turn a letter into a sign, even with Command held. A keyboard that still says the
  // letter counts by that.
  const raw = (altKey && !/^[a-z]$/i.test(press.key) && placed.exec(press.code)?.[1]) || said(press)
  const key = raw === '/' && metaKey && shiftKey ? '?' : raw
  const isSign = key.length === 1 && key !== ' ' && key.toLowerCase() === key.toUpperCase()
  const cap = caps[key] ?? (key.length === 1 ? key.toUpperCase() : key)
  return [ctrlKey && '⌃', altKey && '⌥', shiftKey && !isSign && '⇧', metaKey && '⌘', cap].filter(Boolean).join('')
}

/** What a key means there. Nothing if it isn't ours: then it has to go on to whoever it was
    meant for. If it `does` or `took` something, call `preventDefault`, or the letter is
    written into what opens. */
export function readKey(press: KeyPress, { where, isTyping, begun, now }: Situation): KeyRead {
  // Tab always goes on through the page, also right after G.
  if (press.key === 'Tab') return {}
  const counts = areas[where]
  const mayGo = !isTyping && counts.includes('anywhere')
  if (onlyHeld.has(press.key)) return mayGo ? { begun } : {}

  const key = written(press)
  // Held down, repeats of ⌘? must not fall through to the Mac’s Help menu and flicker the guide.
  if (press.repeat && bindings.some((one) => one.id === 'guide' && one.keys.includes(key))) return { took: true }
  if (mayGo && key === GO) return { begun: now }
  if (mayGo && begun !== undefined && now - begun <= LINGERS && !press.metaKey) {
    const place = bindings.find(({ area, keys }) => area === 'go' && keys.includes(key))
    if (place) return { does: place.id, took: true }
    // Only a letter or a sign is used up, and Esc, which takes the G back. An arrow, F5 or a
    // key with ⌃ or ⌥ was never meant as the second half, and does what it always does.
    const isLetter = press.key.length === 1 && press.key !== ' ' && !press.ctrlKey && !press.altKey
    if (isLetter || press.key === 'Escape') return { took: true }
  }
  const found = bindings.find(
    ({ area, keys }) => counts.includes(area) && keys.includes(key),
  )
  if (!found || (isTyping && !found.typing) || (press.repeat && !found.held)) return {}
  return { does: found.id }
}

/** Whether it is the key for this, for a part that hears it by itself: "Create issue" in
    `NewIssue`, or a card that is moved. Held down it is so only for what goes on then, or with
    `repeats`, for whoever swallows them. */
export function isKeyFor(id: Does, press: KeyPress, { repeats = false }: { repeats?: boolean } = {}): boolean {
  const key = written(press)
  return bindings.some((one) => one.id === id && one.keys.includes(key) && (repeats || !press.repeat || one.held === true))
}

/** `⌘K` as two caps, and `⇧⌘Enter` as three. */
const apart = (key: string) => {
  const [, held = '', cap = key] = /^([⌃⌥⇧⌘]*)(.+)$/u.exec(key) ?? []
  return [...(held.match(/./gu) ?? []), cap]
}

/** The caps at the end of a line of the list: first one way to do it, then the other. What is
    held for all of them stands there once: `⌥ ← ↑ ↓ →`. */
export function capsOfLine({ does }: Line<Does>): string[] {
  const most = Math.max(...does.map(({ keys }) => keys.length))
  const caps = Array.from({ length: most }, (_, i) => does.flatMap(({ keys }) => keys.slice(i, i + 1))).flat().map(apart)
  const held = caps[0]?.slice(0, -1) ?? []
  const isShared = caps.length > 1 && held.length > 0 && caps.every((some) => some.length === held.length + 1 && held.every((one, i) => some[i] === one))
  return isShared ? [...held, ...caps.flatMap((some) => some.slice(-1))] : caps.flat()
}

/** The caps for one thing to do, for the command menu and beside a button: `G` `W`. */
export function capsFor(id: Does): string[] {
  const { area, keys: [first] } = bindings.find((one) => one.id === id) ?? { keys: [] as const }
  if (first === undefined) return []
  return area === 'go' ? [GO, ...apart(first)] : apart(first)
}

/** The key that sends in a specific field. */
export type SendKey = 'command' | 'enter'

/** The value of "Send with" in Settings, General. `usual`: ⌘Enter in comments,
    replies, answers and verdict send-backs, Enter in rooms and chats. */
export type SendWith = 'usual' | SendKey

/** The key of "Send with" in Settings, General. */
export const SEND_WITH_PREF = 'send_with'

export const isSendWith = (value: unknown): value is SendWith => value === 'usual' || value === 'command' || value === 'enter'

/** As much of a DOM or React keyboard event as `sendsHere` looks at. */
export interface SendKeyEvent {
  key: string
  metaKey?: boolean
  ctrlKey?: boolean
  altKey?: boolean
  shiftKey?: boolean
  repeat?: boolean
  defaultPrevented?: boolean
  isDefaultPrevented?: () => boolean
  isComposing?: boolean
  keyCode?: number
  nativeEvent?: { isComposing?: boolean; keyCode?: number }
  target?: EventTarget | null
}

const NOT_TEXT_INPUT = new Set(['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit'])

function isTextBox(target: unknown): boolean {
  if (typeof target !== 'object' || target === null) return false
  if (typeof HTMLTextAreaElement !== 'undefined' && target instanceof HTMLTextAreaElement) return true
  if (typeof HTMLInputElement !== 'undefined' && target instanceof HTMLInputElement) return !NOT_TEXT_INPUT.has(target.type)
  if (typeof HTMLElement !== 'undefined' && target instanceof HTMLElement) return target.isContentEditable
  const node = target as { tagName?: unknown; type?: unknown; isContentEditable?: unknown; contentEditable?: unknown }
  const tag = typeof node.tagName === 'string' ? node.tagName.toUpperCase() : ''
  if (tag === 'TEXTAREA') return true
  if (tag === 'INPUT') return !NOT_TEXT_INPUT.has(typeof node.type === 'string' ? node.type.toLowerCase() : '')
  return node.isContentEditable === true || node.contentEditable === 'true' || node.contentEditable === 'plaintext-only'
}

function attrOf(target: unknown, name: string): string | null {
  if (typeof target !== 'object' || target === null) return null
  if ('getAttribute' in target && typeof target.getAttribute === 'function') {
    const value: unknown = (target as { getAttribute: (key: string) => unknown }).getAttribute(name)
    return typeof value === 'string' ? value : null
  }
  return null
}

function hasOpenSuggestions(target: unknown): boolean {
  if (attrOf(target, 'aria-expanded') === 'true') return true
  const active = attrOf(target, 'aria-activedescendant')
  if (active !== null && active !== '') return true
  const autocomplete = attrOf(target, 'aria-autocomplete')
  const controls = attrOf(target, 'aria-controls')
  return (autocomplete === 'list' || autocomplete === 'both') && controls !== null && controls !== ''
}

/** Whether this key belongs to sending here (so the caller should `preventDefault()` and, unless
    `event.repeat`, send). ⌘Enter always sends. A bare Enter sends only when `sendWith` is
    `'enter'`, only in the text box itself (never on a button beside it), never while an input
    method is putting a word together, and never while a list of suggestions hangs open at the
    caret. ⇧Enter and ⌥Enter always begin a new line. */
export function sendsHere(event: SendKeyEvent, sendWith: SendKey): boolean {
  if (event.key !== 'Enter') return false
  if (typeof Element !== 'undefined' && event.target instanceof Element && event.target.closest('.page-format, .page-diagram')) return false
  if (event.defaultPrevented === true || event.isDefaultPrevented?.() === true) return false
  if (isComposing(event)) return false
  if (event.shiftKey === true || event.altKey === true || event.ctrlKey === true) return false
  if (event.metaKey === true) return true
  if (sendWith !== 'enter') return false
  return isTextBox(event.target) && !hasOpenSuggestions(event.target)
}

/** The key cap shown on a Send button for the chosen send key. */
export const sendKeyCaps = (sendWith: SendKey): string => (sendWith === 'enter' ? 'Enter' : '⌘ Enter')

/** The small line under each send field, from one place so every field says the same. */
export const sendKeyHint = (sendWith: SendKey): string =>
  sendWith === 'enter' ? 'Enter sends. Press ⇧Enter for a new line.' : '⌘Enter sends.'
