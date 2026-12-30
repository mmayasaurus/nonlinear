import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useDrop } from 'react-aria/useDrop'
import { Button as Pressed } from 'react-aria-components/Button'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { useDragAndDrop } from 'react-aria-components/useDragAndDrop'
import { Virtualizer } from 'react-aria-components/Virtualizer'
import { Button, IconButton } from '../../parts/button.tsx'
import { ListLayout } from '../../parts/list-layout.ts'
import { toast } from '../../parts/toast.tsx'
import type { Place } from '../../store/store.ts'
import { claimIn, statusNumber } from '../../store/ops.ts'
import type { Group } from './arrange.ts'
import { orderWhy, pickUp, putDown, statusIn, step, type Carried, type Way } from './carry.ts'
import { useAsked } from './claim-question.tsx'
import { toStatus } from './edits.ts'
import { finishes } from './flags.ts'
import { GroupHead } from './list.tsx'
import { roomOf, useNear, type Near } from './near.ts'
import { CardInside, Look } from './row.tsx'
import { useRows, type RowsProps } from './rows.ts'
import type { SortBy } from './view.ts'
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
  /** Cards can be moved by hand. */
  hand?: Hand | undefined
  /** Why cards can't be moved on this board right now. Shown when Space is pressed on a card. */
  whyNoMove?: string | undefined
}

export interface Hand {
  /** The columns without the card that is held: each card where it really is. */
  groups: readonly Group[]
  carried: Carried | null
  onCarry: (carried: Carried | null) => void
  onPlace: (place: Place) => void
  /** The order in the columns is the one that is set by hand. */
  isByHand: boolean
  /** How the columns are sorted. */
  sortBy: SortBy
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
export function IssueBoard({ lit, room, open, onOpenColumns, focusOn, hidden, hand, whyNoMove, ...props }: BoardProps) {
  const { groups, chosen } = props
  // A card that is held has left its column only for the eye.
  const real = hand?.groups ?? groups
  const only = useMemo(() => (room === 'least' ? onlyOpen(real) : undefined), [room, real])
  // What is folded can't be chosen.
  const { around, list } = useRows({ ...props, groups: groups.filter((group) => isColumnOpen(group, open, room, only)) }, true)
  const carrying = useCarrying({ hand, whyNoMove, props, focusOn })
  const board = useRef<HTMLDivElement>(null)
  const { isNear, watch, scrolled } = useNear(groups.filter((group) => isColumnOpen(group, open, room, only)).map(({ id }) => id))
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
        data-place="issues across"
        {...around}
        onKeyDownCapture={(event) => {
          if (!carrying.onKeyDown(event)) around.onKeyDownCapture(event)
        }}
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
            carrying={carrying}
            isNear={isNear(group.id)}
            {...{ watch, scrolled }}
            isOpen={isColumnOpen(group, open, room, only)}
            canFold={!isColumnOpen(group, {}, room, only) || Object.hasOwn(open, group.id)}
            onTurn={(isOpen) => {
              turned.current = group
              onOpenColumns({ ...open, [group.id]: isOpen })
            }}
          />
        ))}
      </div>
      <p className="unseen" role="status">{carrying.said}</p>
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
  carrying: Carrying
  /** Near what is in sight, so its cards are drawn. */
  isNear: boolean
  watch: Near['watch']
  scrolled: Near['scrolled']
  isOpen: boolean
  /** It is folded as long as nobody opens it. */
  canFold: boolean
  onTurn: (isOpen: boolean) => void
}

function Column({ group, props, lit, list, carrying, isNear, watch, scrolled, isOpen, canFold, onTurn }: ColumnProps) {
  const { known } = props
  const name = groupHead(group.of, known).title
  const said = `${name}, ${issues(group.rows.length)}`
  if (!isOpen) {
    const strip = (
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
    return <Strip carrying={carrying} group={group}>{strip}</Strip>
  }
  return (
    <section
      ref={watch}
      className="issue-column"
      aria-label={said}
      data-column={group.id}
      data-far={isNear ? undefined : true}
      onScrollCapture={({ target }) => {
        scrolled.set(group.id, (target as Element).scrollTop)
      }}
    >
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
      {isNear ? <Cards {...{ group, props, lit, list, carrying, name, scrolled }} /> : <FarCards {...{ group, scrolled }} />}
    </section>
  )
}

/** A column that is far away: as long as with its cards, and as far down as it was. */
function FarCards({ group: { id, rows }, scrolled }: Pick<ColumnProps, 'group' | 'scrolled'>) {
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (box.current) box.current.scrollTop = scrolled.get(id) ?? 0
  }, [id, scrolled])
  return (
    <div ref={box} className="issue-cards" data-room={rows.length > 0 ? 'cards' : 'none'} data-place={`issues in ${id}`}>
      <div style={{ height: roomOf(rows.length) }} />
    </div>
  )
}

