import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react'
import { Button as Pressed } from 'react-aria-components/Button'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { ListLayout, Virtualizer } from 'react-aria-components/Virtualizer'
import { IconButton } from '../../parts/button.tsx'
import type { Group } from './arrange.ts'
import { finishes } from './flags.ts'
import { GroupHead } from './list.tsx'
import { CardInside, Look } from './row.tsx'
import { useRows, type RowsProps } from './rows.ts'
import { groupHead, issues, rowSaid } from './words.tsx'
import './issues.css'

/** Less than this, in pixels, and only the columns where the work is are open. */
const NARROW = 1000

/** The issues of a view as cards in columns. What is finished is folded to a narrow strip
    until somebody presses it. Each column scrolls by itself and draws only what is in sight. */
export function IssueBoard(props: RowsProps) {
  const { groups, chosen } = props
  const { around, list } = useRows(props, true)
  const board = useRef<HTMLDivElement>(null)
  const isNarrow = useNarrow(board)
  const keep = useFocusKept(board, groups)
  /** What somebody opened or folded. The others are as usual. */
  const [turned, setTurned] = useState<ReadonlyMap<string, boolean>>(new Map())
  const isOpen = ({ id, of }: Group) =>
    turned.get(id) ?? !(of.by === 'status' && (finishes(of.kind) || (isNarrow && of.kind === 'needs_check')))
  return (
    <Look value={{ ...props, isChoosing: chosen.size > 0 }}>
      <div
        className="issue-board"
        data-narrow={isNarrow || undefined}
        ref={board}
        {...around}
        {...keep}
        onKeyDown={(event) => {
          if (!toNextColumn(event)) around.onKeyDown(event)
        }}
      >
        {groups.map((group) => (
          <Column
            key={group.id}
            group={group}
            props={props}
            list={list}
            isOpen={isOpen(group)}
            canFold={!isOpen({ ...group, rows: [] }) || turned.has(group.id)}
            onTurn={(now) => {
              setTurned(new Map(turned).set(group.id, now))
            }}
          />
        ))}
      </div>
    </Look>
  )
}

interface ColumnProps {
  group: Group
  props: RowsProps
  list: ReturnType<typeof useRows>['list']
  isOpen: boolean
  /** It is folded as long as nobody opens it. */
  canFold: boolean
  onTurn: (isOpen: boolean) => void
}

function Column({ group, props: { known, today, chosen }, list, isOpen, canFold, onTurn }: ColumnProps) {
  const name = groupHead(group.of, known).title
  const said = `${name}, ${issues(group.rows.length)}`
  if (!isOpen) {
    return (
      <Pressed
        className="issue-strip"
        aria-expanded={false}
        onPress={() => {
          onTurn(true)
        }}
      >
        <GroupHead group={group} known={known} />
      </Pressed>
    )
  }
  return (
    <section className="issue-column" aria-label={said} data-column={group.id}>
      <h2 className="issue-column-head">
        <GroupHead group={group} known={known} />
        {canFold && (
          <IconButton
            icon="chevron"
            label={`Fold ${name}`}
            size={26}
            iconSize={13}
            onPress={() => {
              onTurn(false)
            }}
          />
        )}
      </h2>
      <Virtualizer layout={ListLayout} layoutOptions={{ estimatedRowSize: 118, gap: 9 }} shouldObserveItemSize>
        {/* Dragging comes here: `dragAndDropHooks`, from React Aria's `useDragAndDrop`, one for
            each column. `group.of.statuses` says which status a card gets in it. */}
        <GridList
          aria-label={name}
          className="issue-cards"
          data-choosing={chosen.size > 0 || undefined}
          items={group.rows}
          dependencies={[known, today]}
          // So that the arrow keys to the left and right are free for the next column.
          keyboardNavigationBehavior="tab"
          {...list}
        >
          {(row) => (
            <GridListItem
              id={row.id}
              textValue={rowSaid(row, known, today)}
              className="issue-card"
              data-issue={row.id}
              data-stuck={row.flags.includes('stuck') || undefined}
            >
              {({ isSelected }) => <CardInside row={row} isChosen={isSelected} />}
            </GridListItem>
          )}
        </GridList>
      </Virtualizer>
    </section>
  )
}

/** The arrow keys to the left and right go to the card beside it. Says whether it did. */
function toNextColumn({ key, target, currentTarget, metaKey, ctrlKey, altKey }: KeyboardEvent<HTMLElement>): boolean {
  if ((key !== 'ArrowLeft' && key !== 'ArrowRight') || metaKey || ctrlKey || altKey) return false
  if (!(target instanceof HTMLElement) || target.dataset['issue'] === undefined) return false
  const columns = [...currentTarget.querySelectorAll('[data-column]')]
  const at = columns.findIndex((one) => one.contains(target))
  const others = key === 'ArrowRight' ? columns.slice(at + 1) : columns.slice(0, at).reverse()
  const { top } = target.getBoundingClientRect()
  for (const column of others) {
    const away = (card: Element) => Math.abs(card.getBoundingClientRect().top - top)
    const [nearest] = [...column.querySelectorAll<HTMLElement>('[data-issue]')].sort((one, other) => away(one) - away(other))
    if (!nearest) continue
    nearest.focus()
    return true
  }
  return false
}

/** A card that goes to another column is another element there, and the focus would be lost.
    So this remembers which issue had it, and gives it back. */
function useFocusKept(board: { current: HTMLElement | null }, groups: readonly Group[]) {
  const last = useRef<string | null>(null)
  useEffect(() => {
    let frames = 20
    // The new column draws the card only when it knows how high all of them are.
    let frame = requestAnimationFrame(function look() {
      const id = last.current
      const has = document.activeElement
      if (id === null || (has !== null && has !== document.body)) return
      const cards = [...(board.current?.querySelectorAll<HTMLElement>('[data-issue]') ?? [])]
      const card = cards.find((one) => one.dataset['issue'] === id)
      if (card) card.focus()
      else if (--frames > 0) frame = requestAnimationFrame(look)
      // It is gone, folded away, or far down in its column.
      else cards[0]?.focus()
    })
    return () => {
      cancelAnimationFrame(frame)
    }
  }, [board, groups])
  return {
    onFocus: ({ target }: FocusEvent) => {
      last.current = target.closest<HTMLElement>('[data-issue]')?.dataset['issue'] ?? null
    },
    onBlur: ({ relatedTarget }: FocusEvent) => {
      // Without anything that has it next, it may be the card that is going.
      if (relatedTarget) last.current = null
    },
  }
}

function useNarrow(box: { current: HTMLElement | null }): boolean {
  const [isNarrow, setIsNarrow] = useState(false)
  useEffect(() => {
    if (!box.current) return
    const watching = new ResizeObserver(([one]) => {
      if (one) setIsNarrow(one.contentRect.width < NARROW)
    })
    watching.observe(box.current)
    return () => {
      watching.disconnect()
    }
  }, [box])
  return isNarrow
}
