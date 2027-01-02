import { useLayoutEffect, useMemo, useRef } from 'react'
import { Button as Handle } from 'react-aria-components/Button'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { Virtualizer } from 'react-aria-components/Virtualizer'
import { Icon } from '../../icons/icon.tsx'
import { useClock } from '../../parts/ago.tsx'
import { IconButton } from '../../parts/button.tsx'
import { ListLayout } from '../../parts/list-layout.ts'
import { Words } from '../../parts/long-words.tsx'
import { toast } from '../../parts/toast.tsx'
import '../../parts/after-drag.ts'
import type { Place } from '../../store/store.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { addsUp, scaleOf, sizeName, summedUp } from '../estimates/scale.ts'
import { MoveGrip, useMoving } from '../table/moving.tsx'
import { placeIn } from './carry.ts'
import { statusesOf, type Group } from './arrange.ts'
import { Look, RowInside } from './row.tsx'
import { useRows, type RowsProps } from './rows.ts'
import type { Known } from './view.ts'
import { groupHead, issues, rowSaid } from './words.tsx'
import './issues.css'

interface ListProps extends RowsProps {
  /** What it is a list of, for VoiceOver. */
  label: string
  onPlace?: ((to: Place) => void) | undefined
  folding?: {
    lines: (Group | IssueRow)[]
    closed: ReadonlySet<string>
    open: readonly Group[]
    focusOn: (id: string) => void
    onFold: (id: string) => void
  } | undefined
}

/** The same lines, in the same order, for the list and for handing on the focus. */
export function listLines(groups: readonly Group[], closed?: ReadonlySet<string>) {
  return groups.flatMap((group): (Group | IssueRow)[] => {
    if (groups.length === 1 && group.of.by === 'nothing') return group.rows
    return closed?.has(group.id) ? [group] : [group, ...group.rows]
  })
}

/** The issues of a view in one long list. Only what is in sight is drawn, so it can have
    thousands. The heads of the groups are lines of the same list: an issue that goes to
    another group stays the same element then, and keeps the focus. */