interface CardsProps extends Pick<ColumnProps, 'group' | 'props' | 'lit' | 'list' | 'carrying' | 'scrolled'> {
  name: string
}

/** The cards of a column. */
function Cards({ group, props: { known, today, chosen, show }, lit, list, carrying, name, scrolled }: CardsProps) {
  const waits = show.includes('in_status')
  const { dragAndDropHooks } = useDragAndDrop(carrying.column(group))
  const cards = useRef<HTMLDivElement>(null)
  /** Where it stood. Its list says that it stands at the top while it has no lines yet. */
  const to = useRef(scrolled.get(group.id) ?? 0)
  const goBack = useEffectEvent(() => {
    const box = cards.current
    if (!box || to.current === 0) return true
    box.scrollTop = to.current
    return Math.abs(box.scrollTop - to.current) <= 1
  })
  useLayoutEffect(() => {
    // It takes a picture or two until it is long enough to stand where it stood.
    let tries = 0
    let frame = 0
    const look = () => {
      if (!goBack() && ++tries < 10) frame = requestAnimationFrame(look)
    }
    look()
    return () => {
      cancelAnimationFrame(frame)
    }
  }, [])
  return (
    <Virtualizer layout={ListLayout} layoutOptions={{ estimatedRowSize: 118, gap: 9 }} shouldObserveItemSize>
      <GridList
        ref={cards}
        aria-label={name}
        className="issue-cards"
        data-place={`issues in ${group.id}`}
        {...(carrying.isOn && { dragAndDropHooks })}
        data-choosing={chosen.size > 0 || undefined}
        items={group.rows}
        // A card that was picked up looks so at once, and not only once it has moved.
        dependencies={[known, today, waits, lit.join(' '), group.rows.some(({ id }) => carrying.isHeld(id))]}
        // So that the arrow keys to the left and right are free for the next column.
        keyboardNavigationBehavior="tab"
        {...list}
        {...(carrying.isDropped(group) && { selectionMode: 'none' })}
      >
        {(row) => (
          <GridListItem
            id={row.id}
            textValue={rowSaid(row, known, today, undefined, waits)}
            className="issue-card"
            data-issue={row.id}
            data-carried={carrying.isHeld(row.id) || undefined}
            data-lit={lit.includes(row.id) || undefined}
            data-stuck={row.flags.includes('stuck') || undefined}
          >
            {({ isSelected }) => (
              <>
                <CardInside row={row} isChosen={isSelected} />
                {/* For VoiceOver, which has no pointer: React Aria's own way to drag. With the
                    keys it is Space on the card itself, so Tab passes by. */}
                {carrying.isOn && <Pressed slot="drag" className="unseen" excludeFromTabOrder>Move {row.id}</Pressed>}
              </>
            )}
          </GridListItem>
        )}
      </GridList>
    </Virtualizer>
  )
}

/** What a card is called while it is dragged. Only our own cards are taken. */
const CARD = 'application/x-nonlinear-issue'
/** In milliseconds. React Aria is done with a drop after 50. */
const SETTLED = 150
/** For so many pictures a carried card is followed after each step. */
const FOLLOWED = 12
const ways: Record<string, Way> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }

interface CarryingProps {
  hand: Hand | undefined
  whyNoMove: string | undefined
  props: RowsProps
  focusOn: (id: string) => void
}

type Carrying = ReturnType<typeof useCarrying>

/** Moving cards by hand. With the pointer it is React Aria's dragging. With the keys Space picks
    a card up, the arrows move it, and Space puts it down: see `moving` in web/src/keys.ts. Nothing
    is changed before it is put down, and it is asked first if that ends a claim. */
