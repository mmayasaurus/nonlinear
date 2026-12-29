import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { OurPortrait, Portrait } from '../../icons/portraits.tsx'
import { dayInWords } from '../../parts/ago.tsx'
import { BothValues } from '../../parts/both-values.tsx'
import { Button } from '../../parts/button.tsx'
import { restKeys, type ReturnTo } from '../../parts/hanging.ts'
import { Ask } from '../../parts/popup.tsx'
import { toast } from '../../parts/toast.tsx'
import { words } from '../../store/words.ts'
import type { Edit } from '../../wire/Edit.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { ShownIssues } from '../issues/another.ts'
import { useAsked } from '../issues/claim-question.tsx'
import { endings } from '../issues/ends.ts'
import type { Known } from '../issues/view.ts'
import { asItWouldBe } from './as-it-would-be.ts'
import { inNumbers } from './cells.tsx'
import { TITLE, type Changes, type Plain, type ShownColumn } from './columns.ts'
import { inSentence, type At } from './order.ts'
import { rowsOf } from './rows-of.ts'

// What happens between a value and the one function that hands it out.

/** What changes these issues. It is asked again right before it is sent, with what they say then. */
export type Make = (rows: readonly IssueRow[]) => Edit[]
/** `asked`: a question is open now, so the focus goes nowhere else. `gone`: the issue isn't in the
    table any more, so nothing was saved. */
export type Saved = 'sent' | 'asked' | 'gone'
interface HowSaved {
  /** Somebody else changed the value since the cell was opened. */
  isOther?: boolean
  /** What happens to several, if they don't simply get one value: "get “Bug” and lose “Docs”". */
  gets?: (isOne: boolean) => string
  /** The words as somebody typed them. If they aren't saved, they are said. */
  typed?: string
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
  /** The cell as it is drawn now, or the heading of its column. The table draws only what is in
      sight. */
  find: (cell: At) => HTMLElement | null
  heading: (column: string) => HTMLElement | null
}

/** What something hangs on that is asked for anew each time. */
export function anchorOf(find: () => HTMLElement | null): RefObject<Element | null> {
  return {
    get current() {
      return find()
    },
    set current(_) {
      // Only the table says which one it is.
    },
  }
}

export function sayNotSaved(column: string, id: string, text: string, isKept: boolean) {
  toast({ text: `What you wrote in ${column} of ${id} wasn’t saved.`, note: `${isKept ? 'It is kept as a draft. ' : ''}You wrote: “${text}”`, stays: true, wrong: true })
}

/** The value of a cell in words: "High", "Dec 24", "12". */
function inWords(change: Changes, row: IssueRow, known: Known, all: readonly IssueRow[], today: string): string {
  if (change.as === 'some') return ''
  const value = change.as === 'one' ? change.value(row, known) : change.value(row)
  if (change.as === 'one') return change.choices([row], known, all).find(({ id }) => id === value)?.name ?? 'None'
  return sayPlain(change.as, value, today)
}
export function sayPlain(as: Changes['as'], value: Plain, today: string): string {
  if (value === null || value === '') return 'None'
  if (typeof value === 'number') return inNumbers(value)
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  return as === 'day' ? dayInWords(value, today, 'short') : value
}

interface Asked extends HowSaved {
  cell: Cell
  make: Make
  says: string
}

interface Saving {
  save: (cell: Cell, ...how: Parameters<Save>) => Saved
  /** The cell that is asked about, and its issue as it would be then. */
  pending: (Cell & { row: IssueRow }) | null
  asks: ReactNode
}

/** One issue: if somebody else changed the value meanwhile, both are shown. Several: it is asked
    first, and says how many really change. If a claim would end, the question about that is the
    only one. */
