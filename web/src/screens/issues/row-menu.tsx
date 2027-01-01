import { use, useLayoutEffect, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { capsFor } from '../../keys.ts'
import { isWrittenIn, restKeys, type Anchor, type ReturnTo } from '../../parts/hanging.ts'
import { Keys } from '../../parts/keys.tsx'
import { MenuItem, MenuRule, MenuSection } from '../../parts/menu.tsx'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { scaleOf } from '../estimates/scale.ts'
import { IssueMenu } from '../issue/menu.tsx'
import { Around } from '../shell/around.ts'
import { addressOf } from '../shell/screen.ts'
import { SnoozeRow, type Snoozing } from '../yours/snoozed-row.tsx'
import { ChangeMenu, rowChanges } from './change-menu.tsx'
import { useAsked } from './claim-question.tsx'
import { toFlagged } from './edits.ts'
import { rowsFor } from './rows.ts'
import { TrashQuestion } from './trash-question.tsx'
import type { Known } from './view.ts'

export interface RowActions {
  onCopy?: ((ids: string[]) => void) | undefined
  onCopyBranch?: ((id: string) => void) | undefined
  onTrash?: ((ids: string[]) => void) | undefined
  onMove?: ((ids: string[]) => void) | undefined
}

/** As with a key or the bar for several, the list knows who made an issue go away. */
export function leavingHere({ onTrash, snoozing }: Pick<RowMenuProps, 'onTrash' | 'snoozing'>, note: (ids: readonly string[]) => void) {
  return {
    onTrash: onTrash && ((ids: string[]) => {
      note(ids)
      onTrash(ids)
    }),
    snoozing: snoozing && {
      ...snoozing,
      onWake: (id) => {
        note([id])
        snoozing.onWake(id)
      },
      onSnooze: (id, op) => {
        note([id])
        snoozing.onSnooze(id, op)
      },
    } satisfies Snoozing,
  }
}

interface RowMenuProps extends RowActions {
  shown: readonly IssueRow[]
  picked?: readonly IssueRow[]
  known: Known
  off?: string | undefined
  line?: Anchor
  returnTo: ReturnTo
  onOpen?: ((id: string) => void) | undefined
  onPreview?: ((id: string) => void) | undefined
  snoozing?: Snoozing | undefined
  snoozeKey?: boolean
  isDragging?: boolean
}

type Step = 'menu' | 'due_on' | 'estimate' | 'snooze' | 'trash'

interface Target {
  step: Step
  id: string
  ids: string[]
  element: HTMLElement
  crossOffset: number
}

/** One menu beside the list. Keep the IDs it opened for, never the positions in the
    list or an old copy of the issues. A selection that shrinks isn't the same action. */
export function useRowMenu(props: RowMenuProps) {
  const { shown, picked = [], isDragging } = props
  const [opened, setTarget] = useState<Target | 'gone' | null>(null)
  const target = opened === 'gone' ? null : opened
  const open = (at: Element, x?: number) => {
    const element = at.closest<HTMLElement>('[data-issue]')
    const id = element?.dataset['issue']
    if (!element || !id || isDragging || element.querySelector('[data-held], .table-inside[data-open]') || !shown.some((row) => row.id === id)) return false
    const ids = picked.length > 1 && picked.some((row) => row.id === id) ? picked.map((row) => row.id) : [id]
    // Remember the line for Esc and Space. A table gives the focus back to its cell.
    // Search has a virtual focus and keeps the real one in its field.
    if (props.line) {
      const cell = at.closest<HTMLElement>('[role=gridcell][data-key], [role=rowheader][data-key]')
      ;(cell ?? element).focus({ preventScroll: true })
    }
    if (x === undefined) element.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    const crossOffset = x === undefined ? 0 : x - element.getBoundingClientRect().left
    setTarget({ id, ids, element, crossOffset, step: 'menu' })
    return true
  }
  const show = (event: MouseEvent<HTMLElement> | KeyboardEvent<HTMLElement>) => {
    let at = event.target
    // In Search the marked option has no DOM focus. Right-click in the field still edits text.
    if (!props.line && 'key' in event && at instanceof HTMLInputElement && at.selectionStart === at.selectionEnd) {
      at = document.getElementById(at.getAttribute('aria-activedescendant') ?? '') ?? at
    }
    if (!(at instanceof Element) || !event.currentTarget.contains(at) || event.defaultPrevented) return
    if (isWrittenIn(at, '') || at.closest('a[href], [contenteditable], [data-dragging]')) return
    const selection = window.getSelection()
    if (selection && !selection.isCollapsed && selection.containsNode(at, true)) return
    if (!open(at, 'clientX' in event && event.button === 2 ? event.clientX : undefined)) return
    event.preventDefault()
    event.stopPropagation()
  }
  const events = {
    onContextMenuCapture: show,
    onKeyDownCapture: (event: KeyboardEvent<HTMLElement>) => {
      if (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) show(event)
    },
  }
  const onMore = (button: Element) => {
    const { left, width } = button.getBoundingClientRect()
    open(button, left + width / 2)
  }
  const rows = target && rowsFor(target.ids.length > 1 ? picked : shown, target.ids)
  if (target && !rows) setTarget('gone')
  useLayoutEffect(() => {
    if (opened === 'gone') restKeys()
  }, [opened])
  return {
    events, onMore,
    menu: target && rows && (
      <RowMenu {...props} target={target} rows={rows} setNext={(step) => { setTarget({ ...target, step }) }} onClose={() => { setTarget((now) => now === target ? null : now) }} />
    ),
  }
}

function RowMenu({ target, rows, line, returnTo, known, onOpen, onPreview, onCopy, onCopyBranch, onTrash, onMove, snoozing, snoozeKey = false, off, onClose, setNext }: RowMenuProps & {
  target: Target
  setNext: (step: Step) => void
  rows: readonly IssueRow[]
  onClose: () => void
}) {
  const { id, ids, crossOffset, element } = target
  const change = useAsked()
  const around = use(Around)
  const next = target.step
  const anchor = line ?? { current: element }
  const [first] = rows
  if (!first) return null
  const single = rows.length === 1
  const asksTrash = !single || first.claim !== null
  const hung = { anchor, known, off, returnTo }
  if (next === 'trash' && onTrash) return <TrashQuestion {...hung} rows={rows} isOpen onClose={onClose} onYes={() => { onTrash(ids) }} />
  if (next === 'due_on' || next === 'estimate') return <ChangeMenu {...hung} rows={rows} what={next} isOpen onOpenChange={onClose} />
  if (next === 'snooze' && snoozing) return (
    <SnoozeRow {...hung} row={first} snoozing={snoozing} onSnooze={(op) => { snoozing.onSnooze(id, op) }} onClose={onClose} />
  )
  const canSnooze = single && snoozing && !snoozing.going.has(id) && first.finished_at === null
  const title = single ? id : `${String(rows.length)} selected`
  return (
    <IssueMenu
      id={id}
      row={{ ids, crossOffset, anchor, returnTo, onClose, snoozeKey }}
      off={off}
      history={single && around?.isBuilt('/issue/:issue/history') ? addressOf('/issue/:issue/history', { issue: id }) : null}
      isFlagged={toFlagged(rows, true).length === 0}
      onFlag={(on) => { change(toFlagged(rows, on), anchor) }}
      onSnooze={canSnooze ? () => { setNext('snooze') } : undefined}
      onWake={canSnooze && snoozing.of.has(id) ? () => { snoozing.onWake(id) } : undefined}
      onCopyMarkdown={onCopy && (() => { onCopy(ids) })}
      onCopyBranch={single && onCopyBranch ? () => { onCopyBranch(id) } : undefined}
      onMoveTeam={onMove && (() => { onMove(ids) })}
      asksTrash={asksTrash}
      onTrash={onTrash && (() => { if (asksTrash) setNext('trash'); else onTrash(ids) })}
    >
      <MenuSection title={title}>
        {single && onOpen && <MenuItem icon="todo" right={<Keys press={capsFor('open')} silent />} onAction={() => { onOpen(id) }}>Open</MenuItem>}
        {single && onPreview && <MenuItem icon="window" right={<Keys press={capsFor('look')} silent />} onAction={() => { onPreview(id) }}>Preview issue</MenuItem>}
        {rowChanges(rows, known, 'menu').map(({ what, name, icon, caps }) => (
          <ChangeMenu key={what} {...hung} rows={rows} what={what} submenu={{ name, icon, ...(line && caps && { caps }) }} />
        ))}
        <MenuItem icon="calendar" off={off} onAction={() => { setNext('due_on') }}>Due date…</MenuItem>
        {scaleOf(known, first.team) && rows.every(({ team }) => team === first.team) && (
          <MenuItem icon="number" off={off} right={line && <Keys press={capsFor('estimate')} silent />} onAction={() => { setNext('estimate') }}>Estimate…</MenuItem>
        )}
      </MenuSection>
      <MenuRule />
    </IssueMenu>
  )
}