function useCarrying({ hand, whyNoMove, props, focusOn }: CarryingProps) {
  const { known, chosen, off } = props
  const change = useAsked()
  const [said, setSaid] = useState('')
  const notice = useRef<(() => void) | undefined>(undefined)
  const sayWhy = (text: string | undefined) => {
    if (text === undefined) return
    notice.current?.()
    notice.current = toast({ text })
  }
  useEffect(() => () => {
    notice.current?.()
  }, [])
  /** Where a card was dropped a moment ago. React Aria chooses what was dropped, so that one sees
      where it is, and it asks again until that is so. It leaves it at the focus if nothing can be
      chosen in the list, and that is all we want. */
  const [dropped, setDropped] = useState<string | null>(null)
  useEffect(() => {
    if (dropped === null) return
    const timer = window.setTimeout(() => {
      setDropped(null)
    }, SETTLED)
    return () => {
      window.clearTimeout(timer)
    }
  }, [dropped])
  const canMoveAny = hand !== undefined && (hand.isByHand || hand.groups.length > 1)
  const isOn = canMoveAny && off === undefined
  const carried = hand?.carried ?? null
  const nameOf = (id: string) => {
    const group = hand?.groups.find((one) => one.id === id)
    return group ? groupHead(group.of, known).title : ''
  }

  const put = (card: Carried) => {
    if (!hand) return
    hand.onCarry(null)
    const { row, to } = card
    const column = hand.groups.find(({ id }) => id === to)
    const on = {
      get current() {
        return document.querySelector(`[data-issue="${CSS.escape(row.id)}"]`)
      },
    }
    // Several that are chosen go together, and then each gets only the status.
    if (chosen.has(row.id) && chosen.size > 1) {
      const all = hand.groups.flatMap(({ rows }) => rows).filter(({ id }) => chosen.has(id))
      if (column?.of.by === 'status') change(toStatus(all, column.of.statuses, known), on)
      return
    }
    const place = putDown(hand.groups, card, known, hand.isByHand)
    if (!place) return
    if (place.status === place.from) {
      hand.onPlace(place)
      return
    }
    change(toStatus([row], [place.status], known), on, { send: ([edit]) => {
      // With whoever the question named, if there was one.
      const from = edit?.changes[0]?.from ?? null
      const seen = statusNumber(from)
      hand.onPlace({ ...place, ...(typeof seen === 'number' && { from: seen }), had: claimIn(from) })
    } })
  }

  const move = (next: Carried) => {
    if (!hand || next === carried) return
    hand.onCarry(next)
    const count = hand.groups.find(({ id }) => id === next.to)?.rows.filter(({ id }) => id !== next.row.id).length ?? 0
    setSaid(`${nameOf(next.to)}, ${String(next.at + 1)} of ${String(count + 1)}`)
  }
  const leave = () => {
    if (!carried) return
    hand?.onCarry(null)
    setSaid(`${carried.row.id} is back where it was.`)
  }
  const isByKeys = carried?.by === 'keys'
  // While a card is held, all keys are for it. Its line can be on its way to another column
  // then, and nothing has the focus for a moment. So the window is what listens.
  const onHeld = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (!carried || !hand || event.metaKey || event.ctrlKey || event.key === 'Shift' || event.key === 'Alt') return
    event.preventDefault()
    event.stopImmediatePropagation()
    const way = ways[event.key]
    if (way) {
      if ((way === 'up' || way === 'down') && !hand.isByHand) {
        if (!event.repeat) sayWhy(orderWhy(hand.sortBy))
      } else {
        move(step(hand.groups, carried, way, known, hand.isByHand))
      }
    } else if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) {
      setSaid(`${carried.row.id} is put down in ${nameOf(carried.to)}.`)
      put(carried)
    } else if (event.key === 'Escape' || event.key === 'Tab') leave()
  })
  const onPress = useEffectEvent(leave)
  useEffect(() => {
    if (!isByKeys) return
    const key = (event: globalThis.KeyboardEvent) => {
      onHeld(event)
    }
    const press = () => {
      onPress()
    }
    window.addEventListener('keydown', key, true)
    window.addEventListener('pointerdown', press, true)
    return () => {
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('pointerdown', press, true)
    }
  }, [isByKeys])
  // The card has the focus wherever it goes, and stays in sight.
  const where = isByKeys ? `${carried.row.id} ${carried.to} ${String(carried.at)}` : ''
  const frame = useRef(0)
  const follow = useEffectEvent(() => {
    if (!carried) return
    const { id } = carried.row
    focusOn(id)
    // Its new column draws it a picture later. Until then React Aria can give the focus to what
    // stood below it in the old one, so for a few pictures it is asked for again.
    let left = FOLLOWED
    const look = () => {
      const at = document.activeElement
      if (at !== document.body && !(at instanceof HTMLElement && at.dataset['issue'] === id)) focusOn(id)
      if (--left > 0) frame.current = requestAnimationFrame(look)
    }
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(look)
  })
  // It goes on when the card is put down right after its last step.
  useLayoutEffect(() => {
    if (where !== '') follow()
  }, [where])
  useEffect(() => () => {
    cancelAnimationFrame(frame.current)
  }, [])

  /** Lets a card go in a column, `at` so many from its top. */
  const drop = (group: Group, at: number) => {
    setDropped(group.id)
    if (carried) put({ ...carried, to: group.id, at })
  }
  const canDrop = (group: Group) => {
    if (carried === null) return false
    const status = statusIn(group, carried.row.team, known)
    return status !== undefined && (hand?.isByHand === true || status !== carried.row.status)
  }
  return {
    isOn,
    said,
    isDropped: (group: Group) => dropped === group.id,
    isHeld: (id: string) => isByKeys && carried.row.id === id,
    canDrop,
    drop,
    /** Says whether it was for this. */
    onKeyDown: (event: KeyboardEvent): boolean => {
      const { key, target, metaKey, ctrlKey, altKey, shiftKey, repeat } = event
      if (key !== ' ' || metaKey || ctrlKey || altKey || shiftKey) return false
      const id = target instanceof HTMLElement ? target.dataset['issue'] : undefined
      if (id === undefined) return false
      if (!isOn) {
        const why = whyNoMove ?? (hand ? orderWhy(hand.sortBy) : undefined)
        if (why === undefined) return false
        event.preventDefault()
        event.stopPropagation()
        if (!repeat) sayWhy(why)
        return true
      }
      const card = pickUp(hand.groups, id, 'keys')
      if (!card) return false
      if (!hand.isByHand && !hand.groups.some((col) => {
        const status = statusIn(col, card.row.team, known)
        return status !== undefined && status !== card.row.status
      })) {
        event.preventDefault()
        event.stopPropagation()
        if (!repeat) sayWhy(orderWhy(hand.sortBy))
        return true
      }
      event.preventDefault()
      event.stopPropagation()
      hand.onCarry(card)
      const count = hand.groups.find((one) => one.id === card.to)?.rows.length ?? 0
      const how = hand.isByHand
        ? 'The arrow keys move it, Space puts it down, and Esc leaves it where it was.'
        : 'The left and right arrow keys move it to another column, Space puts it down, and Esc leaves it where it was.'
      setSaid(`${card.row.id} is picked up. ${nameOf(card.to)}, ${String(card.at + 1)} of ${String(count)}. ${how}`)
      return true
    },
    /** What React Aria's dragging needs for a column. */
    column: (group: Group) => ({
      isDisabled: !isOn,
      getItems: (keys: Set<string | number>) => [...keys].map((id) => ({ [CARD]: String(id), 'text/plain': String(id) })),
      acceptedDragTypes: [CARD],
      getDropOperation: () => (canDrop(group) ? ('move' as const) : ('cancel' as const)),
      onDragStart: ({ keys }: { keys: Set<string | number> }) => {
        const [first] = keys
        if (first !== undefined) hand?.onCarry(pickUp(hand.groups, String(first), 'pointer'))
      },
      onDragEnd: () => {
        hand?.onCarry(null)
      },
      ...(hand?.isByHand && {
        onReorder: ({ target }: Beside) => {
          drop(group, besides(group, target, carried))
        },
        onInsert: ({ target }: Beside) => {
          drop(group, besides(group, target, carried))
        },
      }),
      onRootDrop: () => {
        drop(group, group.rows.length)
      },
    }),
  }
}