export function useSaving({ its, rows, columns, find, heading }: SavingProps): Saving {
  const { chosen, known, off, today, returnTo, onEdit } = its
  const change = useAsked()
  /** `ids`: all that it is about, from the top down. */
  const [several, setSeveral] = useState<(Asked & { ids: readonly string[] }) | null>(null)
  const [both, setBoth] = useState<Asked | null>(null)
  const at = ({ id, column }: Cell): At => ({ row: id, column })
  const columnOf = (cell: Cell | undefined) => columns.find(({ id }) => id === cell?.column)
  /** Everything goes out here. Only a status ends a claim, and nobody types that. */
  const send = (edits: Edit[], cell: Cell, then?: () => void) => {
    if (edits.length === 0) then?.()
    else if (endings(rows, edits, known).length > 0) change(edits, anchorOf(() => find(at(cell))))
    else onEdit(edits, then)
  }

  const save = (cell: Cell, make: Make, says: string, how: HowSaved = {}): Saved => {
    const column = columnOf(cell)
    const its = column ? rowsOf(cell.id, chosen, rows, column) : []
    if (its.length === 0) return 'gone'
    const edits = make(its)
    const isAsked = endings(rows, edits, known).length > 0
    if (edits.length === 0) {
      if (its.length > 1) toast({ text: `All ${String(its.length)} have that already.` })
    } else if (its.length > 1 && !isAsked) {
      setSeveral({ ...how, cell, make, says, ids: its.map(({ id }) => id) })
      return 'asked'
    } else if (how.isOther) {
      setBoth({ ...how, cell, make, says })
      return 'asked'
    }
    send(edits, cell, how.then)
    return isAsked ? 'asked' : 'sent'
  }

  const now = several ? rows.filter(({ id }) => several.ids.includes(id)) : []
  const edits = several?.make(now) ?? []
  const own = several && now.find(({ id }) => id === several.cell.id)
  /** What the question hangs on: its own row, or the next one that it is about. */
  const on = several && edits.length > 0 ? nextOf(several.cell.id, several.ids, now) : undefined
  const isOver = several !== null && on === undefined
  const bothRow = both && rows.find(({ id }) => id === both.cell.id)
  const bothColumn = columnOf(both?.cell)
  const isBothOver = both !== null && (!bothRow || !bothColumn)

  /** Nobody said yes. Everything is as it was, and what was typed is no draft that nobody sees. */
  const leave = ({ typed, then }: Asked) => {
    setSeveral(null)
    then?.()
    if (typed !== undefined) toast({ text: 'Nothing was changed.', note: `You wrote: “${typed}”`, stays: !isShort(typed) })
  }
  /** A question that went by itself, and why. */
  const [over, setOver] = useState<{ asked: Asked; says: string; isLost: boolean } | null>(null)
  if (several && isOver) {
    setSeveral(null)
    const [first] = now
    setOver({
      asked: several, isLost: !first,
      says: !first ? 'None of these issues is here any more. Nothing was changed.' : `${now.length === 1 ? `${first.id} has` : `All ${String(now.length)} have`} that by now.`,
    })
  }
  if (both && isBothOver) {
    setBoth(null)
    setOver({ asked: both, isLost: true, says: `${both.cell.id} isn’t here any more. Nothing was changed.` })
  }
  useLayoutEffect(() => {
    if (!over) return
    const { asked: { typed, then }, says, isLost } = over
    // Somebody may be pressing a key for what was asked before.
    restKeys()
    // Words whose issue is gone stay a draft: that is what `YouWereWriting` shows.
    if (!isLost) then?.()
    toast({ text: says, ...(isLost && typed !== undefined && { note: `You wrote: “${typed}”`, stays: true }) })
  }, [over])

  // The question hangs on another row when its own one goes. The one before closes then, and that
  // is no answer.
  const latest = useRef<string>(undefined)
  useLayoutEffect(() => {
    latest.current = on
  })
  const back = (cell: Cell): ReturnTo => () => find(at(cell)) ?? returnTo()
  const asks = (
    <>
      {several && on !== undefined && (
        <Several
          key={on}
          {...{ on, off }}
          own={several.cell.id}
          isOwnHere={own !== undefined}
          all={now.length}
          change={edits.length}
          gets={several.gets ?? ((isOne) => `${isOne ? 'gets' : 'get'} “${inOne(several.says)}”`)}
          find={() => find({ row: on, column: several.cell.column }) ?? (own ? null : heading(several.cell.column))}
          returnTo={back({ ...several.cell, id: on })}
          onAnswer={(which) => {
            if (latest.current !== on) return
            latest.current = undefined
            if (which === 'none' || (which === 'one' && !own)) {
              leave(several)
              return
            }
            setSeveral(null)
            // What somebody else put there meanwhile is shown first, as always with one issue.
            if (which === 'one' && own && several.isOther && several.make([own]).length > 0) setBoth(several)
            else send(which === 'one' && own ? several.make([own]) : edits, several.cell, several.then)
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
            // A text can be long. So it stays, and it is said where it is.
            if (both.typed !== undefined) sayNotSaved(bothColumn.name, both.cell.id, both.typed, true)
          }}
          onAnswer={(isMine) => {
            setBoth(null)
            send(isMine ? both.make([bothRow]) : [], both.cell, both.then)
          }}
        />
      )}
    </>
  )
  return { save, asks, pending: several && own ? { ...several.cell, row: asItWouldBe(own, several.make([own]), known) } : null }
}

