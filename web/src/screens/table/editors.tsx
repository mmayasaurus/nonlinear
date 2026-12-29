import { useEffect, useEffectEvent, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { OurPortrait, Portrait } from '../../icons/portraits.tsx'
import { dayInWords } from '../../parts/ago.tsx'
import { BothValues } from '../../parts/both-values.tsx'
import { Button } from '../../parts/button.tsx'
import { DayPick } from '../../parts/day-pick.tsx'
import { Field } from '../../parts/field.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { Keys } from '../../parts/keys.tsx'
import { Menu, MenuItem, MenuRule, MenuSection } from '../../parts/menu.tsx'
import { Ask } from '../../parts/popup.tsx'
import { toast } from '../../parts/toast.tsx'
import { words } from '../../store/words.ts'
import type { Edit } from '../../wire/Edit.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { useLeaving } from '../issue/in-place.tsx'
import type { ShownIssues } from '../issues/another.ts'
import { MANY, NONE, TickSections, type Choice } from '../issues/choices.tsx'
import { few, useAsked } from '../issues/claim-question.tsx'
import { endings } from '../issues/ends.ts'
import type { Known } from '../issues/view.ts'
import { issues } from '../issues/words.tsx'
import { inNumbers } from './cells.tsx'
import { TITLE, type Changes, type Plain, type ShownColumn } from './columns.ts'
import { inSentence, type At, type Way } from './order.ts'
import type { OwnField } from './own.ts'
import { rowsOf } from './rows-of.ts'
import { asTyped, readTyped } from './typed.ts'
import type { CellDrafts } from './use-table.tsx'

/** What changes these issues. It is asked again right before it is sent, with what they say then. */
export type Make = (rows: readonly IssueRow[]) => Edit[]
/** `asked`: a question is open now, so the focus goes nowhere else. `gone`: the issue isn't in the
    table any more, so nothing was saved. */
export type Saved = 'sent' | 'asked' | 'gone'
interface HowSaved {
  /** Somebody else changed the value since the cell was opened. */
  isOther?: boolean
  /** For what was typed: the server has it, or somebody chose what was there. Only then it isn't a
      draft any more. */
  then?: () => void
}
export type Save = (make: Make, says: string, how?: HowSaved) => Saved

type Cell = Pick<At, 'column'> & { id: string }

interface SavingProps {
  its: ShownIssues
  rows: readonly IssueRow[]
  columns: readonly ShownColumn[]
  /** The cell as it is drawn now. The table draws only what is in sight. */
  find: (cell: At) => HTMLElement | null
}

/** What something hangs on that is asked for anew each time. */
function anchorOf(find: () => HTMLElement | null): RefObject<Element | null> {
  return {
    get current() {
      return find()
    },
    set current(_) {
      // Only the table says which one it is.
    },
  }
}

/** The value of a cell in words: "High", "Dec 24", "12". */
function inWords(change: Changes, row: IssueRow, known: Known, all: readonly IssueRow[], today: string): string {
  if (change.as === 'some') return ''
  const value = change.as === 'one' ? change.value(row, known) : change.value(row)
  if (change.as === 'one') return change.choices([row], known, all).find(({ id }) => id === value)?.name ?? 'None'
  return sayPlain(change.as, value, today)
}
function sayPlain(as: Changes['as'], value: Plain, today: string): string {
  if (value === null || value === '') return 'None'
  if (typeof value === 'number') return inNumbers(value)
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  return as === 'day' ? dayInWords(value, today, 'short') : value
}

/** What happens between a value and the one function that hands it out. One issue: if somebody
    else changed the value meanwhile, both are shown. Several: it is asked first, and says how
    many really change. If a claim would end, the question about that is the only one. */
export function useSaving({ its, rows, columns, find }: SavingProps): { save: (cell: Cell, ...how: Parameters<Save>) => Saved; asks: ReactNode } {
  const { chosen, known, off, today, returnTo, onEdit } = its
  const change = useAsked()
  const [several, setSeveral] = useState<{ cell: Cell; ids: ReadonlySet<string>; make: Make; says: string; then: (() => void) | undefined } | null>(null)
  const [both, setBoth] = useState<{ cell: Cell; make: Make; says: string; then: (() => void) | undefined } | null>(null)
  const at = ({ id, column }: Cell): At => ({ row: id, column })
  const columnOf = (cell: Cell | undefined) => columns.find(({ id }) => id === cell?.column)

  const save = (cell: Cell, make: Make, says: string, { isOther = false, then }: HowSaved = {}): Saved => {
    const column = columnOf(cell)
    const its = column ? rowsOf(cell.id, chosen, rows, column) : []
    if (its.length === 0) return 'gone'
    const edits = make(its)
    if (edits.length === 0) {
      if (its.length > 1) toast({ text: `All ${String(its.length)} have that already.` })
      then?.()
      return 'sent'
    }
    const isAsked = endings(rows, edits, known).length > 0
    if (its.length > 1 && !isAsked) {
      setSeveral({ cell, ids: new Set(its.map(({ id }) => id)), make, says, then })
      return 'asked'
    }
    if (isOther) {
      setBoth({ cell, make, says, then })
      return 'asked'
    }
    // Only a status ends a claim, and nobody types that.
    if (isAsked) change(edits, anchorOf(() => find(at(cell))))
    else onEdit(edits, then)
    return isAsked ? 'asked' : 'sent'
  }

  const now = several ? rows.filter(({ id }) => several.ids.has(id)) : []
  const edits = several?.make(now) ?? []
  // Somebody else did it meanwhile, or none of them is here any more.
  if (several && edits.length === 0) setSeveral(null)
  const bothRow = both && rows.find(({ id }) => id === both.cell.id)
  const bothColumn = columnOf(both?.cell)
  if (both && (!bothRow || !bothColumn)) setBoth(null)
  const back = (cell: Cell): ReturnTo => () => find(at(cell)) ?? returnTo()
  const asks = (
    <>
      {several && edits.length > 0 && (
        <Several
          key={`${several.cell.id} ${several.cell.column}`}
          ids={edits.flatMap(({ what }) => ('issue' in what ? [what.issue] : []))}
          all={now.length}
          says={`${columnOf(several.cell)?.name ?? ''}: ${several.says}.`}
          off={off}
          find={() => find(at(several.cell))}
          returnTo={back(several.cell)}
          onAnswer={(isYes) => {
            setSeveral(null)
            if (!isYes) return
            onEdit(edits, several.then)
          }}
        />
      )}
      {both && bothRow && bothColumn?.change && (
        <Both
          row={bothRow}
          column={bothColumn}
          there={inWords(bothColumn.change, bothRow, known, rows, today)}
          mine={both.says}
          off={off}
          returnTo={back(both.cell)}
          onClose={() => {
            setBoth(null)
          }}
          onAnswer={(isMine) => {
            setBoth(null)
            const edits = isMine ? both.make([bothRow]) : []
            if (edits.length === 0) both.then?.()
            else if (endings(rows, edits, known).length > 0) change(edits, anchorOf(() => find(at(both.cell))))
            else onEdit(edits, both.then)
          }}
        />
      )}
    </>
  )
  return { save, asks }
}

interface SeveralProps {
  /** Those that really change. */
  ids: readonly string[]
  /** So many are chosen. */
  all: number
  says: string
  off: string | undefined
  find: () => HTMLElement | null
  returnTo: ReturnTo
  onAnswer: (isYes: boolean) => void
}

/** Before a cell changes all issues that are chosen. */
function Several({ ids, all, says, off, find, returnTo, onAnswer }: SeveralProps) {
  const [anchor] = useState(() => anchorOf(find))
  const same = all - ids.length
  const already = same > 0 ? ` ${String(same)} of the ${String(all)} selected ${same === 1 ? 'has' : 'have'} that already.` : ''
  return (
    <Ask
      title={`Change ${issues(ids.length)}?`}
      about={few(ids)}
      anchor={anchor}
      isOpen
      returnTo={returnTo}
      onClose={() => {
        onAnswer(false)
      }}
      answers={
        <>
          <Button
            look="primary"
            off={off}
            onPress={() => {
              onAnswer(true)
            }}
          >
            Change {issues(ids.length)}
          </Button>
          <Button
            onPress={() => {
              onAnswer(false)
            }}
          >
            Leave them
          </Button>
        </>
      }
    >
      {`${says}${already} One undo takes all of it back.`}
    </Ask>
  )
}

interface BothProps {
  row: IssueRow
  column: ShownColumn
  there: string
  mine: string
  off: string | undefined
  returnTo: ReturnTo
  onClose: () => void
  onAnswer: (isMine: boolean) => void
}

/** What somebody else put into a cell meanwhile, and what was chosen or typed here. */
function Both({ row, column: { id, name, change, own }, there, mine, off, returnTo, onClose, onAnswer }: BothProps) {
  const usual = { isOpen: true, onClose, returnTo, title: own ? words.fieldByNow(name) : words.anotherByNow(id === TITLE ? 'title' : inSentence(name)) }
  const theirs = () => {
    onAnswer(false)
  }
  const ours = () => {
    onAnswer(true)
  }
  if (change?.as === 'text') {
    return (
      <BothValues
        {...usual}
        about={`${row.id}.`}
        texts={[
          { title: words.thereNow, note: words.savedThere, face: <OurPortrait size={32} silent />, text: there, press: words.keepTheirs, onPress: theirs },
          { title: words.yours, note: words.notSavedYet, face: <Portrait name="You" owner size={32} silent />, text: mine, press: words.useMine, onPress: ours, off },
        ]}
      />
    )
  }
  return (
    <BothValues
      {...usual}
      sub={`${row.id}, ${row.title}`}
      answers={[
        { press: words.keep(there), note: words.itIsThere, onPress: theirs },
        { press: words.changeTo(mine), note: words.youWanted, onPress: ours, off },
      ]}
    />
  )
}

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
  const { change } = column
  const how = useRef<{ way?: Way; gaveUp?: boolean; saved?: Saved; isOver?: boolean; turned: ReadonlyMap<string, boolean> }>({ turned: new Map() })
  const [turned, setTurned] = useState<ReadonlyMap<string, boolean>>(new Map())
  const choices = useMemo(() => (change?.as === 'one' ? change.choices(rows, known, all) : change?.as === 'some' ? change.choices(rows, known) : []), [change, rows, known, all])
  /** What stood there when it was opened. */
  const [seen] = useState(() => (change && change.as !== 'some' ? change.value(row, known) : null))
  const label = rows.length === 1 ? `${column.name} of ${row.id}` : `${column.name} of ${issues(rows.length)}`
  const isOff = off !== undefined
  const close = () => {
    const now = how.current
    if (now.isOver) return
    now.isOver = true
    // As it is in this moment: Enter ticks a line and closes the menu in one go.
    const { turned } = now
    if (change?.as === 'some' && turned.size > 0 && !now.gaveUp && !isOff) {
      const says = choices.filter(({ id }) => turned.has(id)).map(({ id, name }) => `${name} ${turned.get(id) === true ? 'on' : 'off'}`).join(', ')
      now.saved = onSave((its) => change.edits(its, turned, known), says)
    }
    onClose(now.saved === 'asked' ? undefined : now.way)
  }
  const leave = useEffectEvent(close)
  // Nothing can be changed any more.
  useEffect(() => {
    if (isOff) leave()
  }, [isOff])
  if (!change) return null
  const hung = {
    anchor, isOpen: true, returnTo: () => find() ?? returnTo(),
    onOpenChange: (isOpen: boolean) => {
      if (!isOpen) close()
    },
  }
  const isOther = change.as !== 'some' && change.value(row, known) !== seen
  const pick = (choice: Choice | undefined) => {
    if (choice && change.as === 'one') how.current.saved = onSave((its) => change.edits(its, choice, known), choice.name, { isOther })
  }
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
      for (const type of ['keydown', 'keyup']) has?.dispatchEvent(new globalThis.KeyboardEvent(type, { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }))
      // No line was marked. Then there is nothing to save, and it goes on all the same.
      if (change.as !== 'day') setTimeout(close)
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
            how.current.saved = onSave((some) => change.edits(some, day), sayPlain('day', day, today), { isOther })
          }}
        />
      )
    }
    const add = onAddChoice && column.own && (
      <>
        <MenuRule />
        <MenuItem icon="plus" onAction={() => { if (column.own) onAddChoice(column.own) }}>Another choice…</MenuItem>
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
    // A field of the owner's own can be emptied again. The others say so among their choices.
    const none: Choice | null = column.own && !values.has(null) ? { id: NONE, values: [null], name: 'None', icon: 'close' } : null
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

interface TypedProps {
  row: IssueRow
  column: ShownColumn
  change: Extract<Changes, { as: 'text' | 'number' | 'link' | 'day' | 'yes_no' }>
  drafts: CellDrafts | undefined
  off: string | undefined
  onSave: Save
  onClose: (way?: Way) => void
}

/** A cell that is typed in. What is typed is a draft with each letter. Leaving it saves, as on
    the page of an issue. As long as nothing was typed it shows what somebody else writes there. */
export function Typed({ row, column, change, drafts, off, onSave, onClose }: TypedProps) {
  const there = asTyped(change.value(row))
  const draft = drafts?.of(row.id, column.id)
  const [typed, setTyped] = useState({ text: draft?.text ?? there, from: draft?.from ?? there })
  if (typed.text === typed.from && typed.from !== there) setTyped({ text: there, from: there })
  const isOver = useRef(false)
  const { text, from } = typed

  const lost = useEffectEvent(() => {
    if (isOver.current || text === from) return
    const kept = drafts ? 'It is kept as a draft. ' : ''
    toast({ text: `What you wrote in ${column.name} of ${row.id} wasn’t saved.`, note: `${kept}You wrote: “${text}”`, stays: true, wrong: true })
  })
  // Somebody took the issue away, or the table goes.
  useEffect(() => () => {
    lost()
  }, [])

  const giveUp = (way?: Way) => {
    isOver.current = true
    if (text !== from) drafts?.putAway(row.id, column.id, text)
    onClose(way)
  }
  const commit = (way?: Way, isLeaving = false) => {
    if (isOver.current) return
    if (text === from) {
      giveUp(way)
      return
    }
    // The draft stays, and so does the field: nothing can be saved now.
    if (off !== undefined) return
    const read = readTyped(text, change)
    if ('wrong' in read) {
      toast({ text: read.wrong, wrong: true, ...(isLeaving && { note: `${column.name} of ${row.id} is as it was. You wrote: “${text}”` }) })
      if (isLeaving) giveUp()
      return
    }
    const saved = onSave((its) => change.edits(its, read.to), sayPlain(change.as, read.to, ''), {
      isOther: from !== there,
      then: () => drafts?.putAway(row.id, column.id, text),
    })
    // It is said when the field goes, right after this.
    if (saved === 'gone') return
    isOver.current = true
    onClose(saved === 'asked' ? undefined : way)
  }
  const onBlur = useLeaving(() => {
    commit(undefined, true)
  })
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
        if (way) commit(way)
        else giveUp()
      }}
    >
      <Field
        label={`${column.name} of ${row.id}`} hideLabel look="bare" autoFocus inputRef={place} value={text} off={off}
        {...(change.as === 'number' && { inputMode: 'decimal' as const })}
        onChange={(now) => {
          setTyped({ text: now, from })
          drafts?.write(row.id, column.id, now, from)
        }}
      />
    </div>
  )
}
