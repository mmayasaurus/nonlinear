import { use, useLayoutEffect, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { hasChosenText } from '../../parts/chosen-text.ts'
import { isWrittenIn, restKeys, type Anchor, type ReturnTo } from '../../parts/hanging.ts'
import { activeRow } from '../../parts/actions/keys.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { IssueMenu } from '../issue/menu.tsx'
import { Around } from '../shell/around.ts'
import { addressOf } from '../shell/screen.ts'
import { SnoozeRow, toSnooze, type Snoozing } from '../yours/snoozed-row.tsx'
import { ChangeMenu } from './change-menu.tsx'
import { useAsked } from './claim-question.tsx'
import { toFlagged } from './edits.ts'
import { rowsFor } from './rows.ts'
import { TrashQuestion } from './trash-question.tsx'
import type { Known } from './view.ts'

export interface RowActions {
  onCopy?: ((ids: string[]) => void) | undefined
  onCopyBrief?: ((id: string) => void) | undefined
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
      onWake: (ids) => {
        note(ids)
        snoozing.onWake(ids)
      },
      onSnooze: (ids, op) => {
        note(ids)
        snoozing.onSnooze(ids, op)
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
  onOpen?: ((id: string, key?: string) => void) | undefined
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
  key: string | undefined
  href: string | undefined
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
    } else props.returnTo()?.focus({ preventScroll: true })
    if (x === undefined) element.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    const crossOffset = x === undefined ? 0 : x - element.getBoundingClientRect().left
    const { key, tabHref } = element.dataset
    setTarget({ id, ids, element, crossOffset, step: 'menu', key, href: tabHref })
    return true
  }
  const show = (event: MouseEvent<HTMLElement> | KeyboardEvent<HTMLElement>) => {
    // In Search the marked option has no DOM focus. Right-click in the field still edits text.
    const at = !props.line && 'key' in event && event.target instanceof Element ? activeRow(event.target) : event.target
    if (!(at instanceof Element) || !event.currentTarget.contains(at) || event.defaultPrevented) return
    if (isWrittenIn(at, '') || at.closest('a[href], [contenteditable], [data-dragging]')) return
    if (!at.closest('[data-issue]') || hasChosenText(at)) return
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

function RowMenu({ target, rows, line, returnTo, known, onOpen, onPreview, onCopy, onCopyBrief, onCopyBranch, onTrash, onMove, snoozing, snoozeKey = false, off, onClose, setNext }: RowMenuProps & {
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
    <SnoozeRow {...{ anchor, off, returnTo, rows, snoozing, onClose }} />
  )
  const awake = snoozing ? toSnooze(rows, snoozing) : []
  const canSnooze = snoozing !== undefined && awake.length > 0
  return (
    <IssueMenu
      id={id}
      row={{ ids, crossOffset, anchor, returnTo, onClose, snoozeKey, rows, known, caps: !!line, href: target.href,
        onOpen: onOpen && ((one) => { onOpen(one, target.key) }), onPreview, due: () => { setNext('due_on') }, estimate: () => { setNext('estimate') } }}
      off={off}
      history={single && around?.isBuilt('/issue/:issue/history') ? addressOf('/issue/:issue/history', { issue: id }) : null}
      isFlagged={toFlagged(rows, true).length === 0}
      onFlag={(on) => { change(toFlagged(rows, on), anchor) }}
      onSnooze={canSnooze ? () => { setNext('snooze') } : undefined}
      onWake={canSnooze && awake.every((one) => snoozing.of.has(one)) ? () => { snoozing.onWake(awake) } : undefined}
      onCopyMarkdown={onCopy && (() => { onCopy(ids) })}
      onCopyBrief={single && onCopyBrief ? () => { onCopyBrief(id) } : undefined}
      onCopyBranch={single && onCopyBranch ? () => { onCopyBranch(id) } : undefined}
      onMoveTeam={onMove && (() => { onMove(ids) })}
      asksTrash={asksTrash}
      onTrash={onTrash && (() => { if (asksTrash) setNext('trash'); else onTrash(ids) })}
    />
  )
}