const isShort = (value: string) => value.length <= 24

/** A short value stays on one line: “A lot”. */
const inOne = (value: string) => (isShort(value) ? value.replaceAll(' ', '\u00a0') : value)

/** The issue itself if it is still here, else the next one below it, else the one above. */
function nextOf(id: string, ids: readonly string[], now: readonly IssueRow[]): string | undefined {
  const i = ids.indexOf(id)
  return [id, ...ids.slice(i + 1), ...ids.slice(0, i).reverse()].find((one) => now.some((row) => row.id === one))
}

interface SeveralProps {
  on: string
  own: string
  isOwnHere: boolean
  /** So many are chosen and still here, and so many of them really change. */
  all: number
  change: number
  gets: (isOne: boolean) => string
  off: string | undefined
  find: () => HTMLElement | null
  returnTo: ReturnTo
  onAnswer: (which: 'all' | 'one' | 'none') => void
}

/** Before a cell changes all issues that are chosen: `TableCell` in docs/mockups. */
function Several({ on, own, isOwnHere, all, change, gets, off, find, returnTo, onAnswer }: SeveralProps) {
  const [anchor] = useState(() => anchorOf(find))
  const isOne = all === 1
  const same = all - change
  const [says, begins, does] = isOne
    ? [`Change ${on}`, `Only ${on} is left.`, `It ${gets(true)}`]
    : [`Change all ${String(all)}`, isOwnHere ? `You picked ${String(all)} issues.` : `The other ${String(all)} are left.`, `They all ${gets(false)}`]
  const gone = isOwnHere ? '' : `${own} isn’t here any more. `
  const already = same > 0 ? ` ${String(same)} of them ${same === 1 ? 'has' : 'have'} it already, so ${String(change)} ${change === 1 ? 'changes' : 'change'}.` : ''
  return (
    <Ask
      title={`${says}?`}
      about={null}
      width={312}
      anchor={anchor}
      isOpen
      returnTo={returnTo}
      onClose={() => {
        onAnswer('none')
      }}
      answers={
        <>
          <Button
            look="primary"
            off={off}
            onPress={() => {
              onAnswer('all')
            }}
          >
            {says}
          </Button>
          {isOwnHere && !isOne ? (
            <Button
              off={off}
              onPress={() => {
                onAnswer('one')
              }}
            >
              Only {own}
            </Button>
          ) : (
            <Button
              onPress={() => {
                onAnswer('none')
              }}
            >
              Leave {isOne ? 'it' : 'them'}
            </Button>
          )}
        </>
      }
    >
      {`${gone}${begins} ${does} here, and one Undo takes it back.${already}`}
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