interface Beside {
  target: { key: string | number; dropPosition: string }
}

/** How many cards stand above a place between two, without the one that is held. */
function besides(group: Group, { key, dropPosition }: Beside['target'], carried: Carried | null): number {
  const others = group.rows.filter(({ id }) => id !== carried?.row.id)
  const at = others.findIndex(({ id }) => id === key)
  // Beside itself: it stays where it is.
  if (at < 0) return carried?.at ?? 0
  return dropPosition === 'before' ? at : at + 1
}

/** A folded column takes a card too: that is how one is dragged to "Done". */
function Strip({ carrying, group, children }: { carrying: Carrying; group: Group; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const { dropProps, isDropTarget } = useDrop({
    ref: box,
    isDisabled: !carrying.isOn,
    getDropOperation: (types) => (types.has(CARD) && carrying.canDrop(group) ? 'move' : 'cancel'),
    onDrop: () => {
      carrying.drop(group, 0)
    },
  })
  return (
    <div ref={box} className="issue-strip-place" data-drop-target={isDropTarget || undefined} {...dropProps}>
      {children}
    </div>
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
  const away = (card: Element) => Math.abs(card.getBoundingClientRect().top - top)
  /** Says whether there was a card to go to. */
  const goTo = (column: Element) => {
    const [nearest] = [...column.querySelectorAll<HTMLElement>('[data-issue]')].sort((one, other) => away(one) - away(other))
    nearest?.focus()
    return nearest !== undefined
  }
  for (const column of others) {
    if (goTo(column)) return true
    if (!column.querySelector('[data-room=cards]')) continue
    // Whoever holds the key down is faster than its cards. The card that has the focus keeps it
    // until they are there.
    column.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    let left = 60
    const look = () => {
      if (document.activeElement === target && !goTo(column) && --left > 0) requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
    return true
  }
  return false
}
