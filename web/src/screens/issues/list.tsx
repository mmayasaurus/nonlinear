import { useMemo } from 'react'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { Virtualizer } from 'react-aria-components/Virtualizer'
import { ListLayout } from '../../parts/list-layout.ts'
import { Words } from '../../parts/long-words.tsx'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { sizeName, summedUp } from '../estimates/scale.ts'
import type { Estimates } from '../planning/made-of.ts'
import type { Group } from './arrange.ts'
import { Look, RowInside } from './row.tsx'
import { useRows, type RowsProps } from './rows.ts'
import type { Known } from './view.ts'
import { groupHead, issues, rowSaid } from './words.tsx'
import './issues.css'

interface ListProps extends RowsProps {
  /** What it is a list of, for VoiceOver. */
  label: string
}

/** The issues of a view in one long list. Only what is in sight is drawn, so it can have
    thousands. The heads of the groups are lines of the same list: an issue that goes to
    another group stays the same element then, and keeps the focus. */
export function IssueList({ label, ...props }: ListProps) {
  const { groups, chosen, known, today, snoozing, estimates } = props
  const waiting = props.show.includes('in_status')
  const { around, list } = useRows(props)
  const lines = useMemo(
    () => groups.flatMap((group): (Group | IssueRow)[] => (groups.length === 1 && group.of.by === 'nothing' ? group.rows : [group, ...group.rows])),
    [groups],
  )
  return (
    <Look value={{ ...props, isChoosing: chosen.size > 0 }}>
      <div className="issue-list-around" {...around}>
        <Virtualizer layout={ListLayout} layoutOptions={{ estimatedRowSize: 40 }} shouldObserveItemSize>
          <GridList aria-label={label} className="issue-list" data-place="issues"
            data-choosing={chosen.size > 0 || undefined} items={lines} dependencies={[known, today, snoozing, estimates, waiting]} {...list}>
            {(line) =>
              'of' in line ? (
                <GridListItem id={line.id} isDisabled textValue={[headSaid(line, known), ...(estimates ? [sumSaid(line, estimates.of)] : [])].filter((part) => part !== '').join(', ')} className="issue-group">
                  <GroupHead group={line} known={known} />
                  {estimates && <GroupSum group={line} of={estimates.of} />}
                  {waiting && line === groups[0] && <span className="issue-waited-head">In this status for</span>}
                </GridListItem>
              ) : (
                <GridListItem id={line.id} textValue={rowSaid(line, known, today, snoozing?.of.get(line.id), waiting) + sizeSaid(estimates?.of.get(line.id), estimates?.as)} className="issue-row" data-issue={line.id}>
                  {({ isSelected }) => <RowInside row={line} isChosen={isSelected} />}
                </GridListItem>
              )
            }
          </GridList>
        </Virtualizer>
      </div>
    </Look>
  )
}

const sizeSaid = (size: number | undefined, as: Estimates | undefined) => (size === undefined || !as ? '' : `, estimate ${sizeName(size, as)}`)

function sumSaid({ rows }: Group, of: ReadonlyMap<string, number>): string {
  const { points, without } = summedUp(rows.map(({ id }) => id), of)
  return [points, without].filter((part) => part !== '').join(', and ')
}

/** "18 points, and 1 without an estimate" */
function GroupSum({ group: { rows }, of }: { group: Group; of: ReadonlyMap<string, number> }) {
  const { points, without } = summedUp(rows.map(({ id }) => id), of)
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
