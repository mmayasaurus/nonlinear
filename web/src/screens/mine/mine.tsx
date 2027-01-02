import { useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactElement, type ReactNode, type Ref } from 'react'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { Icon } from '../../icons/icon.tsx'
import { StatusMark } from '../../icons/marks.tsx'
import { Button } from '../../parts/button.tsx'
import { useChosen } from '../../parts/chosen.ts'
import { Empty } from '../../parts/empty.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { useLines } from '../../parts/lines.ts'
import type { Edit } from '../../wire/Edit.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { useSelected } from '../command/selected.ts'
import { ChangeMenu } from '../issues/change-menu.tsx'
import { ClaimQuestion } from '../issues/claim-question.tsx'
import { isAllAsSent, isOnlyAsSent } from '../issues/edits.ts'
import { InPlace, IssuesStrip } from '../issues/issues.tsx'
import { LookPanel, LookSaid, useLooking, type Looks } from '../issues/look.tsx'
import { Look, RowInside, type RowsLook } from '../issues/row.tsx'
import { SnoozeRow } from '../yours/snoozed-row.tsx'
import { useNoteTrashed } from '../issues/own-changes.ts'
import { leavingHere, useRowMenu, type RowActions } from '../issues/row-menu.tsx'
import { useRows, type RowKey } from '../issues/rows.ts'
import { SeveralBar } from '../issues/several.tsx'
import type { Known, Show } from '../issues/view.ts'
import { rowSaid } from '../issues/words.tsx'
import '../issues/issues.css'
import { Quiet, Screen } from '../panes/panes.tsx'
import './mine.css'

export interface MyIssuesProps extends RowActions, Pick<RowsLook, 'snoozing' | 'onWho' | 'whoIsOpen' | 'why'> {
  beside?: ReactNode
  /** `groupMine` makes these. */
  own: readonly IssueRow[]
  flagged: readonly IssueRow[]
  filed: readonly IssueRow[]
  done: readonly IssueRow[]
  allDone?: boolean
  /** The teams, projects, labels and crew that a row names. */
  known: Known
  /** Like "2026-12-26": for what is overdue. */
  today: string
  /** What shows on each row, from Display. */
  show?: readonly Show[] | undefined
  /** Highlighted search words from in-view search. */
  words?: string | undefined
  /** Nothing: there is no page of an issue yet, and a row leads nowhere. */
  hrefOf?: ((issue: string) => string | undefined) | undefined
  /** Opens an issue. Without it, `hrefOf` makes each row a link instead. */
  onOpen?: ((issue: string) => void) | undefined
  /** Nothing: an issue can't be written yet, and there is no button for it. */
  onNew?: (() => void) | undefined
  /** They go in one call. If it gives a promise, that breaks when the server says no. */
  onEdit: (edits: Edit[], then?: () => void) => unknown
  /** What shows an issue in a look at it, for Space on a row: `LiveLook`. */
  looks?: Looks | undefined
  /** The bar with the filter. */
  bar?: ReactNode
  /** From the search to the first row in the order shown here. */
  focusFirst?: Ref<() => void> | undefined
  /** Instead of the rows, if there are some and the filter lets none of them through. */
  filtered?: ReactNode
  off?: string | undefined
}

interface Sent {
  edit: Edit
  at: number
  isGoing: boolean
}

/** A row without an address is no link. */
const linkTo = (href: string | undefined) => (href === undefined ? {} : { href })

interface Head {
  key: string
  name: string
  mark: ReactElement
  count: number
}

const defaultShow: readonly Show[] = ['priority', 'number', 'who']
/** For so long a line that goes or comes counts as moved by what was pressed here, in ms. */
const OWN = 1000
const nothing = () => undefined

/** "My issues": what the owner owns, flagged or filed. The rows are those of every list of
    issues. The heads of the groups are lines of the same list, so an issue that goes to
    another group stays the same line, and keeps the focus. */
