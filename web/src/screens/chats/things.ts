import type { IconName } from '../../icons/icons.ts'
import { capsFor } from '../../keys.ts'
import type { Command, CommandGroup } from '../command/commands.tsx'
import {
  closeTab, directly, dockAgain, fillPage, floatAt, inTabs, leaves, moveFloat, putAt, putAway, targetHere, targetsFor, whereItStands,
  type Box, type Change, type Room, type Side, type Target, type View,
} from './layout.ts'

// What can be done with a chat's place, as lines: "Arrange", the menu of a chat and the command
// menu all have them from here, with the same words. Dockview's own way to move something by the
// keyboard is in its paid edition, so these are the way.

export interface Around {
  view: View
  room: Room
  nameOf: (chat: number) => string
  /** Changes the page. `chat` is the one that it is about: where it stands then is said. */
  act: (chat: number, change: Change) => void
  /** The same for one that goes from the page, or is closed. */
  away: (chat: number, change: Change, isClosed: boolean) => void
  /** Gives the keyboard to a chat. */
  goTo: (chat: number) => void
  onOwnWindow: (chat: number) => void
  /** Why no window can be opened now. */
  off?: string | undefined
}

const ALONE = 'No other chat stands beside it'
const NO_ROOM = 'There is no room for that'
const ways: readonly { side: Side; words: string; by: Partial<Box> }[] = [
  { side: 'left', words: 'to the left', by: { left: -1 } },
  { side: 'right', words: 'to the right', by: { left: 1 } },
  { side: 'above', words: 'up', by: { top: -1 } },
  { side: 'below', words: 'down', by: { top: 1 } },
]

/** Where one begins to float: at the right, a little lower than the one before. */
export function floatsAt({ page }: View, room: Room): Box {
  const by = 24 * (page.floats.length % 5)
  return { width: 510, height: 480, left: room.width - 560 - by, top: 150 + by }
}

/** Fills the page, or goes back beside the others. */
export const fillOrBack = ({ page }: View, chat: number): Change => (page.fills === chat ? dockAgain(chat) : fillPage(chat))

export interface Things {
  /** One step to a side, or bigger and smaller for one that floats. */
  steps: Command[]
  /** Those of the menu of a chat. */
  stands: Command[]
  others: Command[]
  /** Every place that there is. */
  places: Command[]
  /** The chats of the tabs, each to stand beside this one. */
  beside: Command[]
}

export function thingsFor(chat: number, { view, room, nameOf, act, away, goTo, onOwnWindow, off }: Around): Things {
  const { page, rects } = view
  const docked = leaves(page.places)
  const isFloat = page.floats.some((one) => one.chat === chat)
  const fills = page.fills === chat
  const line = (key: string, words: string, icon: IconName, onDo: () => void, more: Partial<Command> = {}): Command =>
    ({ id: `${key} of chat ${String(chat)}`, words, icon, onDo, ...more })
  const to = (key: string, words: string, icon: IconName, target: Target | undefined, why: string) => {
    const reason = !target ? why : targetHere(view, chat, target, room).fits ? undefined : NO_ROOM
    return line(key, words, icon, () => { if (target) act(chat, putAt(chat, target)) }, { off: reason })
  }
  const steps = ways.map(({ side, words, by }) => {
    if (isFloat) {
      const far = { left: (by.left ?? 0) * room.width * 0.05, top: (by.top ?? 0) * room.height * 0.05 }
      return line(`move ${side}`, `Move this chat ${words}`, 'beside', () => { act(chat, moveFloat(chat, far, room)) })
    }
    const why = page.fills !== null ? 'Not while it fills the page' : docked.length < 2 ? ALONE : 'It is at the edge already'
    return to(`move ${side}`, `Move this chat ${words}`, 'beside', directly(view, chat, side), why)
  })
  const box = rects.get(chat)
  if (isFloat && box) {
    for (const [key, words, by] of [['bigger', 'Make this chat bigger', 0.1], ['smaller', 'Make this chat smaller', -0.1]] as const) {
      steps.push(line(key, words, 'fills', () => { act(chat, moveFloat(chat, { width: box.width * by, height: box.height * by }, room)) }))
    }
  }
  const back = line('back', 'Put it back beside the others', 'beside', () => { act(chat, dockAgain(chat)) })
  const fill = line('fill', 'Fill the page', 'fills', () => { act(chat, fillPage(chat)) }, {
    caps: capsFor('fill-page'), off: rects.size < 2 ? 'It fills the page already' : undefined,
  })
  const stands = [
    ...(isFloat || fills ? [back] : [line('float', 'Float over the others', 'float', () => { act(chat, floatAt(chat, floatsAt(view, room))) }, { off: docked.length < 2 ? ALONE : undefined })]),
    ...(fills ? [] : [fill]),
    line('window', 'Open in a window of its own', 'window', () => { onOwnWindow(chat) }, { off }),
  ]
  const all = [...rects.keys()]
  const next = all[(all.indexOf(chat) + 1) % all.length]
  return {
    steps, stands,
    others: [
      line('next', 'Next chat', 'chevron', () => { if (next !== undefined) goTo(next) }, { off: all.length < 2 ? 'It is the only one here' : undefined }),
      line('put away', 'Put it away, it stays in the tabs', 'away', () => { away(chat, putAway(chat), false) }),
      line('close', 'Close its tab', 'close', () => { away(chat, closeTab(chat), true) }),
    ],
    places: isFloat || page.fills !== null ? [] : targetsFor(view, chat, room).map((target) =>
      to(`place ${target.side} ${target.of.join()}`, whereItStands(target, nameOf), 'beside', target, ALONE)),
    beside: inTabs(view).map((other) => {
      const near = { side: 'right', of: [chat] } as const
      const isIn = !isFloat && page.fills === null && targetHere(view, other, near, room).fits
      return {
        id: `beside chat ${String(chat)} chat ${String(other)}`, words: nameOf(other), icon: 'beside' as const, off: isIn ? undefined : NO_ROOM,
        onDo: () => { act(other, putAt(other, near)) },
      }
    }),
  }
}

/** All of it for the command menu. There each line says the whole thing, because it is found by
    what somebody types. */
export function onChat(chat: number, around: Around): CommandGroup {
  const { steps, stands, others, places, beside } = thingsFor(chat, around)
  const name = around.nameOf(chat)
  return {
    title: name,
    commands: [
      ...steps, ...stands, ...others,
      ...places.map((one) => ({ ...one, words: `Move this chat ${one.words.slice(0, 1).toLowerCase()}${one.words.slice(1)}` })),
      ...beside.map((one) => ({ ...one, words: `Put ${one.words} beside this chat` })),
    ],
  }
}
