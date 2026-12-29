import { GridList, GridListItem } from 'react-aria-components/GridList'
import { Icon } from '../../icons/icon.tsx'
import { Button, IconButton, Lead } from '../../parts/button.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import type { Column, ShownColumn } from './columns.ts'
import { MoveGrip, useMoving } from './moving.tsx'
import './columns-list.css'

interface ColumnsListProps {
  /** Those after the title, from left to right. */
  shown: readonly ShownColumn[]
  /** All others that there are. */
  others: readonly Column[]
  onColumn: (id: string, isOn: boolean) => void
  onMove: (id: string, to: string, place: 'before' | 'after') => void
}

/** In "Display": which columns the table has, and in which order. */
export function ColumnsList({ shown, others, onColumn, onMove }: ColumnsListProps) {
  const hooks = useMoving(
    (key) => shown.find(({ id }) => id === key)?.name ?? '',
    ([key], to, place) => { if (key !== undefined) onMove(key, to, place) },
  )
  const chips = useNextLine()
  return (
    <>
      <div className="issue-display-part">
        <p id="table-columns-shown">Columns, after the name of the issue</p>
        {/* A press on a grip or on "Hide" is for that alone, and Tab goes from one to the other. */}
        <GridList
          aria-labelledby="table-columns-shown" className="table-columns" items={shown} dragAndDropHooks={hooks} keyboardNavigationBehavior="tab"
          renderEmptyState={() => <p className="table-columns-none">Only the name of the issue shows.</p>}
        >
          {({ id, name, sign, icon }) => (
            <GridListItem id={id} textValue={name} className="table-column">
              <MoveGrip name={name} />
              <span className="table-column-sign">{icon ? <Icon name={icon} size={15} color="acc" /> : <Lead icon={sign} size={15} />}</span>
              <span className="table-column-name"><Words>{name}</Words></span>
              <IconButton icon="close" size={26} iconSize={13} label={`Hide ${name}`} onPress={() => { onColumn(id, false) }} />
            </GridListItem>
          )}
        </GridList>
      </div>
      {others.length > 0 && (
        <div className="issue-display-part">
          <p id="table-columns-others">Not in the table</p>
          <ul ref={chips} className="table-chips" aria-labelledby="table-columns-others">
            {others.map(({ id, name }) => (
              <li key={id} data-key={id}>
                <Button size="small" icon={<Icon name="plus" size={13} />} label={`Show ${name}`} onPress={() => { onColumn(id, true) }}>{name}</Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}
