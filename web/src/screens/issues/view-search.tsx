import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react'
import { Button as Pressed } from 'react-aria-components/Button'
import { Input, SearchField } from 'react-aria-components/SearchField'
import { Icon } from '../../icons/icon.tsx'
import { isKeyFor } from '../../keys.ts'
import { Button, IconButton } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { Words } from '../../parts/long-words.tsx'
import { arrange, rowsBySnooze } from './arrange.ts'
import type { IssuesProps } from './issues.tsx'
import { search } from './search.ts'
import { issues, listed } from './words.tsx'

const NAME = 'Search in this view'

/** Searching inside a view, in its bar: a button, or the field once it is open. `null` is
    closed. ⌘F opens it from anywhere on the screen. Esc empties the field, and then it
    closes it. */
export function ViewSearch({ typed, opener, onType, onClose, onFirst, onPrevious, label = NAME, children }: {
  label?: string
  children?: ReactNode
  onPrevious?: () => void
  typed: string | null
  /** The button that opens it. */
  opener: RefObject<HTMLButtonElement | null>
  onType: (typed: string) => void
  onClose: () => void
  /** To the first hit: by the arrow down, or Enter. If all hits are in folded columns, to the
      first of those, and its column opens. */
  onFirst: () => void
}) {
  const field = useRef<HTMLInputElement>(null)
  // Switching views can mount a new field for a search that's already open.
  const isOpen = typed !== null
  const wasOpen = useRef(isOpen)
  useLayoutEffect(() => {
    if (isOpen && !wasOpen.current) field.current?.focus()
    wasOpen.current = isOpen
  }, [isOpen])
  const open = useEffectEvent((event: KeyboardEvent) => {
    if (!isKeyFor('search-here', event)) return
    // What lies over the screen has the keys.
    if (event.target instanceof Element && event.target.closest('[role=dialog], [role=alertdialog], [role=menu], .pop')) return
    event.preventDefault()
    if (typed === null) onType('')
    field.current?.select()
  })
  useEffect(() => {
    window.addEventListener('keydown', open)
    return () => {
      window.removeEventListener('keydown', open)
    }
  }, [])

  if (typed === null) {
    return (
      <IconButton
        ref={opener}
        icon="search"
        label={label}
        onPress={() => {
          onType('')
        }}
      />
    )
  }
  return (
    <div
      className="issue-search"
      onKeyDown={(event) => {
        // From the button. In the field, the one that empties it doesn't come here.
        if (event.key === 'Escape' && typed !== '') onType('')
        else if (event.key === 'Escape') onClose()
        else if (onPrevious && (event.key === 'ArrowUp' || (event.key === 'Enter' && event.shiftKey && event.target === field.current))) {
          event.preventDefault()
          onPrevious()
        } else if (event.key === 'ArrowDown' || (event.key === 'Enter' && event.target === field.current)) {
          event.preventDefault()
          onFirst()
        }
      }}
    >
      <SearchField aria-label={label} className="issue-search-field" value={typed} onChange={onType}>
        <Icon name="search" size={16} />
        <Input ref={field} />
      </SearchField>
      {children}
      {/* Not in the field: there it would be the one that only empties it. */}
      <Pressed className="issue-search-close" aria-label="Close the search" onPress={onClose}>
        <Icon name="close" size={14} />
      </Pressed>
    </div>
  )
}

/** How many have it, below the bar. The big search looks at all issues, and at their texts.
    `folded` is for a board: how many of them are in columns that are folded, and the names of
    those. Without it somebody sees "1 of 22", and only empty columns. */
export function SearchNote({ typed, found, of, folded, onEverything }: {
  typed: string
  found: number
  of: number
  folded?: { count: number; names: readonly string[] } | undefined
  onEverything?: (() => void) | undefined
}) {
  const word = typed.trim()
  const away = folded?.count ?? 0
  return (
    <div className="issue-search-note">
      <span role="status">
        {word !== '' && (
          <>
            {found === 0 ? 'None' : found} of {issues(of)} {found > 1 ? 'have' : 'has'} “<Words>{word}</Words>” in {found > 1 ? 'them' : 'it'}.
            {away > 0 && (
              <> {found === 1 ? 'It is' : `${away === found ? 'All' : String(away)} of them ${away === 1 ? 'is' : 'are'}`} in <Words>{listed(folded?.names ?? [])}</Words>.</>
            )}
          </>
        )}
      </span>{' '}
      {word !== '' && found > 0 && onEverything && <Button look="text" onPress={onEverything}>Search everything</Button>}
    </div>
  )
}

export function NoHits({ word, onEverything }: { word: string; onEverything: (() => void) | undefined }) {
  return <Empty title={`No issue here has “${word}” in it`} icon="search" actions={onEverything && <Button onPress={onEverything}>Search everything</Button>} />
}

export function NoMatches({ onShowAll }: { onShowAll: () => void }) {
  return <Empty title="No issue fits these filters" icon="filter" actions={<Button onPress={onShowAll}>Show all</Button>} />
}

export type SearchHere = Pick<IssuesProps, 'searchHere' | 'onSearchEverything' | 'snoozing'>

/** Calendar, timeline and map group the results themselves. Keep the full set of rows
    for the filter choices and for checking a drag against the latest dates. */
export function useViewSearch({ rows: all, snoozing, view, today, known, searchHere, onOpen, onSearchEverything }:
  SearchHere & Pick<IssuesProps, 'rows' | 'view' | 'today' | 'known' | 'onOpen'>) {
  const opener = useRef<HTMLButtonElement>(null)
  const rows = useMemo(() => rowsBySnooze(all, view.snoozed, snoozing?.of), [all, view.snoozed, snoozing?.of])
  const place = view.snoozed === 'only' ? all : rows
  const typed = searchHere?.[0] ?? null
  const word = typed?.trim() ?? ''
  const plain = useMemo(() => ({ ...view, layout: 'list', groupBy: 'nothing' } as const), [view])
  const groups = useMemo(() => arrange(search(rows, word), plain, today, known), [rows, word, plain, today, known])
  const matches = useMemo(() => groups.flatMap((group) => group.rows), [groups])
  const inPlace = useMemo(() => arrange(place, { ...plain, filter: [] }, today, known).reduce((sum, group) => sum + group.rows.length, 0), [place, plain, today, known])
  const count = useMemo(() => word ? arrange(rows, plain, today, known).reduce((sum, group) => sum + group.rows.length, 0) : matches.length, [word, matches, rows, plain, today, known])
  const control = searchHere && (
    <ViewSearch typed={typed} opener={opener} onType={searchHere[1]}
      onClose={() => { searchHere[1](null); queueMicrotask(() => opener.current?.focus()) }}
      onFirst={() => { if (matches[0]) onOpen(matches[0].id) }} />
  )
  const onEverything = onSearchEverything && (() => { onSearchEverything(word) })
  const note = word && <SearchNote typed={word} found={matches.length} of={count} onEverything={onEverything} />
  const noHits = word && matches.length === 0 ? <NoHits word={word} onEverything={onEverything} /> : null
  return { groups, matches, inPlace, count, control, note, word, noHits }
}
