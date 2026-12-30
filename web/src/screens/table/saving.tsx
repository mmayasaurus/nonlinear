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
import { issues, statusOf } from '../issues/words.tsx'
import { asItWouldBe } from './as-it-would-be.ts'
import { inNumbers } from './cells.tsx'
import { TITLE, type Changes, type Plain, type ShownColumn } from './columns.ts'
import { inSentence, type At } from './order.ts'
import { rowsOf } from './rows-of.ts'
import { asTyped } from './typed.ts'

// What happens between a value and the one function that hands it out.

/** What changes these issues. It is asked again right before it is sent, with what they say then. */
export type Make = (rows: readonly IssueRow[]) => Edit[]
/** `asked`: a question is open now, so the focus goes nowhere else. `gone`: the issue isn't in the
    table any more, so nothing was saved. */
export type Saved = 'sent' | 'asked' | 'gone'
/** What each issue held when somebody opened a cell or typed the first letter. */
export type Seen = ReadonlyMap<string, Plain>
interface HowSaved {
  /** What each issue held before somebody changed it, to tell whether an agent changed it meanwhile. */
  seen?: Seen
  /** What happens to several, if they don't simply get one value: "get “Bug” and lose “Docs”". */
  gets?: (isOne: boolean) => string
  /** The words as somebody typed them. If they aren't saved, they are said. */
  typed?: string
  /** For what was typed: the server has it, or somebody chose what was there. Only then it isn't a
      draft any more. */
  then?: () => void
}
export type Save = (make: Make, says: string, how?: HowSaved) => Saved

/** The comparable value of a cell, in the same form as a draft's `from` for typed fields. */
export function seenValue(change: Changes, row: IssueRow, known: Known): Plain {
  if (change.as === 'some') return null
  if (change.as === 'one') return change.value(row, known)
  if (change.as === 'text' || change.as === 'number' || change.as === 'link') return asTyped(change.value(row))
  return change.value(row)
}

function isOther(row: IssueRow, change: Changes | undefined, seen: Seen | undefined, known: Known): boolean {
  if (!change || change.as === 'some' || !seen?.has(row.id)) return false
  return seenValue(change, row, known) !== seen.get(row.id)
}

/** Splits the issues that still differ into those that stayed as seen and those an agent changed. */
function splitChanged(targets: readonly IssueRow[], make: Make, change: Changes | undefined, seen: Seen | undefined, known: Known) {
  const same: IssueRow[] = []
  const other: IssueRow[] = []
  for (const row of targets) {
    // Already has the wanted value: nothing to change, and nothing to ask about.
    if (make([row]).length === 0) continue
    if (isOther(row, change, seen, known)) other.push(row)
    else same.push(row)
  }
  return { same, other }
}

type Cell = Pick<At, 'column'> & { id: string }

