import { useLayoutEffect, useMemo, useRef, type KeyboardEvent } from 'react'
import { Button as Pressed } from 'react-aria-components/Button'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { ListLayout, Virtualizer } from 'react-aria-components/Virtualizer'
import { Button, IconButton } from '../../parts/button.tsx'
import type { Group } from './arrange.ts'
import { finishes } from './flags.ts'
import { GroupHead } from './list.tsx'
import { CardInside, Look } from './row.tsx'
import { useRows, type RowsProps } from './rows.ts'
import { groupHead, issues, rowSaid } from './words.tsx'
import './issues.css'

interface BoardProps extends RowsProps {
  lit: readonly string[]
  room: Room
  /** What somebody opened or folded, by the ID of the column. The others are as usual. */
  open: OpenColumns
  onOpenColumns: (open: OpenColumns) => void
  /** Gives the focus to a card, once it is there. */
  focusOn: (id: string) => void
  /** The issues that would be here if their team didn't hide the status, in their columns. */
  hidden: readonly Group[]
}

export type OpenColumns = Readonly<Record<string, boolean>>

/** How much room a board has. `little`: only the columns where the work is are open. `least`, as
    beside a chat in the smallest window: only the one with what comes next. */
export type Room = 'enough' | 'little' | 'least'

/** Which column opens by itself when there is only room for one: the first with what comes next,
    and of several such the first with cards. Without one the first with cards, else the first. */
export function onlyOpen(groups: readonly Group[]): string | undefined {
  let todo: Group | undefined
  let withCards: Group | undefined
  for (const group of groups) {
    if (group.of.by === 'status' && group.of.kind === 'todo') {
      if (group.rows.length > 0) return group.id
      todo ??= group
    } else if (group.rows.length > 0) {
      withCards ??= group
    }
  }
  return (todo ?? withCards ?? groups[0])?.id
}

/** What is finished is folded to a narrow strip until somebody presses it.
    `only`: the one column that opens by itself when `room` is `'least'`, from `onlyOpen(groups)`. */
export function isColumnOpen({ id, of }: Group, open: OpenColumns, room: Room, only?: string): boolean {
  const hand = Object.hasOwn(open, id) ? open[id] : undefined
  if (hand !== undefined) return hand
  if (room === 'least') return id === only
  return !(of.by === 'status' && (finishes(of.kind) || (room === 'little' && of.kind === 'needs_check')))
}

/** The issues of a view as cards in columns. Each column scrolls by itself and draws only
    what is in sight. */
export function IssueBoard({ lit, room, open, onOpenColumns, focusOn, hidden, ...props }: BoardProps) {
  const { groups, chosen } = props
  const only = useMemo(() => (room === 'least' ? onlyOpen(groups) : undefined), [room, groups])
  // What is folded can't be chosen.
  const { around, list } = useRows({ ...props, groups: groups.filter((group) => isColumnOpen(group, open, room, only)) }, true)
  const board = useRef<HTMLDivElement>(null)
  /** The column that was opened or folded right now. What was pressed for it goes, and with
      it the focus. */
  const turned = useRef<Group>(null)
  useLayoutEffect(() => {
    const { current: group } = turned
    if (!group) return
    turned.current = null
    const [first] = group.rows
    const buttons = [...(board.current?.parentElement?.querySelectorAll<HTMLElement>('[data-turns]') ?? [])]
    if (first && isColumnOpen(group, open, room, only)) focusOn(first.id)
    // One that a team hides has no strip. It is only counted, at the end.
    else (buttons.find((one) => one.dataset['turns'] === group.id) ?? buttons.find((one) => one.dataset['turns'] === ''))?.focus()
  })
  const away = hidden.reduce((sum, { rows }) => sum + rows.length, 0)
  return (
    <Look value={{ ...props, isChoosing: chosen.size > 0 }}>
      <div
        className="issue-board"
        data-narrow={room !== 'enough' || undefined}
        data-least={room === 'least' || undefined}
        ref={board}
        {...around}
        onKeyDown={(event) => {
          if (!toNextColumn(event)) around.onKeyDown(event)
        }}
      >
        {groups.map((group) => (
          <Column
            key={group.id}
            group={group}
            props={props}
            lit={lit}
            list={list}
            isOpen={isColumnOpen(group, open, room, only)}
            canFold={!isColumnOpen(group, {}, room, only) || Object.hasOwn(open, group.id)}
            onTurn={(isOpen) => {
              turned.current = group
              onOpenColumns({ ...open, [group.id]: isOpen })
            }}
          />
        ))}
      </div>
      {away > 0 && (
        <p className="issue-board-hidden">
          {issues(away)} {away === 1 ? 'isn’t' : 'aren’t'} on this board, because {away === 1 ? 'its' : 'their'} {hidden.length === 1 ? 'column is' : 'columns are'} hidden.{' '}
          <Button
            look="text"
            data-turns=""
            onPress={() => {
              turned.current = hidden[0] ?? null
              onOpenColumns({ ...open, ...Object.fromEntries(hidden.map(({ id }) => [id, true])) })
            }}
          >
            Show {away === 1 ? 'it' : 'them'}
          </Button>
        </p>
      )}
    </Look>
  )
}

interface ColumnProps {
  group: Group
  props: RowsProps
  lit: readonly string[]
  list: ReturnType<typeof useRows>['list']
  isOpen: boolean
  /** It is folded as long as nobody opens it. */
  canFold: boolean
  onTurn: (isOpen: boolean) => void
}

function Column({ group, props: { known, today, chosen }, lit, list, isOpen, canFold, onTurn }: ColumnProps) {
  const name = groupHead(group.of, known).title
  const said = `${name}, ${issues(group.rows.length)}`
  if (!isOpen) {
    return (
      <Pressed
        className="issue-strip"
        aria-expanded={false}
        data-turns={group.id}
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
            data-turns={group.id}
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
          dependencies={[known, today, lit.join(' ')]}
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
              data-lit={lit.includes(row.id) || undefined}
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
