import { useRef, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import type { Anchor, ReturnTo } from '../../parts/hanging.ts'
import { Popup } from '../../parts/popup.tsx'
import { ID, TITLE, type ShownColumn } from './columns.ts'
import type { Sort } from './order.ts'

export interface HeadingMenuProps {
  column: ShownColumn
  /** Current rendered width of the column in pixels. */
  currentWidth: number
  minWidth: number
  maxWidth: number | undefined
  sort: Sort | undefined
  canMoveLeft: boolean
  canMoveRight: boolean
  anchor: Anchor
  returnTo: ReturnTo
  onSort: (by: string, isDown: boolean) => void
  onMove: (direction: 'left' | 'right') => void
  onWidth: (width: number) => void
  onResetWidth: () => void
  onHide: () => void
  onClose: () => void
}

const MOST_WIDTH = 1200

/** Menu anchored below a table column heading: sort, move left/right, set/reset pixel width, hide. */
export function HeadingMenu({
  column,
  currentWidth,
  minWidth,
  maxWidth,
  sort,
  canMoveLeft,
  canMoveRight,
  anchor,
  returnTo,
  onSort,
  onMove,
  onWidth,
  onResetWidth,
  onHide,
  onClose,
}: HeadingMenuProps) {
  const isPinned = column.id === ID || column.id === TITLE
  const isAsc = sort?.by === column.id && !sort.isDown
  const isDesc = sort?.by === column.id && sort.isDown
  const initial = String(Math.round(currentWidth))
  const [typed, setTyped] = useState(initial)
  const applied = useRef(initial)
  const box = useRef<HTMLDivElement>(null)

  const upper = Math.max(minWidth, Math.min(MOST_WIDTH, maxWidth ?? MOST_WIDTH))
  const applyWidth = () => {
    const clean = typed.trim()
    if (clean === applied.current || !/^\d+$/.test(clean)) return
    const next = Math.max(minWidth, Math.min(upper, Number(clean)))
    applied.current = String(next)
    setTyped(String(next))
    onWidth(next)
  }

  return (
    <Popup
      label={`Column ${column.name}`}
      anchor={anchor}
      isOpen
      side="bottom end"
      width={248}
      returnTo={returnTo}
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          applyWidth()
          onClose()
        }
      }}
    >
      <div
        ref={box}
        className="table-col-menu"
        onKeyDown={(event) => {
          if (event.target instanceof HTMLInputElement) return
          if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
          const buttons = [...(box.current?.querySelectorAll<HTMLButtonElement>('.table-col-group > .button:not([disabled])') ?? [])]
          if (buttons.length === 0) return
          event.preventDefault()
          const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
          const step = event.key === 'ArrowDown' ? 1 : -1
          const next = buttons[(index + step + buttons.length) % buttons.length]
          next?.focus()
        }}
      >
        <div className="table-col-group">
          <Button
            look="quiet"
            autoFocus={!isDesc}
            aria-pressed={isAsc}
            icon={<span className="table-col-turn" data-dir="up"><Icon name="chevron" size={14} /></span>}
            onPress={() => {
              onSort(column.id, false)
              onClose()
            }}
          >
            Sort low to high
          </Button>
          <Button
            look="quiet"
            autoFocus={isDesc}
            aria-pressed={isDesc}
            icon={<span className="table-col-turn" data-dir="down"><Icon name="chevron" size={14} /></span>}
            onPress={() => {
              onSort(column.id, true)
              onClose()
            }}
          >
            Sort high to low
          </Button>
        </div>
        {!isPinned && (
          <>
            <hr className="table-col-rule" />
            <div className="table-col-group">
              <Button
                look="quiet"
                isDisabled={!canMoveLeft}
                icon={<span className="table-col-turn" data-dir="left"><Icon name="chevron" size={14} /></span>}
                onPress={() => {
                  onMove('left')
                  onClose()
                }}
              >
                Move left
              </Button>
              <Button
                look="quiet"
                isDisabled={!canMoveRight}
                icon={<Icon name="chevron" size={14} />}
                onPress={() => {
                  onMove('right')
                  onClose()
                }}
              >
                Move right
              </Button>
            </div>
          </>
        )}
        <hr className="table-col-rule" />
        <div className="table-col-width">
          <span className="table-col-width-label" aria-hidden="true">Width</span>
          <div className="table-col-width-field">
            <Field
              label="Column width in pixels"
              hideLabel
              look="medium"
              inputMode="numeric"
              value={typed}
              onChange={setTyped}
              onBlur={applyWidth}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  applyWidth()
                  onClose()
                } else {
                  event.continuePropagation()
                }
              }}
            />
          </div>
          <span className="table-col-px" aria-hidden="true">px</span>
          <Button
            look="text"
            size="small"
            isDisabled={column.chosen === undefined}
            onPress={() => {
              onResetWidth()
              onClose()
            }}
          >
            Reset
          </Button>
        </div>
        {!isPinned && (
          <>
            <hr className="table-col-rule" />
            <div className="table-col-group">
              <Button
                look="quiet"
                icon="close"
                onPress={() => {
                  onHide()
                  onClose()
                }}
              >
                Hide column
              </Button>
            </div>
          </>
        )}
      </div>
    </Popup>
  )
}