export function MyIssues({ own, flagged, filed, done, allDone, known, today, show = defaultShow, words, why, hrefOf, onOpen, onNew, onEdit, onTrash, onMove, onCopy, onCopyBrief, onCopyBranch, looks, bar, focusFirst, filtered, off, snoozing, onWho, whoIsOpen, beside }: MyIssuesProps) {
  const lines = useMemo(
    () =>
      [
        { key: 'own', name: 'Owned by you', mark: <Icon name="person" size={17} />, rows: own },
        { key: 'flagged', name: 'Flagged by you', mark: <Icon name="flag" size={17} />, rows: flagged },
        { key: 'filed', name: 'Created by you', mark: <Icon name="write" size={17} />, rows: filed },
        { key: 'done', name: allDone ? 'Completed' : 'Completed in the last 2 weeks', mark: <StatusMark kind="done" silent />, rows: done },
      ].flatMap(({ rows, ...head }): (Head | IssueRow)[] => (rows.length === 0 ? [] : [{ ...head, count: rows.length }, ...rows])),
    [own, flagged, filed, done, allDone],
  )
  const make = onNew && <Button look="primary" icon="plus" off={off} onPress={onNew}>New issue</Button>
  const back = useRef<ReturnTo>(null)
  return (
    <Screen title="My issues" sub="Issues you own, flag, or create" right={make}>
      {bar}
      <div className="issues-beside">
        {filtered !== undefined ? <InPlace className="screen-quiet" returnTo={() => back.current?.()}>{filtered}</InPlace> : lines.length === 0 ? (
          <Quiet>
            <Empty icon="person" title="No issues yet">
              Issues you own, flag, or create appear here.
            </Empty>
          </Quiet>
        ) : (
          <Lines ref={back} {...{ lines, focusFirst, known, today, show, words, why, hrefOf, onOpen, onEdit, onTrash, onMove, onCopy, onCopyBrief, onCopyBranch, looks, off, snoozing, onWho, whoIsOpen }} />
        )}
        {beside && <IssuesStrip returnTo={() => back.current?.()}>{beside}</IssuesStrip>}
      </div>
    </Screen>
  )
}

/** A part of its own, because `useLines` begins to listen when the list is there: not before
    the first issue is. */
