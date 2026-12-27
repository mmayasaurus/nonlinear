import { useRef, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react'
import type { Selection } from 'react-aria-components/GridList'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { Group } from './arrange.ts'
import type { RowsLook } from './row.tsx'

/** What the menu that a key opens changes. */
export type Changing = 'status' | 'priority' | 'labels' | 'project' | 'owners'

const keys: Record<string, Changing> = { s: 'status', p: 'priority', l: 'labels', a: 'owners' }

export interface RowsProps extends RowsLook {
  /** From `arrange`. */
  groups: readonly Group[]
  /** The issues that are chosen, by their IDs. Keep what `onChoose` gives as it is: it also
      knows where Shift and the arrow keys began. */
  chosen: ReadonlySet<string>
  onChoose: (ids: ReadonlySet<string>) => void
  onOpen: (id: string) => void
  /** S, P, L or A was pressed on a row. It has the focus, so the menu hangs on the `line` of
      `useLines`. */
  onChange?: ((what: Changing, row: IssueRow) => void) | undefined
}

const rowOf = (target: EventTarget) =>
  target instanceof Element ? target.closest<HTMLElement>('[data-issue]') : null

/** What a list and a board do alike: choosing several, opening one, and the keys. `around` is
    for what stands around the lists, `list` for each `GridList`. */
export function useRows({ groups, chosen, onChoose, onOpen, onChange }: RowsProps, isBoard = false) {
  /** Where Shift begins: the last one that was pressed or chosen. */
  const from = useRef<string | null>(null)
  const everything = () => groups.flatMap(({ rows }) => rows.map(({ id }) => id))
  const turn = (id: string) => {
    const now = new Set(chosen)
    if (!now.delete(id)) now.add(id)
    from.current = id
    onChoose(now)
  }
  /** All from there to here. On a board that is only within a column: from another one it is
      this card alone. */
  const upTo = (id: string) => {
    const all = groups.map(({ rows }) => rows.map((row) => row.id))
    const line = isBoard ? (all.find((column) => column.includes(id)) ?? []) : all.flat()
    const to = line.indexOf(id)
    const began = from.current === null ? -1 : line.indexOf(from.current)
    const start = began < 0 ? to : began
    onChoose(new Set([...chosen, ...line.slice(Math.min(start, to), Math.max(start, to) + 1)]))
    from.current = id
  }
  /** Shift and ⌘ choose, also as long as nothing is chosen. React Aria would open it then. */
  const isChoosing = (event: PointerEvent | MouseEvent) => {
    const row = rowOf(event.target)
    const isOnButton = event.target instanceof Element && event.target.closest('button') !== null
    return row && !isOnButton && event.button === 0 && (event.shiftKey || event.metaKey) ? row : null
  }
  return {
    around: {
      onPointerDownCapture: (event: PointerEvent) => {
        const row = isChoosing(event)
        const id = row?.dataset['issue']
        if (row && id !== undefined) {
          event.stopPropagation()
          row.focus()
          if (event.shiftKey) upTo(id)
          else turn(id)
        } else {
          from.current = rowOf(event.target)?.dataset['issue'] ?? from.current
        }
      },
      onClickCapture: (event: MouseEvent) => {
        if (isChoosing(event)) event.stopPropagation()
      },
      onKeyDown: (event: KeyboardEvent) => {
        const { target, key, metaKey, ctrlKey, altKey, currentTarget } = event
        // What is typed in something that hangs on a row comes here too, and so does what
        // is pressed on a button in it.
        if (!currentTarget.contains(target as Node) || metaKey || ctrlKey || altKey) return
        const at = rowOf(target)
        const id = at?.dataset['issue']
        if (!at || at !== target || id === undefined) return
        if (key.toLowerCase() === 'x') {
          event.preventDefault()
          turn(id)
          return
        }
        const what = keys[key.toLowerCase()]
        const row = groups.flatMap(({ rows }) => rows).find((one) => one.id === id)
        if (!what || !row || !onChange) return
        // Or the letter would be written into the line to search with.
        event.preventDefault()
        // It can have the focus and be out of sight, after somebody scrolled.
        at.scrollIntoView({ block: 'nearest', inline: 'nearest' })
        onChange(what, row)
      },
    },
    list: {
      selectionMode: 'multiple',
      selectedKeys: chosen as Set<string>,
      onSelectionChange: (now: Selection) => {
        // ⌘A means all that the view shows, also those in the other columns.
        onChoose(now === 'all' ? new Set(everything()) : (now as ReadonlySet<string>))
      },
      onAction: (key: string | number) => {
        onOpen(String(key))
      },
      // The letters are keys of ours.
      disallowTypeAhead: true,
    },
  } as const
}
