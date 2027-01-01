import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react'
import { DayPick } from '../../parts/day-pick.tsx'
import { Field } from '../../parts/field.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { Keys } from '../../parts/keys.tsx'
import { listed } from '../../parts/listed.ts'
import { Menu, MenuItem, MenuRule, MenuSection } from '../../parts/menu.tsx'
import { toast } from '../../parts/toast.tsx'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { useLeaving } from '../issue/in-place.tsx'
import { MANY, NONE, TickSections, type Choice } from '../issues/choices.tsx'
import type { Known } from '../issues/view.ts'
import { issues } from '../issues/words.tsx'
import { AreaAsk } from '../issues/area.tsx'
import type { Changes, ShownColumn } from './columns.ts'
import type { Way } from './order.ts'
import type { OwnField } from './own.ts'
import { anchorOf, sayNotSaved, sayPlain, seenValue, type Save, type Saved, type Seen } from './saving.tsx'
import { asTyped, readTyped } from './typed.ts'
import type { CellDrafts } from './use-table.tsx'

interface EditorProps {
  row: IssueRow
  /** All that change with it. */
  rows: readonly IssueRow[]
  all: readonly IssueRow[]
  column: ShownColumn
  known: Known
  today: string
  off: string | undefined
  find: () => HTMLElement | null
  returnTo: ReturnTo
  onSave: Save
  /** `way`: the focus comes back to the cell first and then goes on. */
  onClose: (way?: Way) => void
  onAddChoice?: (field: OwnField) => void
}

/** What opens below a cell: its choices, or a day to pick. Enter takes what is marked and goes
    down, Tab takes it and goes right, and Esc leaves the cell as it was. It stands beside the
    table and not in its row, so it doesn't go when the table draws other rows. */