interface SavingProps {
  its: ShownIssues
  rows: readonly IssueRow[]
  columns: readonly ShownColumn[]
  /** The cell as it is drawn now, or the heading of its column. The table draws only what is in
      sight. */
  find: (cell: At) => HTMLElement | null
  heading: (column: string) => HTMLElement | null
  /** Why a row doesn't show any more, in a sentence. */
  whereIs: (id: string) => string
  /** A question about this issue opens. */
  onAsk: (id: string) => void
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

// The table draws some cells outside the window and behind the fixed headings and columns.
function inSight(cell: HTMLElement | null) {
  const table = cell?.closest('.table')
  if (!cell || !table) return false
  const box = table.getBoundingClientRect()
  const top = box.top + table.clientTop
  const left = box.left + table.clientLeft
  const { scrollPaddingTop, scrollPaddingLeft } = getComputedStyle(table)
  const rect = cell.getBoundingClientRect()
  const x = (rect.left + rect.right) / 2
  const y = (rect.top + rect.bottom) / 2
  return rect.width > 0 && rect.height > 0
    && y >= top + (Number.parseFloat(scrollPaddingTop) || 0) && y <= top + table.clientHeight
    && x >= left + (Number.parseFloat(scrollPaddingLeft) || 0) && x <= left + table.clientWidth
}

export function sayNotSaved(column: string, id: string, text: string, isKept: boolean) {
  toast({ text: `What you wrote in ${column} of ${id} wasn’t saved.`, note: `${isKept ? 'It is kept as a draft. ' : ''}You wrote: “${text}”`, stays: true, wrong: true })
}

/** The value of a cell in words: "High", "Dec 24", "12". */
function inWords(change: Changes, row: IssueRow, known: Known, all: readonly IssueRow[], today: string): string {
  if (change.as === 'some') return ''
  if (change.as === 'text') return asTyped(change.value(row))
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
  /** The name of its column, which can go while it is asked. */
  name: string
  make: Make
  says: string
}

interface BothAsked extends Asked {
  /** Whether the words are still kept in `drafts` for this issue. */
  isKept: boolean
}

interface Closed {
  asked: Asked
  says: string
  isLost: boolean
  note?: string
}

interface Saving {
  save: (cell: Cell, ...how: Parameters<Save>) => Saved
  /** The cell that is asked about, and its issue as it would be then. */
  pending: (Cell & { row: IssueRow }) | null
  /** The issue in whose row a question hangs now. */
  askedOf: string | undefined
  asks: ReactNode
}

/** One issue: if somebody else changed the value meanwhile, both are shown. Several: it is asked
    first, and says how many really change. A question about a claim can stand in for that
    only when it covers the whole change. */
export function useSaving({ its, rows, columns, find, heading, whereIs, onAsk }: SavingProps): Saving {
  const { chosen, known, off, today, returnTo, onEdit } = its
  const change = useAsked()
  /** `ids`: all that it is about, from the top down. */
  const [several, setSeveral] = useState<(Asked & { ids: readonly string[] }) | null>(null)
  const [both, setBoth] = useState<readonly BothAsked[]>([])
  /** The issue about whose claim it is asked. That question is the one of all lists. */
  const [claimOf, setClaimOf] = useState<string>()
  const currentRows = useRef(rows)
  useLayoutEffect(() => {
    currentRows.current = rows
  }, [rows])
  const at = ({ id, column }: Cell): At => ({ row: id, column })
  const columnOf = (cell: Cell | undefined) => columns.find(({ id }) => id === cell?.column)
  /** Everything goes out here. Only a status ends a claim, and nobody types that. */
  const send = (edits: Edit[], cell: Cell, then?: () => void) => {
    const ends = endings(rows, edits, known)
    const [first] = ends
    if (edits.length === 0) then?.()
    else if (first) {
      // Choose once. A claim can be far outside the rows the table draws.
      const here = inSight(find(at(cell)))
      const claimed = here && ends.some(({ row }) => row.id === cell.id)
        ? cell.id
        : ends.find(({ row }) => inSight(find({ row: row.id, column: cell.column })))?.row.id
      const inEdits = edits.some(({ what }) => 'issue' in what && what.issue === cell.id)
      let on = claimed ?? (here && inEdits ? cell.id : undefined)
      const held = on ?? first.row.id
      onAsk(held)
      setClaimOf(held)
      const anchor = anchorOf(() => {
        // An issue that comes back is no longer part of this question.
        if (on !== undefined && !currentRows.current.some((row) => row.id === on)) on = undefined
        return on === undefined ? heading(cell.column) : find({ row: on, column: cell.column })
      })
      change(edits, anchor, { then: () => { setClaimOf(undefined) } })
    } else onEdit(edits, then)
  }

  /** Keeps what each issue held when the question began, unless the editor already noted it. */
  const baseSeen = (targets: readonly IssueRow[], field: Changes | undefined, given?: Seen): Seen | undefined => {
    if (!field || field.as === 'some') return undefined
    const map = new Map(given)
    for (const row of targets) if (!map.has(row.id)) map.set(row.id, seenValue(field, row, known))
    return map
  }

  /** Sends what stayed as seen, and sends whatever an agent changed meanwhile to `<Both>`. */
  const apply = (targets: readonly IssueRow[], asked: Asked, askSeveral: boolean): Saved => {
    const { same, other } = splitChanged(targets, asked.make, columnOf(asked.cell)?.change, asked.seen, known)
    const sameEdits = asked.make(same)
    const endsClaim = endings(rows, sameEdits, known).length > 0
    // A claim on a row that goes to Both says nothing about the other rows.
    if (askSeveral && (!endsClaim || other.length > 0)) {
      onAsk(asked.cell.id)
      setSeveral({ ...asked, ids: targets.map(({ id }) => id) })
      return 'asked'
    }
    const ownInSame = same.some(({ id }) => id === asked.cell.id)
    const ownInOther = other.some(({ id }) => id === asked.cell.id)
    if (!ownInSame && !ownInOther) asked.then?.()
    if (sameEdits.length > 0) send(sameEdits, asked.cell, ownInSame ? asked.then : undefined)
    if (other.length > 0) {
      const { then, ...rest } = asked
      const added: BothAsked[] = other.map((row) => {
        const isOwn = row.id === asked.cell.id
        return { ...rest, cell: { id: row.id, column: asked.cell.column }, ...(isOwn && then && { then }), isKept: isOwn && then !== undefined }
      })
      if (!endsClaim && added[0]) onAsk(added[0].cell.id)
      setBoth((prev) => [...prev, ...added])
      return 'asked'
    }
    return endsClaim ? 'asked' : 'sent'
  }

  const save = (cell: Cell, make: Make, says: string, how: HowSaved = {}): Saved => {
    const column = columnOf(cell)
    const targets = column ? rowsOf(cell.id, chosen, rows, column) : []
    if (targets.length === 0) return 'gone'
    const edits = make(targets)
    const name = column?.name ?? ''
    if (edits.length === 0) {
      if (targets.length > 1) toast({ text: `All ${String(targets.length)} have that already.` })
      how.then?.()
      return 'sent'
    }
    const seen = baseSeen(targets, column?.change, how.seen)
    const asked: Asked = { ...how, ...(seen && { seen }), name, cell, make, says }
    return apply(targets, asked, targets.length > 1)
  }

  const now = several ? rows.filter(({ id }) => several.ids.includes(id)) : []
  const edits = several?.make(now) ?? []
  const own = several && now.find(({ id }) => id === several.cell.id)
  /** What the question hangs on: its own row, or the next one that it is about. */
  const on = several && edits.length > 0 ? nextOf(several.cell.id, several.ids, now) : undefined
  const isOver = several !== null && on === undefined

  /** Nobody said yes. Everything is as it was, and what was typed is no draft that nobody sees. */
  const leave = (asked: NonNullable<typeof several>, byItself: boolean) => {
    const { typed, then } = asked
    setSeveral(null)
    then?.()
    if (byItself) toast({ text: 'The question closed by itself. Nothing was changed.', note: about(asked), stays: typed !== undefined && !isShort(typed) })
    else if (typed !== undefined) toast({ text: 'Nothing was changed.', note: `You wrote: “${typed}”`, stays: !isShort(typed) })
  }
  /** What was asked, for whoever didn't see it go. */
  const about = (asked: NonNullable<typeof several>) => {
    const isOne = asked.ids.length === 1
    return `It was about “${asked.name}”: ${issues(asked.ids.length)} ${getsOf(asked)(isOne)}.`
  }
  /** Every question that went by itself in this render, and why. */
  const [over, setOver] = useState<readonly Closed[]>([])
  const closed: Closed[] = []
  if (several && isOver) {
    setSeveral(null)
    const [first] = now
    closed.push({
      asked: several, isLost: !first, ...(!first && { note: about(several) }),
      says: !first ? `None of these issues ${its.rows.some(({ id }) => several.ids.includes(id)) ? 'shows in this table' : 'is here'} any more. Nothing was changed.` : `${now.length === 1 ? `${first.id} has` : `All ${String(now.length)} have`} that by now.`,
    })
  }
  const stillBoth: BothAsked[] = []
  for (const one of both) {
    const row = rows.find(({ id }) => id === one.cell.id)
    const column = columnOf(one.cell)
    if (!row || !column) {
      closed.push({ asked: one, isLost: true, says: `${row ? 'The column is gone.' : whereIs(one.cell.id)} Nothing was changed.` })
    } else if (one.make([row]).length === 0) {
      closed.push({ asked: one, isLost: false, says: `${row.id} has that by now.` })
    } else {
      stillBoth.push(one)
    }
  }
  if (stillBoth.length < both.length) setBoth(stillBoth)
  if (closed.length > 0) setOver(closed)
  useLayoutEffect(() => {
    if (over.length === 0) return
    // Somebody may be pressing a key for what was asked before.
    restKeys()
    for (const { asked: { typed, then }, says, isLost, note } of over) {
      // Words whose issue is gone stay a draft: that is what `YouWereWriting` shows.
      if (!isLost) then?.()
      toast({ text: says, ...(note !== undefined && { note }), ...(isLost && typed !== undefined && { note: `${note === undefined ? '' : `${note} `}You wrote: “${typed}”`, stays: true }) })
    }
  }, [over])

  const [currentBoth] = stillBoth
  const bothRow = currentBoth && rows.find(({ id }) => id === currentBoth.cell.id)
  const bothColumn = columnOf(currentBoth?.cell)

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
          where={own ? null : whereIs(several.cell.id)}
          picked={several.ids.length}
          all={now.length}
          change={edits.length}
          gets={getsOf(several)}
          find={() => find({ row: on, column: several.cell.column }) ?? (own ? null : heading(several.cell.column))}
          returnTo={back({ ...several.cell, id: on })}
          onAnswer={(which, byItself = false) => {
            if (latest.current !== on) return
            latest.current = undefined
            if (which === 'none' || (which === 'one' && !own)) {
              leave(several, byItself)
              return
            }
            setSeveral(null)
            apply(which === 'one' && own ? [own] : now, several, false)
          }}
        />
      )}
      {currentBoth && !claimOf && bothRow && bothColumn?.change && (
        <Both
          key={`${currentBoth.cell.id}:${currentBoth.cell.column}`}
          row={bothRow}
          column={bothColumn}
          there={bothColumn.id === 'status' ? statusOf(bothRow, known) : inWords(bothColumn.change, bothRow, known, its.rows, today)}
          mine={bothColumn.change.as === 'text' ? currentBoth.typed?.trim() ?? '' : currentBoth.says}
          off={off}
          returnTo={back(currentBoth.cell)}
          onClose={() => {
            setBoth((prev) => prev.filter((one) => one !== currentBoth))
            // A text can be long. So it stays, and it is said where it is.
            if (currentBoth.typed !== undefined) sayNotSaved(bothColumn.name, currentBoth.cell.id, currentBoth.typed, currentBoth.isKept)
          }}
          onAnswer={(isMine) => {
            setBoth((prev) => prev.filter((one) => one !== currentBoth))
            send(isMine ? currentBoth.make([bothRow]) : [], currentBoth.cell, currentBoth.then)
          }}
        />
      )}
    </>
  )
  return { save, asks, askedOf: several ? on : (claimOf ?? currentBoth?.cell.id), pending: several && own ? { ...several.cell, row: asItWouldBe(own, several.make([own]), known) } : null }
}