export function IssueList({ label, folding, onPlace, ...props }: ListProps) {
  const { groups, chosen, known, today, snoozing } = props
  const waiting = props.show.includes('in_status')
  const open = folding?.open ?? groups
  const { around, list } = useRows({ ...props, groups: open }, false, folding)
  const heads = useMemo(() => groups.map(({ id }) => id), [groups])
  const lines = useMemo(() => folding?.lines ?? listLines(groups), [groups, folding?.lines])
  // A cached heading still needs the latest choice, without rebuilding every issue in the list.
  const fold = useRef(folding?.onFold)
  // What the number beside the speech bubble counts, for as long as a row shows one.
  const talkUntil = useMemo(() => open.reduce((latest, { rows }) => rows.reduce((until, { pulls: [pull] }) =>
    pull?.status?.open_conversations && (pull.state === 'open' || pull.state === 'draft') ? Math.max(until, pull.status.valid_until) : until, latest), 0), [open])
  const talks = useClock((now) => talkUntil >= now)
  useLayoutEffect(() => { fold.current = folding?.onFold })
  const taken = useRef<IssueRow | undefined>(undefined)
  const canMove = onPlace !== undefined && props.off === undefined && chosen.size < 2
  const moving = useMoving({
    isDisabled: !canMove,
    keys: useMemo(() => open.flatMap(({ rows }) => rows.map(({ id }) => id)), [open]),
    nameOf: (key) => key,
    onTake: (key) => { taken.current = lines.find((line): line is IssueRow => !('of' in line) && line.id === key) },
    onMove: (keys, to, side) => {
      const row = taken.current
      if (!canMove || !row || keys.size !== 1 || !keys.has(row.id) || to === row.id) return
      const group = open.find(({ rows }) => rows.some((one) => one.id === row.id && one.status === row.status && one.order === row.order))
      const target = lines.findIndex(({ id }) => id === to)
      if (!group || target < 0) {
        toast({ text: `The list changed. Check ${row.id} and try again.` })
        return
      }
      // A gap can be named by either neighbor, including the heading of the next group.
      const gap = target + (side === 'after' ? 1 : 0)
      const at = gap - lines.indexOf(group.rows[0] ?? group)
      // A status can have a different number in each team, as on the board.
      const inStatus = () => {
        if (group.of.by === 'status') return true
        const same = statusesOf(known).find(({ statuses }) => statuses.includes(row.status))?.statuses ?? [row.status]
        return [group.rows[at], group.rows[at - 1]].some((one) => one && same.includes(one.status))
      }
      if (at < 0 || at > group.rows.length || !inStatus()) {
        toast({ text: 'Move the issue within its group and status.' })
        return
      }
      const from = group.rows.findIndex(({ id }) => id === row.id)
      const place = placeIn(group.rows, row, at > from ? at - 1 : at, row.status, true)
      if (place) onPlace(place)
    },
  })
  return (
    <Look value={{ ...props, isChoosing: chosen.size > 0 }}>
      <div className="issue-list-around" {...around}>
        <Virtualizer layout={ListLayout} layoutOptions={{ estimatedRowSize: 40 }} shouldObserveItemSize>
          <GridList aria-label={label} className="issue-list" data-place="issues"
            data-choosing={chosen.size > 0 || undefined} data-movable={canMove || undefined}
            items={lines} dependencies={[known, today, snoozing?.of, waiting, talks, folding?.closed, Boolean(onPlace)]} {...list}
            {...(onPlace && moving)}
            disabledKeys={heads} disabledBehavior={folding ? 'selection' : 'all'}
            onAction={(key) => {
              if (heads.includes(String(key))) folding?.onFold(String(key))
              else list.onAction(key)
            }}>
            {(line) =>
              'of' in line ? (
                <GridListItem id={line.id} textValue={[headSaid(line, known), sumSaid(line, known)].filter((part) => part !== '').join(', ')} className="issue-group">
                  {onPlace && <Handle slot="drag" hidden isDisabled />}
                  {folding && (
                    <IconButton icon="chevron" size={26} iconSize={13} aria-expanded={!folding.closed.has(line.id)}
                      label={`${folding.closed.has(line.id) ? 'Open' : 'Fold'} ${groupHead(line.of, known).title}`}
                      onPress={() => { fold.current?.(line.id) }} />
                  )}
                  <GroupHead group={line} known={known} />
                  <GroupSum group={line} known={known} />
                  {talks && line === groups[0] && <span className="issue-talk-head"><Icon name="comment" size={15} />Open conversations</span>}
                  {waiting && line === groups[0] && <span className="issue-waited-head">In this status for</span>}
                </GridListItem>
              ) : (
                <GridListItem id={line.id} textValue={rowSaid(line, known, today, snoozing?.of.get(line.id), waiting) + sizeSaid(line, known)} className="issue-row" data-issue={line.id}>
                  {({ isSelected }) => (
                    <>
                      {onPlace && <MoveGrip name={line.id} />}
                      <RowInside row={line} isChosen={isSelected} />
                    </>
                  )}
                </GridListItem>
              )
            }
          </GridList>
        </Virtualizer>
      </div>
    </Look>
  )
}

export function sizeSaid({ estimate, team }: IssueRow, known: Known): string {
  const scale = scaleOf(known, team)
  return estimate == null || !scale ? '' : `, estimate ${sizeName(estimate, scale)}`
}

/** What a group comes to, of those issues whose team shows estimates. Nothing if their teams count in different ways. */
const sumOf = ({ rows }: Group, known: Known) => summedUp(addsUp(known, rows) ? rows.flatMap(({ team, estimate }) => (scaleOf(known, team) ? [estimate] : [])) : [])

function sumSaid(group: Group, known: Known): string {
  const { points, without } = sumOf(group, known)
  return [points, without].filter((part) => part !== '').join(', and ')
}

/** "18 points, and 1 without an estimate" */
function GroupSum({ group, known }: { group: Group; known: Known }) {
  const { points, without } = sumOf(group, known)
  if (points === '' && without === '') return null
  return <span className="issue-group-sum">{points !== '' && <strong>{points}{without !== '' && ','}</strong>}{points !== '' && without !== '' && ' and '}{without}</span>
}

function headSaid({ of, rows }: Group, known: Known): string {
  return `${groupHead(of, known).title}, ${issues(rows.length)}`
}

/** The mark, the name and the number of a group. */
export function GroupHead({ group: { of, rows }, known }: { group: Group; known: Known }) {
  const { title, mark } = groupHead(of, known)
  return (
    <>
      {mark}
      <span className="issue-group-title"><Words>{title}</Words></span>{' '}
      <span className="issue-group-count">{rows.length}</span>{' '}
      <span className="unseen">{rows.length === 1 ? 'issue' : 'issues'}</span>
    </>
  )
}