export function Editor({ row, rows, all, column, known, today, off, find, returnTo, onSave, onClose, onAddChoice }: EditorProps) {
  const [anchor] = useState(() => anchorOf(find))
  const [addingArea, setAddingArea] = useState(false)
  const intoArea = useRef(false)
  const { change } = column
  const how = useRef<{ way?: Way; gaveUp?: boolean; saved?: Saved; isOver?: boolean; turned: ReadonlyMap<string, boolean> }>({ turned: new Map() })
  const [turned, setTurned] = useState<ReadonlyMap<string, boolean>>(new Map())
  const choices = useMemo(() => (change?.as === 'one' ? change.choices(rows, known, all) : change?.as === 'some' ? change.choices(rows, known) : []), [change, rows, known, all])
  /** What stood in each chosen row when the menu opened. */
  const [seen] = useState<Seen>(() =>
    change && change.as !== 'some' ? new Map(rows.map((one) => [one.id, seenValue(change, one, known)])) : new Map(),
  )
  const label = rows.length === 1 ? `${column.name} of ${row.id}` : `${column.name} of ${issues(rows.length)}`
  const isOff = off !== undefined
  const close = (byItself = false) => {
    const now = how.current
    if (now.isOver) return
    now.isOver = true
    // As it is in this moment: Enter ticks a line and closes the menu in one go.
    const { turned } = now
    if (change?.as === 'some' && turned.size > 0 && !now.gaveUp && !byItself && !isOff) {
      const [on, off] = [true, false].map((isOn) => choices.filter(({ id }) => turned.get(id) === isOn).map(({ name }) => `“${name}”`))
      const gets = (isOne: boolean) => listed([
        ...(on?.length ? [`${isOne ? 'gets' : 'get'} ${listed(on)}`] : []),
        ...(off?.length ? [`${isOne ? 'loses' : 'lose'} ${listed(off)}`] : []),
      ])
      now.saved = onSave((its) => change.edits(its, turned, known), '', { gets })
    }
    onClose(byItself || now.saved === 'asked' ? undefined : now.way)
  }
  const leave = useEffectEvent(() => {
    close(true)
  })
  // Nothing can be changed any more.
  useEffect(() => {
    if (isOff && !addingArea) leave()
  }, [isOff, addingArea])
  if (!change) return null
  const hung = {
    anchor, isOpen: true, returnTo: () => find() ?? returnTo(),
    onOpenChange: (isOpen: boolean, byItself = false) => {
      if (!isOpen && !intoArea.current) close(byItself)
    },
  }
  const pick = (choice: Choice | undefined) => {
    if (choice && change.as === 'one') how.current.saved = onSave((its) => change.edits(its, choice, known), choice.name, { seen })
  }
  if (addingArea) return (
    <AreaAsk anchor={anchor} returnTo={() => find() ?? returnTo() ?? null} off={off}
      onChoose={(area) => { pick({ id: area, name: area, values: [area], icon: 'folder' }) }}
      onClose={() => { close() }} />
  )
  const isSearched = choices.length >= MANY
  const onKeyDownCapture = (event: KeyboardEvent) => {
    const { key, shiftKey, metaKey, ctrlKey, altKey } = event
    if (metaKey || ctrlKey || altKey) return
    const has = document.activeElement
    // The Enter that Tab stands for is made here, and isn't one of somebody's own.
    if (key === 'Enter' && event.nativeEvent.isTrusted) how.current.way = 'down'
    if (key === 'Escape') how.current.gaveUp = true
    if (key === 'Tab') {
      // In the month of a day Tab goes on as everywhere. It saves only what was typed.
      if (change.as === 'day' && !(has instanceof HTMLInputElement && has.value !== '')) return
      event.preventDefault()
      event.stopPropagation()
      how.current.way = shiftKey ? 'left' : 'right'
      // What was ticked is saved, and the line that is marked stays as it is.
      if (how.current.turned.size > 0) {
        close()
        return
      }
      for (const type of ['keydown', 'keyup']) has?.dispatchEvent(new globalThis.KeyboardEvent(type, { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }))
      // No line was marked. Then there is nothing to save, and it goes on all the same.
      if (change.as !== 'day' && !intoArea.current) setTimeout(close)
      return
    }
    if (change.as === 'one' && !isSearched && /^[1-9]$/.test(key) && choices[Number(key) - 1]) {
      event.preventDefault()
      event.stopPropagation()
      pick(choices[Number(key) - 1])
      close()
    }
  }
  const its = () => {
    if (change.as === 'day') {
      return (
        <DayPick
          {...hung}
          label={label}
          side="bottom start"
          today={today}
          value={rows.every((one) => change.value(one) === change.value(row)) ? (change.value(row) as string | null) : null}
          onChange={(day) => {
            how.current.saved = onSave((some) => change.edits(some, day), sayPlain('day', day, today), { seen })
          }}
        />
      )
    }
    const add = column.id === 'area' && rows.every((one) => !one.outside) ? (
      <MenuItem icon="plus" onAction={() => {
        // The menu closes as the field opens. Keep this editor and the values it saw.
        intoArea.current = true
        delete how.current.way
        setAddingArea(true)
      }}>New area…</MenuItem>
    ) : onAddChoice && column.own && (
      <>
        <MenuRule />
        <MenuItem icon="plus" onAction={() => { if (column.own) onAddChoice(column.own) }}>Add choice…</MenuItem>
      </>
    )
    const menu = { ...hung, label, side: 'bottom start' as const, width: isSearched || change.as === 'some' ? 240 : 208, ...(isSearched && { search: column.name }) }
    if (change.as === 'some') {
      const has = (id: string) => rows.filter((one) => change.value(one).includes(id)).length
      const isOn = (id: string) => turned.get(id) ?? has(id) === rows.length
      return (
        <Menu {...menu}>
          <TickSections
            label={column.name} choices={choices} off={off}
            value={choices.filter(({ id }) => isOn(id)).map(({ id }) => id)}
            some={choices.filter(({ id }) => !turned.has(id) && has(id) > 0 && has(id) < rows.length).map(({ id }) => id)}
            onChange={(id, isNow) => {
              const next = new Map(how.current.turned)
              // Ticked and unticked again is as it was.
              if (next.has(id) && (has(id) === rows.length) === isNow && (has(id) === 0) !== isNow) next.delete(id)
              else next.set(id, isNow)
              how.current.turned = next
              setTurned(next)
            }}
          />
          {add}
        </Menu>
      )
    }
    // What is typed or ticked opens in the cell itself.
    if (change.as !== 'one') return null
    const values = new Set(rows.map((one) => change.value(one, known)))
    const [value = null] = values.size === 1 ? values : []
    // A field of the owner's own can be emptied again, as long as one of them has a choice.
    const none: Choice | null = column.own && [...values].some((one) => one !== null) ? { id: NONE, values: [null], name: 'None', icon: 'close' } : null
    const line = ({ id, name, icon }: Choice, i?: number) => (
      <MenuItem key={id} id={id} text={name} icon={icon} off={off} {...(i !== undefined && i < 9 && !isSearched && { right: <Keys press={[String(i + 1)]} /> })}>{name}</MenuItem>
    )
    return (
      <Menu {...menu}>
        <MenuSection
          label={column.name}
          value={value}
          onChange={(id) => {
            pick([...choices, ...(none ? [none] : [])].find((one) => one.id === id))
          }}
        >
          {[...choices.map(line), ...(none ? [line(none)] : [])]}
        </MenuSection>
        {add}
      </Menu>
    )
  }
  return (
    // What opens is drawn at the end of the page, and React still brings its keys here first.
    <div
      className="table-editor"
      onKeyDownCapture={onKeyDownCapture}
      onPointerDownCapture={() => {
        delete how.current.way
      }}
    >
      {its()}
    </div>
  )
}