const isShort = (value: string) => value.length <= 24

/** A short value stays on one line: “A lot”. */
const inOne = (value: string) => (isShort(value) ? value.replaceAll(' ', '\u00a0') : value)

/** What it does to them: "get “A lot”". */
const getsOf = ({ gets, says }: Asked) => gets ?? ((isOne: boolean) => `${isOne ? 'gets' : 'get'} “${inOne(says)}”`)

/** The issue itself if it is still here, else the next one below it, else the one above. */
function nextOf(id: string, ids: readonly string[], now: readonly IssueRow[]): string | undefined {
  const i = ids.indexOf(id)
  return [id, ...ids.slice(i + 1), ...ids.slice(0, i).reverse()].find((one) => now.some((row) => row.id === one))
}

interface SeveralProps {
  on: string
  own: string
  /** Why the row of `own` doesn't show any more. `null`: it does. */
  where: string | null
  /** So many were chosen when it was asked. */
  picked: number
  /** So many are chosen and still here, and so many of them really change. */
  all: number
  change: number
  gets: (isOne: boolean) => string
  off: string | undefined
  find: () => HTMLElement | null
  returnTo: ReturnTo
  onAnswer: (which: 'all' | 'one' | 'none', byItself?: boolean) => void
}

/** Before a cell changes all issues that are chosen: `TableCell` in docs/mockups. */
function Several({ on, own, where, picked, all, change, gets, off, find, returnTo, onAnswer }: SeveralProps) {
  const [anchor] = useState(() => anchorOf(find))
  const isOwnHere = where === null
  const isOne = all === 1
  const same = all - change
  const [says, begins, does] = isOne
    ? [`Change ${on}`, `Only ${on} is left.`, `It ${gets(true)}`]
    : [`Change all ${String(all)}`, isOwnHere ? `You picked ${String(picked)} issues${all < picked ? `, and ${String(all)} of them are left` : ''}.` : `The other ${String(all)} are left.`, `They all ${gets(false)}`]
  const gone = isOwnHere ? '' : `${where} `
  const already = same > 0 ? ` ${String(same)} of them ${same === 1 ? 'has' : 'have'} it already, so ${String(change)} ${change === 1 ? 'changes' : 'change'}.` : ''
  return (
    <Ask
      title={`${says}?`}
      about={null}
      width={312}
      anchor={anchor}
      isOpen
      returnTo={returnTo}
      onClose={(byItself) => {
        onAnswer('none', byItself)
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
