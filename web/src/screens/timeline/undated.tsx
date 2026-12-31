import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Button as Pressed } from 'react-aria-components/Button'
import { ProjectMark, StatusMark } from '../../icons/marks.tsx'
import { Button } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { Keys } from '../../parts/keys.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Popup } from '../../parts/popup.tsx'
import { Title } from '../../parts/title.tsx'
import { toast } from '../../parts/toast.tsx'
import type { ProjectView } from '../../wire/ProjectView.ts'
import { markOf } from '../calendar/day.tsx'
import type { PlannedRow } from '../calendar/moves.ts'
import type { Known } from '../issues/view.ts'
import { issues as counted, statusOf } from '../issues/words.tsx'

interface UndatedMenuProps {
  project: ProjectView | null
  rows: readonly PlannedRow[]
  known: Known
  off?: string | undefined
  returnTo?: ReturnTo | undefined
  onOpen: (id: string) => void
  onSetDates: (row: PlannedRow, anchor: Element | null) => void
}

/** Searchable popover for a project's undated issues on the timeline, with inline "Set dates…". */
export function UndatedMenu({ project, rows, known, off, returnTo, onOpen, onSetDates }: UndatedMenuProps) {
  const [isOpen, setIsOpen] = useState(false)
  const trigger = useRef<HTMLSpanElement>(null)
  const words = `${String(rows.length)} without dates`
  return (
    <span ref={trigger} className="timeline-loose-trigger">
      <Popup
        label={`${counted(rows.length)} without dates`}
        side="bottom start"
        width={456}
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        returnTo={returnTo}
        button={<Button look="quiet" size="small">{words}</Button>}
      >
        {(close) => (
          <UndatedInside
            project={project}
            rows={rows}
            known={known}
            off={off}
            onOpen={(id) => {
              close()
              onOpen(id)
            }}
            onSetDates={(row) => {
              close()
              onSetDates(row, trigger.current)
            }}
          />
        )}
      </Popup>
    </span>
  )
}

interface InsideProps {
  project: ProjectView | null
  rows: readonly PlannedRow[]
  known: Known
  off: string | undefined
  onOpen: (id: string) => void
  onSetDates: (row: PlannedRow) => void
}

const ITEM_HEIGHT = 34

function UndatedInside({ project, rows, known, off, onOpen, onSetDates }: InsideProps) {
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<string | null>(null)
  const [below, setBelow] = useState(0)
  const listRef = useRef<HTMLUListElement>(null)

  const filtered = useMemo(() => {
    const clean = query.trim().toLowerCase()
    if (clean === '') return rows
    return rows.filter((row) => row.id.toLowerCase().includes(clean) || row.title.toLowerCase().includes(clean))
  }, [rows, query])

  const active = filtered.find(({ id }) => id === picked) ?? filtered[0]

  const measureBelow = useCallback(() => {
    const list = listRef.current
    if (!list) {
      setBelow(0)
      return
    }
    const remaining = list.scrollHeight - list.scrollTop - list.clientHeight
    setBelow(remaining > 4 ? Math.ceil(remaining / ITEM_HEIGHT) : 0)
  }, [])

  useLayoutEffect(() => {
    measureBelow()
  }, [filtered.length, measureBelow])

  const step = (by: 1 | -1, shouldFocus: boolean) => {
    if (filtered.length === 0) return
    const index = active ? filtered.indexOf(active) : -1
    const next = filtered[(index + by + filtered.length) % filtered.length]
    if (!next) return
    setPicked(next.id)
    const rowEl = listRef.current?.querySelector<HTMLElement>(`[data-row="${next.id}"]`)
    rowEl?.scrollIntoView({ block: 'nearest' })
    if (shouldFocus) rowEl?.querySelector<HTMLElement>('.timeline-loose-open')?.focus()
  }

  const askDates = (row: PlannedRow | undefined) => {
    if (!row) return
    if (off !== undefined) toast({ text: off })
    else onSetDates(row)
  }

  return (
    <div
      className="timeline-loose-pop"
      onKeyDown={(event) => {
        if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault()
          step(event.key === 'ArrowDown' ? 1 : -1, true)
        } else if ((event.key === 'd' || event.key === 'D') && !event.metaKey && !event.ctrlKey && !event.altKey) {
          event.preventDefault()
          askDates(active)
        }
      }}
    >
      <div className="timeline-loose-head">
        <ProjectMark color={project?.color} size={15} />
        <strong className="timeline-loose-project"><Words>{project?.name ?? 'No project'}</Words></strong>
        <span className="timeline-loose-count">{rows.length} without dates</span>
        <div className="timeline-loose-find">
          <Field
            label="Find an issue without dates"
            hideLabel
            look="medium"
            icon="search"
            placeholder="Search issues"
            autoFocus
            value={query}
            onChange={setQuery}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault()
                step(event.key === 'ArrowDown' ? 1 : -1, false)
              } else if (event.key === 'Enter') {
                if (active) {
                  event.preventDefault()
                  onOpen(active.id)
                }
              } else if (event.key === 'Escape') {
                if (query !== '') {
                  event.preventDefault()
                  setQuery('')
                } else {
                  event.continuePropagation()
                }
              } else {
                event.continuePropagation()
              }
            }}
          />
        </div>
      </div>
      {filtered.length === 0 ? (
        <p className="timeline-loose-empty">No undated issues match “{query.trim()}”.</p>
      ) : (
        <ul ref={listRef} className="timeline-loose-list" aria-label="Issues without dates" onScroll={measureBelow}>
          {filtered.map((row) => {
            const isActive = active?.id === row.id
            return (
              <li
                key={row.id}
                className="timeline-loose-row"
                data-row={row.id}
                data-active={isActive || undefined}
                onMouseEnter={() => { setPicked(row.id) }}
              >
                <Pressed
                  className="timeline-loose-open"
                  onFocus={() => { setPicked(row.id) }}
                  onPress={() => { onOpen(row.id) }}
                >
                  <StatusMark kind={markOf(row)} name={statusOf(row, known)} size={15} />
                  <span className="timeline-loose-id">{row.id}</span>
                  <span className="timeline-loose-title"><Title lines={1}>{row.title}</Title></span>
                </Pressed>
                <span className="timeline-loose-set">
                  <Button
                    look="secondary"
                    size="small"
                    off={off}
                    onFocus={() => { setPicked(row.id) }}
                    onPress={() => { onSetDates(row) }}
                  >
                    Set dates…
                  </Button>
                </span>
              </li>
            )
          })}
        </ul>
      )}
      <p className="timeline-loose-foot">
        {below > 0 && `${String(below)} more below · `}
        Press <Keys press={['D']} /> to set dates.
      </p>
    </div>
  )
}