const tellsNothing = () => () => undefined

export type LeaveTyped = () => 'done' | 'stay' | 'asked'

interface TypedProps {
  row: IssueRow
  /** All that change with it. */
  rows: readonly IssueRow[]
  column: ShownColumn
  change: Extract<Changes, { as: 'text' | 'number' | 'link' | 'day' | 'yes_no' }>
  drafts: CellDrafts | undefined
  off: string | undefined
  onSave: Save
  onClose: (way?: Way) => void
  /** Registers a synchronous leave so clicking another cell commits before this one unmounts. */
  onLeaving?: (leave: LeaveTyped | null, was?: LeaveTyped) => void
}

/** A cell that is typed in. What is typed is a draft with each letter. Leaving it saves, as on
    the page of an issue. As long as nothing was typed it shows what somebody else writes there. */
export function Typed({ row, rows, column, change, drafts, off, onSave, onClose, onLeaving }: TypedProps) {
  const value = change.value(row)
  const there = asTyped(value)
  /** It says just what stands there now: a change of one's own that is on its way, for example. */
  const isThere = (text: string) => {
    const read = readTyped(text, change)
    return 'to' in read && read.to === value
  }
  const asKept = (seen?: ReadonlyMap<string, string> | null): { text: string; from: string; seen: ReadonlyMap<string, string> | null } => {
    const draft = drafts?.of(row.id, column.id)
    // The next change begins where that one ends.
    if (draft && !isThere(draft.text)) {
      const map = new Map(seen ?? rows.map((one) => [one.id, asTyped(change.value(one))]))
      map.set(row.id, draft.from)
      return { text: draft.text, from: draft.from, seen: map }
    }
    return { text: there, from: there, seen: null }
  }
  const [typed, setTyped] = useState(() => asKept())
  if (typed.seen === null && typed.from !== there) setTyped({ text: there, from: there, seen: null })
  // The same words can be open in another window. What is written there shows here, or the next
  // letter would write over it.
  const asText = () => {
    const draft = drafts?.of(row.id, column.id)
    return draft && JSON.stringify([draft.text, draft.from])
  }
  const kept = useSyncExternalStore(drafts?.subscribe ?? tellsNothing, asText, asText)
  const [followed, setFollowed] = useState(kept)
  if (kept !== followed) {
    setFollowed(kept)
    const draft = drafts?.of(row.id, column.id)
    if (draft ? draft.text !== typed.text : typed.text !== typed.from) setTyped(asKept(typed.seen))
  }
  const isOver = useRef(false)
  /** Something was typed since the cell was opened. */
  const hasTyped = useRef(false)
  const { text, from, seen } = typed

  const { needed } = change
  const emptyTitle = needed !== undefined && text.trim() === ''
  const leftUnsaved = () => {
    if (emptyTitle) {
      drafts?.putAway(row.id, column.id, text)
      toast({ text: needed, note: `The title of ${row.id} is unchanged.`, wrong: true })
    } else sayNotSaved(column.name, row.id, text, drafts !== undefined)
  }
  /** What can't be saved as it stands says why. */
  const leftWrong = (why: string) => {
    const note = drafts ? 'Not saved yet. Your draft is still available.' : `You wrote: “${text}”`
    toast({ text: why, note: `${column.name} of ${row.id}. ${note}`, wrong: true, stays: true })
  }
  const lost = useEffectEvent(() => {
    if (text === from) return
    const read = readTyped(text, change)
    if (!emptyTitle && 'wrong' in read) leftWrong(read.wrong)
    else leftUnsaved()
  })

  const giveUp = (way?: Way) => {
    isOver.current = true
    if (text !== from) drafts?.putAway(row.id, column.id, text)
    onClose(way)
  }
  const commit = (by: 'enter' | 'tab' | 'leaving', way?: Way): 'done' | 'stay' | 'asked' => {
    if (isOver.current) return 'done'
    if (text === from) {
      giveUp(way)
      return 'done'
    }
    // Enter asks to save. Tab and a press elsewhere can leave a draft behind.
    if (by === 'enter' && off !== undefined) return 'stay'
    if (by !== 'enter' && (off !== undefined || !hasTyped.current || (by === 'leaving' && emptyTitle))) {
      isOver.current = true
      leftUnsaved()
      onClose(way)
      return 'done'
    }
    const read = readTyped(text, change)
    if ('wrong' in read) {
      if (by !== 'leaving') {
        toast({ text: read.wrong, wrong: true })
        return 'stay'
      }
      isOver.current = true
      leftWrong(read.wrong)
      onClose()
      return 'done'
    }
    const saved = onSave((its) => change.edits(its, read.to), sayPlain(change.as, read.to, ''), {
      seen: seen ?? new Map([[row.id, from]]),
      typed: text,
      ...(drafts && { then: () => { drafts.putAway(row.id, column.id, text) } }),
    })
    // It is said when the field goes, right after this.
    if (saved === 'gone') return 'done'
    isOver.current = true
    onClose(saved === 'asked' ? undefined : way)
    return saved === 'asked' ? 'asked' : 'done'
  }
  const leaveNow = useEffectEvent(() => commit('leaving'))
  useLayoutEffect(() => {
    if (!onLeaving) return
    const run: LeaveTyped = () => leaveNow()
    onLeaving(run)
    return () => {
      onLeaving(null, run)
    }
  }, [onLeaving])
  const onBlur = useLeaving(() => {
    commit('leaving')
  })
  // After useLeaving so a field waiting beside the guide commits once on unmount before this
  // marks the edit over and warns that it wasn't saved.
  const mounted = useRef(false)
  useLayoutEffect(() => {
    mounted.current = true
    isOver.current = false
    return () => {
      mounted.current = false
      const wasOver = isOver.current
      isOver.current = true
      // In Strict Mode the field comes straight back with its draft.
      if (!wasOver) queueMicrotask(() => {
        if (!mounted.current) lost()
      })
    }
  }, [])
  // One and the same function, or it would move the caret with each letter.
  const [place] = useState(() => (field: HTMLInputElement | null) => {
    if (change.as === 'number') field?.select()
    else field?.setSelectionRange(field.value.length, field.value.length)
  })
  return (
    <div
      className="table-typed"
      onBlur={onBlur}
      onKeyDown={(event) => {
        // The arrows, Home and ⌘A are the field's now.
        event.stopPropagation()
        if (event.metaKey || event.ctrlKey || event.altKey) return
        const way: Way | undefined = event.key === 'Enter' ? (event.shiftKey ? 'up' : 'down') : event.key === 'Tab' ? (event.shiftKey ? 'left' : 'right') : undefined
        if (!way && event.key !== 'Escape') return
        event.preventDefault()
        if (way) commit(event.key === 'Enter' ? 'enter' : 'tab', way)
        else giveUp()
      }}
    >
      <Field
        label={`${column.name} of ${row.id}`} hideLabel look="bare" autoFocus inputRef={place} value={text} off={off}
        {...(change.as === 'number' && { inputMode: 'decimal' as const })}
        onChange={(now) => {
          hasTyped.current = true
          // Note every chosen row as it stands at the first letter.
          const first = seen ?? new Map(rows.map((one) => [one.id, asTyped(change.value(one))]))
          setTyped({ text: now, from, seen: first })
          // The row can go before blur. Put the previous draft away as soon as the change is undone.
          if (now === from) drafts?.putAway(row.id, column.id, text)
          else drafts?.write(row.id, column.id, now, from)
        }}
      />
    </div>
  )
}
