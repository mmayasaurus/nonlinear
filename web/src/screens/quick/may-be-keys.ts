import { keyGroups, taken } from '../../keys.ts'

// Which keys may open the small window from any app.

/** Keys that somebody pressed together. */
export interface PressedKeys {
  /** As they stand on the page, one cap each: `⇧` `⌥` `⌘` `N`. */
  caps: readonly string[]
  /** The last one by its place on the keyboard, as the browser calls it: `KeyN`. With ⌥ held, the
      letter itself isn't told: ⌥N is `˜`. */
  code: string
  /** Somebody types with it. */
  isLetter: boolean
}

/** `fine`: the Mac can be asked for them. `voiceover`: only if somebody says so. The others never. */
export type KeysAnswer = 'fine' | 'voiceover' | 'missing' | 'sound' | 'taken'

type Press = Pick<KeyboardEvent, 'key' | 'code' | 'shiftKey' | 'ctrlKey' | 'altKey' | 'metaKey'>

const names: Readonly<Record<string, string>> = {
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Space', Escape: 'Esc', Enter: 'Enter', NumpadEnter: 'Enter', Tab: 'Tab',
  Backspace: '⌫', Delete: '⌦', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: '’',
  Comma: ',', Period: '.', Slash: '/', Backquote: '`',
  MediaPlayPause: '⏯', MediaTrackNext: '⏭', MediaTrackPrevious: '⏮', MediaStop: '⏹', AudioVolumeUp: 'Louder', AudioVolumeDown: 'Quieter', AudioVolumeMute: 'Sound off',
}
const onlyHeld = /^(?:Shift|Control|Alt|Meta|OS|CapsLock|Fn)/
const forSound = /^(?:Media|Audio|LaunchMedia)/

/** Which are held now, in the order of the page. */
export const heldKeys = ({ shiftKey, ctrlKey, altKey, metaKey }: Press): string[] =>
  [shiftKey && '⇧', ctrlKey && '⌃', altKey && '⌥', metaKey && '⌘'].filter((one) => one !== false)

/** What was pressed. `null` as long as only ⌘, ⌥, ⌃ or ⇧ are held. */
export function readKeys(press: Press): PressedKeys | null {
  const { key, altKey } = press
  // A key for sound has no place on some keyboards.
  const code = press.code || key
  if (onlyHeld.test(key) || onlyHeld.test(code)) return null
  const placed = /^(?:Key([A-Z])|(?:Digit|Numpad)(\d))$/.exec(code)
  // With ⌥ the page gets a sign and not the letter. Then only the place of the key is known.
  const letter = placed?.[1] === undefined ? undefined : !altKey && /^[a-z]$/i.test(key) ? key.toUpperCase() : placed[1]
  const last = letter ?? placed?.[2] ?? names[code] ?? (key.length === 1 ? key.toUpperCase() : code)
  return { caps: [...heldKeys(press), last], code, isLetter: placed !== null || key.length === 1 }
}

export const sameKeys = (one: PressedKeys, other: PressedKeys) =>
  one.code === other.code && one.caps.slice(0, -1).join('') === other.caps.slice(0, -1).join('')

/** In any order of its signs, `⌥⌘H` is the same as `⌘⌥H`. */
const sorted = (keys: string) => {
  const [, held = '', last = ''] = /^([⇧⌃⌥⌘]*)(.*)$/u.exec(keys) ?? []
  return ['⇧', '⌃', '⌥', '⌘'].filter((one) => held.includes(one)).join('') + last
}

/** From Apple's list of the shortcuts of a Mac, support.apple.com/102650. Whoever took one of
    these for the small window would lose it in every app. */
const ofTheMac = [
  // Everywhere.
  '⌘T', '⌘W', '⌘Z', '⌘A', '⌘B', '⌘D', '⌘E', '⌘I', '⌘J', '⌘K', '⌘U', '⌘Y', '⌘1', '⌘2', '⌘3', '⌘4', '⌘5', '⌘6', '⌘7', '⌘8', '⌘9', '⌘/', '⌘;', '⌘=', '⌘⌫', '⌘↑', '⌘↓', '⌘←', '⌘→',
  '⇧⌘3', '⇧⌘4', '⇧⌘5', '⇧⌘6', '⇧⌘Space', '⇧⌘C', '⇧⌘D', '⇧⌘F', '⇧⌘G', '⇧⌘H', '⇧⌘I', '⇧⌘K', '⇧⌘N', '⇧⌘O', '⇧⌘P', '⇧⌘Q', '⇧⌘R', '⇧⌘S', '⇧⌘T', '⇧⌘U',
  '⇧⌘;', '⇧⌘[', '⇧⌘]', '⇧⌘\\', '⇧⌘-', '⇧⌘=', '⇧⌘/', '⇧⌘`', '⇧⌘⌫', '⇧⌘↑', '⇧⌘↓', '⇧⌘←', '⇧⌘→',
  '⌥⌘C', '⌥⌘D', '⌥⌘F', '⌥⌘I', '⌥⌘L', '⌥⌘M', '⌥⌘N', '⌥⌘P', '⌥⌘S', '⌥⌘T', '⌥⌘V', '⌥⌘W', '⌥⌘Y', '⌥⌘Esc', '⌥⌘Space', '⌥⌘`', '⌥⌘F5',
  '⇧⌥⌘Q', '⇧⌥⌘V', '⇧⌥⌘⌫',
  '⌃⌘A', '⌃⌘D', '⌃⌘N', '⌃⌘Q', '⌃⌘T', '⌃⌘↑', '⇧⌃⌘T',
  // Where somebody writes, and to move between windows.
  '⌃A', '⌃B', '⌃D', '⌃E', '⌃F', '⌃H', '⌃K', '⌃L', '⌃N', '⌃O', '⌃P', '⌃T', '⌃Y', '⌃Space', '⌃Tab', '⇧⌃Tab', '⌃↑', '⌃↓', '⌃←', '⌃→',
  '⌃F2', '⌃F3', '⌃F4', '⌃F5', '⌃F6', '⇧⌃F6', '⌃F7', '⌃F8',
]
const ours = keyGroups.flatMap(({ lines }) => lines.flatMap(({ does }) => does.flatMap(({ keys }) => keys)))
const allTaken = new Set([...ofTheMac, ...taken, ...ours].map(sorted))

/** What Nonlinear says to these keys, before it asks the Mac for them. */
export function answerTo({ caps, code }: PressedKeys): KeysAnswer {
  if (forSound.test(code)) return 'sound'
  if (!caps.includes('⌘') && !caps.includes('⌃')) return 'missing'
  // VoiceOver takes both together with every other key.
  if (caps.includes('⌃') && caps.includes('⌥')) return 'voiceover'
  return allTaken.has(sorted(caps.join(''))) ? 'taken' : 'fine'
}

const said: Readonly<Record<string, string>> = {
  '⇧': 'Shift', '⌃': 'Control', '⌥': 'Option', '⌘': 'Command', '↑': 'Up', '↓': 'Down', '←': 'Left', '→': 'Right', '⌫': 'Delete', '⌦': 'Delete forward', Esc: 'Escape',
  '⏯': 'Play or pause', '⏭': 'Next track', '⏮': 'Track before', '⏹': 'Stop',
}
/** As VoiceOver says them. */
export const saidKeys = (caps: readonly string[]) => caps.map((cap) => said[cap] ?? cap).join(', ')
