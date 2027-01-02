import { useEffect, useRef, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react'
import type { Selection } from 'react-aria-components/GridList'
import { isKeyFor, letterOf } from '../../keys.ts'
import { lettersAreShortcuts } from '../../parts/lines.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { scaleOf } from '../estimates/scale.ts'
import { toSnooze } from '../yours/snoozed-row.tsx'
import type { Group } from './arrange.ts'
import { wayOf } from './carry.ts'
import type { RowsLook } from './row.tsx'

/** What the menu that a key opens changes. */
export type Changing = 'status' | 'priority' | 'labels' | 'cycle' | 'estimate' | 'project' | 'milestone' | 'owners' | 'starts_on' | 'due_on'
/** What a key on a row opens. */
export type RowKey = Changing | 'snooze'

/** A menu or a question keeps the numbers it opened for, even if the list moves.
    If one has gone, there is no longer an answer for the whole selection. */
export function rowsFor(rows: readonly IssueRow[], ids: readonly string[]): IssueRow[] | null {
  if (ids.length === 0) return []
  const byId = new Map(rows.map((row) => [row.id, row]))
  const found = ids.flatMap((id) => byId.get(id) ?? [])
  return found.length === ids.length ? found : null
}

const keys: Record<string, Changing> = { s: 'status', p: 'priority', l: 'labels', a: 'owners' }

export interface RowsProps extends RowsLook {
  /** From `arrange`. */
  groups: readonly Group[]
  /** The issues that are chosen, by their IDs. */
  chosen: ReadonlySet<string>
  onChoose?: (ids: ReadonlySet<string>) => void
  onOpen: (id: string) => void
  /** S, P, L or A was pressed on a row, or H where issues can be put away. It has the focus, so the menu hangs on the `line` of
      `useLines`. */
  onChange?: ((what: RowKey, row: IssueRow) => void) | undefined
  /** The keys of the look at an issue, from `useLooking`. It says whether one was for that. */
  onLookKey?: ((event: KeyboardEvent<HTMLElement>) => boolean) | undefined
}

const rowOf = (target: EventTarget) =>
  target instanceof Element ? target.closest<HTMLElement>('[data-issue]') : null

/** Whether a key was pressed on the row itself, or on a cell of it in a table, and not in
    something that stands or hangs there. */
const isOnIt = (row: HTMLElement | null, target: EventTarget) =>
  row !== null && (row === target || (target instanceof Element && target.matches('[role=gridcell][data-key], [role=rowheader][data-key]') && row.contains(target)))

/** What a list and a board do alike: choosing several, opening one, and the keys. `around` is
    for what stands around the lists, `list` for each `GridList`. */
export function useRows({ known, groups, chosen, onChoose, onOpen, onChange, onLookKey, snoozing, off }: RowsProps, isBoard = false,
  folding?: { lines: readonly (Group | IssueRow)[]; focusOn: (id: string) => void },
) {
  /** What Shift and the arrow keys have chosen so far, from where to where. It goes on only
      from there. */
  const span = useRef<{ from: string; to: string } | null>(null)
  /** All were let go, by Esc for example. The next one that is pressed is the first one then,
      wherever the focus is. */
  const isAnew = useRef(false)
  const hadSome = useRef(false)
  useEffect(() => {
    if (hadSome.current && chosen.size === 0) isAnew.current = true
    hadSome.current = chosen.size > 0
  }, [chosen])
  const everything = () => groups.flatMap(({ rows }) => rows.map(({ id }) => id))
  const turn = (id: string) => {
    const now = new Set(chosen)
    if (!now.delete(id)) now.add(id)
    onChoose?.(now)
  }
  /** All that stand between two, both with them. On a board that is only within a column: from
      another one it is the second one alone. */
  const between = (from: string | undefined, to: string) => {
    const all = groups.map(({ rows }) => rows.map((row) => row.id))
    const line = isBoard ? (all.find((column) => column.includes(to)) ?? []) : all.flat()
    const [began, end] = [from === undefined ? -1 : line.indexOf(from), line.indexOf(to)]
    return began < 0 ? [to] : line.slice(Math.min(began, end), Math.max(began, end) + 1)
  }
  /** Shift and an arrow choose both rows. J and K follow the same issues without choosing.
      Plain arrows can also stop at a heading. */
  const byKey = (event: KeyboardEvent): ReadonlySet<string> | null => {
    const { target, key, shiftKey, metaKey, ctrlKey, altKey } = event
    if (metaKey || ctrlKey || altKey) return null
    const letter = folding && key.length === 1 && !shiftKey
    const down = letter ? isKeyFor('down', event.nativeEvent) : shiftKey && key === 'ArrowDown'
    const up = letter ? isKeyFor('up', event.nativeEvent) : shiftKey && key === 'ArrowUp'
    if (!down && !up) return null
    const id = isOnIt(rowOf(target), target) ? rowOf(target)?.dataset['issue'] : undefined
    const step = down ? 1 : -1
    let next: string | undefined
    if (folding && target instanceof HTMLElement) {
      const at = folding.lines.findIndex((line) => line.id === target.dataset['key'])
      if (at < 0) return null
      event.preventDefault()
      event.stopPropagation()
      let i = at + step
      let line = folding.lines[i]
      while (line && 'of' in line) {
        i += step
        line = folding.lines[i]
      }
      next = line?.id
      if (next === undefined) return null
      folding.focusOn(next)
      if (letter) return null
      if (id === undefined) {
        span.current = { from: next, to: next }
        return new Set([...chosen, next])
      }
    } else {
      const rows = groups.map((group) => group.rows.map((row) => row.id))
      const line = isBoard ? rows.find((column) => id !== undefined && column.includes(id)) : rows.flat()
      next = id === undefined ? undefined : line?.[line.indexOf(id) + step]
    }
    if (id === undefined || next === undefined) return null
    const before = span.current?.to === id && chosen.has(id) ? span.current : { from: id, to: id }
    const now = new Set(chosen)
    for (const one of between(before.from, before.to)) now.delete(one)
    for (const one of between(before.from, next)) now.add(one)
    span.current = { from: before.from, to: next }
    return now
  }
  /** Until the next key or press, what React Aria would choose doesn't count. */
  const isArrowed = useRef(false)
  /** Shift and ⌘ choose, also as long as nothing is chosen. React Aria would open it then. */
  const isChoosing = (event: PointerEvent | MouseEvent) => {
    const row = rowOf(event.target)
    const isOnButton = event.target instanceof Element && event.target.closest('button') !== null
    return onChoose && row && !isOnButton && event.button === 0 && (event.shiftKey || event.metaKey) ? row : null
  }
  return {
    around: {
      onPointerDownCapture: (event: PointerEvent) => {
        const row = isChoosing(event)
        const id = row?.dataset['issue']
        if (row && id !== undefined) {
          event.stopPropagation()
          // Shift begins at the row that has the focus.
          const from = isAnew.current ? undefined : rowOf(document.activeElement ?? event.target)?.dataset['issue']
          row.focus()
          if (event.shiftKey) onChoose?.(new Set([...chosen, ...between(from, id)]))
          else turn(id)
        }
        isAnew.current = false
        isArrowed.current = false
      },
      onClickCapture: (event: MouseEvent) => {
        if (isChoosing(event)) event.stopPropagation()
      },
      /** Before React Aria. */
      onKeyDownCapture: (event: KeyboardEvent<HTMLElement>) => {
        // By itself a list of React Aria chooses a line with Space.
        if (onLookKey?.(event)) return
        const at = rowOf(event.target)
        // It moves a card. Where none can be moved it does nothing, and doesn't go along the lines.
        if (at === event.target && wayOf(event)) {
          event.preventDefault()
          event.stopPropagation()
          return
        }
        // React Aria sends an arrow key once more, to what is around the row.
        if (isOnIt(at, event.target) || (folding && event.target instanceof Element && event.target.matches('.issue-group'))) {
          const now = onChoose ? byKey(event) : null
          isArrowed.current = now !== null
          if (now) onChoose?.(now)
        }
        if (!['Escape', 'Shift', 'Meta', 'Control', 'Alt'].includes(event.key)) isAnew.current = false
        // While something is chosen, Enter does nothing there by itself. X chooses.
        if (!at || event.key !== 'Enter' || at !== event.target || chosen.size === 0 || event.metaKey || event.ctrlKey || event.altKey) return
        event.preventDefault()
        event.stopPropagation()
        const id = at.dataset['issue']
        if (id !== undefined) onOpen(id)
      },
      onKeyDown: (event: KeyboardEvent) => {
        const { target, key, metaKey, ctrlKey, altKey } = event
        if (metaKey || ctrlKey || altKey) return
        // What is typed in something that hangs on a row comes here too. Only what is pressed
        // on the row itself counts. The buttons in it keep their letters to themselves.
        const at = rowOf(target)
        const id = at?.dataset['issue']
        if (!at || !isOnIt(at, target) || id === undefined) return
        if (onChoose && key.toLowerCase() === 'x') {
          event.preventDefault()
          turn(id)
          return
        }
        const all = groups.flatMap(({ rows }) => rows)
        const row = all.find((one) => one.id === id)
        const isSnooze = letterOf(event) === 'H' && snoozing
        const cycle = isKeyFor('cycle', event.nativeEvent) && known.teams.some((team) => team.prefix === row?.team && team.cycles)
        const estimate = isKeyFor('estimate', event.nativeEvent) && scaleOf(known, row?.team) !== undefined
        const what = cycle ? 'cycle' : estimate ? 'estimate' : isSnooze ? 'snooze' : keys[key.toLowerCase()]
        // While some are chosen, the key is for those. A finished one can't be put away, nor one that is
        // on its way, and nothing while the server is away.
        // A menu that opens and closes at once would take the next key with it.
        if (!what || !row || !onChange || (isSnooze && (off !== undefined || toSnooze(chosen.size > 0 ? all.filter((one) => chosen.has(one.id)) : [row], snoozing).length === 0))) return
        // Or the letter would be written into the line to search with.
        event.preventDefault()
        // It can have the focus and be out of sight, after somebody scrolled.
        at.scrollIntoView({ block: 'nearest', inline: 'nearest' })
        onChange(what, row)
      },
    },
    list: {
      selectionMode: onChoose ? 'multiple' : 'none',
      selectedKeys: chosen as Set<string>,
      onSelectionChange: (now: Selection) => {
        if (isArrowed.current) return
        // ⌘A means all that the view shows, also those in the other columns.
        onChoose?.(now === 'all' ? new Set(everything()) : (now as ReadonlySet<string>))
      },
      onAction: (key: string | number) => {
        onOpen(String(key))
      },
      ...lettersAreShortcuts,
    },
  } as const
}