function Lines({
  lines, known, today, show, words, why, hrefOf, onOpen, onEdit, onTrash, onMove, onCopy, onCopyBrief, onCopyBranch, looks, off, snoozing, onWho, whoIsOpen, focusFirst, ref,
}: Pick<MyIssuesProps, 'known' | 'today' | 'words' | 'why' | 'hrefOf' | 'onOpen' | 'onEdit' | 'onTrash' | 'onMove' | 'onCopy' | 'onCopyBrief' | 'onCopyBranch' | 'looks' | 'off' | 'snoozing' | 'onWho' | 'whoIsOpen' | 'focusFirst'> & { show: readonly Show[]; lines: readonly (Head | IssueRow)[]; ref: Ref<ReturnTo> }) {
  const place = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState<{ what: RowKey; on: string | null } | null>(null)
  const rows = useMemo(() => lines.filter((line): line is IssueRow => !('count' in line)), [lines])
  const shown = useMemo(() => [{ id: 'mine', keys: rows.map(({ id }) => id) }], [rows])
  /** What was sent from here for each issue, and what was put in the trash. */
  const mine = useRef({ sent: new Map<string, { before: IssueRow; edits: Sent[] }>(), trashed: new Map<string, number>() })

  const isOwn = (id: string) => {
    const isLately = (at: number | undefined) => at !== undefined && Date.now() - at <= OWN
    const row = rows.find((one) => one.id === id)
    const its = mine.current.sent.get(id)
    const lately = its?.edits.filter(({ at, isGoing }) => isGoing || isLately(at)).map(({ edit }) => edit) ?? []
    if (!row) {
      // Unflagging, dropping ownership or canceling can take an issue out of My issues at once.
      return isLately(mine.current.trashed.get(id)) || lately.some(({ changes }) => changes.some(({ field }) => field === 'flagged' || field === 'owners' || field === 'status'))
    }
    return its !== undefined && isOnlyAsSent(its.before, row, lately)
  }
  const { line, returnTo, focusBack, focusOn, stayInSight } = useLines({ around: place, shown, isOwn })
  useImperativeHandle(ref, () => returnTo)
  useImperativeHandle(focusFirst, () => () => {
    if (rows[0]) focusOn(rows[0].id)
  })
  useEffect(() => {
    const { sent, trashed } = mine.current
    for (const [id, { edits }] of sent) {
      const row = rows.find((one) => one.id === id)
      if (!row || (!edits.some(({ isGoing }) => isGoing) && isAllAsSent(row, edits.map(({ edit }) => edit)))) sent.delete(id)
    }
    for (const id of trashed.keys()) if (!rows.some((row) => row.id === id)) trashed.delete(id)
  }, [rows])

  const send = (edits: Edit[], then?: () => void) => {
    const { sent } = mine.current
    const these: { id: string; one: Sent }[] = []
    for (const edit of edits) {
      const id = 'issue' in edit.what ? edit.what.issue : undefined
      const before = rows.find((row) => row.id === id)
      if (id === undefined || !before) continue
      const was = sent.get(id)
      const its = was?.edits.some(({ at, isGoing }) => isGoing || Date.now() - at <= OWN) ? was : { before, edits: [] }
      const one = { edit, at: Date.now(), isGoing: false }
      its.edits.push(one)
      these.push({ id, one })
      sent.set(id, its)
    }
    const answer = onEdit(edits, then)
    if (!(answer instanceof Promise)) return
    for (const { one } of these) one.isGoing = true
    answer.then(
      () => {
        for (const { one } of these) Object.assign(one, { isGoing: false, at: Date.now() })
      },
      () => {
        for (const { id, one } of these) {
          const its = sent.get(id)
          if (its) its.edits = its.edits.filter((other) => other !== one)
          if (its?.edits.length === 0) sent.delete(id)
        }
      },
    )
  }

  const { chosen, choose } = useChosen({ shown, isOwn })
  const picked = rows.filter(({ id }) => chosen.has(id))
  useSelected(picked.map(({ id }) => id), () => {
    choose(new Set())
  })
  const wasChosen = useRef(false)
  useEffect(() => {
    if (wasChosen.current) stayInSight()
    wasChosen.current = false
  })

  const looking = useLooking({ looks, rows })
  const { onTrash: trash, snoozing: asleep } = leavingHere({ onTrash, snoozing }, useNoteTrashed(mine))
  const menu = useRowMenu({
    shown: rows, picked, known, off, line, returnTo, onOpen, onMove, onCopy, onCopyBrief, onCopyBranch,
    onTrash: trash, snoozing: asleep, snoozeKey: true, onPreview: looks && looking.panel.onGo,
  })
  const { around, list } = useRows({
    groups: [{ id: 'mine', of: { by: 'nothing' }, rows }],
    known, today, show, showsProject: true, off, returnTo, snoozing,
    onLookKey: looking.onKey,
    onEdit: send,
    chosen,
    onChoose: (ids) => {
      wasChosen.current = true
      choose(ids)
    },
    onOpen: onOpen ?? nothing,
    onChange: (what, row) => {
      setOpen({ what, on: picked.length > 0 ? null : row.id })
    },
  })
  const single = open?.on === undefined || open.on === null ? undefined : rows.find(({ id }) => id === open.on)
  // Its row is gone, or all that were chosen. The menu doesn't come back with them.
  if (open && (open.on === null ? picked.length === 0 : !single)) setOpen(null)
  const { onAction, ...listWithoutAction } = list

  return (
    <ClaimQuestion rows={rows} shown={rows} known={known} onEdit={send} returnTo={returnTo} off={off}>
      <div className="issues-place" ref={place} {...menu.events}>
        <Look value={{ known, today, show, words, why, showsProject: true, onWho, whoIsOpen, onEdit: send, off, returnTo, isChoosing: chosen.size > 0,
          snoozing: asleep, onMore: menu.onMore,
        }}>
          <div className="issue-list-around" {...around}>
            <GridList
              aria-label="My issues"
              className="mine"
              data-place="mine"
              data-choosing={chosen.size > 0 || undefined}
              items={lines}
              dependencies={[known, today, show, words]}
              {...listWithoutAction}
              {...(onOpen && { onAction })}
            >
              {(item) =>
                'count' in item ? (
                  <GridListItem id={`group ${item.key}`} isDisabled textValue={`${item.name}, ${item.count === 1 ? '1 issue' : String(item.count) + ' issues'}`} className="issue-group">
                    {item.mark}
                    <span className="issue-group-title">{item.name}</span> <span className="issue-group-count">{item.count}</span>{' '}
                    <span className="unseen">{item.count === 1 ? 'issue' : 'issues'}</span>
                  </GridListItem>
                ) : (
                  <GridListItem id={item.id} {...linkTo(onOpen ? undefined : hrefOf?.(item.id))} textValue={rowSaid(item, known, today, undefined, show.includes('in_status'))} className="issue-row" data-issue={item.id}>
                    {({ isSelected }) => <RowInside row={item} isChosen={isSelected} />}
                  </GridListItem>
                )
              }
            </GridList>
          </div>
          {looks && <LookSaid>{looking.said}</LookSaid>}
          {looks && looking.row && <LookPanel {...{ looks, known, today, line, returnTo, onOpen }} around={place} {...looking.panel} row={looking.row} />}
        </Look>
        <SeveralBar
          rows={picked}
          {...{ known, onMove, onCopy, off, returnTo }}
          onTrash={trash}
          snoozing={asleep}
          onNone={() => {
            choose(new Set())
          }}
          onGone={() => {
            focusBack()
          }}
          open={open?.on === null ? open.what : null}
          onOpen={(what) => {
            setOpen(what && { what, on: null })
          }}
        />
      </div>
      {menu.menu}
      {open?.what === 'snooze' && asleep && single && (
        <SnoozeRow rows={[single]} anchor={line} {...{ off, returnTo }} snoozing={asleep} onClose={() => { setOpen(null) }} />
      )}
      {open && open.what !== 'snooze' && single && (
        <ChangeMenu
          what={open.what}
          rows={[single]}
          {...{ known, off }}
          anchor={line}
          isOpen
          onOpenChange={() => {
            setOpen(null)
          }}
          returnTo={returnTo}
        />
      )}
    </ClaimQuestion>
  )
}
