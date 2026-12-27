import { useState } from 'react'
import { Autocomplete } from 'react-aria-components/Autocomplete'
import { Header } from 'react-aria-components/Header'
import { ListBox, ListBoxItem, ListBoxSection } from 'react-aria-components/ListBox'
import { Input, SearchField } from 'react-aria-components/SearchField'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { Flag, flagKind, FromOutside, StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { Found } from '../../parts/found.tsx'
import { Keys } from '../../parts/keys.tsx'
import { Segments } from '../../parts/segments.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import { countOf, hitChoices, inGroups, nameOf, saidBy, titleOf, type HitChoice, type SearchHit } from './hits.ts'
import './search.css'

export interface SearchProps {
  /** What is typed. It is kept outside, so it is still there after a look at an issue. */
  words: string
  onWords: (words: string) => void
  /** What was found for `words`, the best first. While `isSearching`: for what was typed before. */
  hits: readonly SearchHit[]
  isSearching: boolean
  crew: readonly CrewView[]
  onOpen: (hit: SearchHit) => void
  onNewIssue: (title: string) => void
  /** By Esc: back to where somebody came from. */
  onLeave: () => void
}

/** Search, as a whole page. */
export function Search({ words, onWords, hits, isSearching, crew, onOpen, onNewIssue, onLeave }: SearchProps) {
  const [choice, setChoice] = useState<HitChoice>('all')
  const typed = words.trim()
  const groups = typed === '' ? [] : inGroups(hits, choice)
  const isNothing = typed !== '' && !isSearching && hits.length === 0
  return (
    <div className="search">
      <h1 className="unseen">Search</h1>
      <Autocomplete inputValue={words} onInputChange={onWords}>
        <SearchField className="search-line" aria-label="Search everything" autoFocus>
          <Icon name="search" size={19} />
          <Input
            placeholder="Search everything"
            onKeyDownCapture={(event) => {
              // React Aria sends every key on to the list. There Backspace means "one page
              // back" to WebKit.
              if (event.key === 'Backspace') event.stopPropagation()
              // By itself the first Esc would only empty the line.
              if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
              event.preventDefault()
              event.stopPropagation()
              onLeave()
            }}
          />
          <Keys press={['Esc']} />
        </SearchField>
        {typed !== '' && !isNothing && (
          <div className="search-kinds">
            <Segments
              label="What to show"
              size="medium"
              choices={hitChoices.map(({ id, name }) => ({ id, name: `${name} ${String(countOf(hits, id))}` }))}
              value={choice}
              onChange={setChoice}
            />
          </div>
        )}
        <p className="unseen" role="status">
          {typed !== '' && !isSearching && hits.length > 0 && `${String(hits.length)} found`}
        </p>
        {groups.length > 0 && (
          <ListBox aria-label="What was found" className="search-hits" shouldFocusWrap>
            {groups.map(({ id, name, hits: some }) => (
              <ListBoxSection key={id} id={id}>
                <Header className="search-group">
                  {name}
                  <span>{some.length}</span>
                </Header>
                {some.map(({ key, hit }) => (
                  <ListBoxItem
                    key={key}
                    id={key}
                    className="search-hit"
                    textValue={titleOf(hit)}
                    onAction={() => {
                      onOpen(hit)
                    }}
                  >
                    <Line hit={hit} words={typed} crew={crew} />
                  </ListBoxItem>
                ))}
              </ListBoxSection>
            ))}
          </ListBox>
        )}
      </Autocomplete>
      {groups.length === 0 && (
        <div className="search-nothing">
          {isNothing ? (
            <Empty
              icon="search"
              title={`Nothing found for “${typed}”`}
              actions={
                <Button
                  icon="write"
                  onPress={() => {
                    onNewIssue(typed)
                  }}
                >
                  New issue called “{typed}”
                </Button>
              }
            >
              Check how it is spelled, or try one word less. {PLACES} It doesn’t look inside files or in the trash.
            </Empty>
          ) : (
            <p>{typed === '' ? PLACES : isSearching ? 'Searching…' : 'Nothing of this kind has these words.'}</p>
          )}
        </div>
      )}
    </div>
  )
}

const PLACES = 'Search looks in issues, comments, the names of files and the shared brain.'

/** Of anything else it is the shared brain's. */
const leads: Record<string, IconName | undefined> = { issue: 'todo', comment: 'comment', file: 'file' }

function Line({ hit, words, crew }: { hit: SearchHit; words: string; crew: readonly CrewView[] }) {
  const { kind, row, where, snippet, by, at, outside, reported } = hit
  // An issue shows who has it now, and everything else who wrote it.
  const who = kind === 'issue' ? row?.claim?.crew : by
  const said = where ?? saidBy(hit)
  const [flag] = row?.flags ?? []
  return (
    <>
      <span className="search-lead">
        {kind === 'issue' && row ? <StatusMark kind={row.status_kind} /> : <Icon name={leads[kind] ?? 'brain'} />}
      </span>
      <span className="search-words">
        <span className="search-title">
          <Found words={words}>{titleOf(hit)}</Found>
        </span>
        <span className="search-where">
          {said !== undefined && `${said}: `}
          <Found words={words}>{snippet}</Found>
          {reported && ' An agent passed this on, and you haven’t confirmed it.'}
        </span>
      </span>
      {outside && <FromOutside />}
      {kind === 'issue' && flag !== undefined && <Flag kind={flagKind(flag)} />}
      <span className="search-who">
        {who !== undefined && (
          <>
            <Portrait name={nameOf(who)} face={crew.find(({ name }) => name === who)?.portrait} owner={who === 'owner'} size={20} />
            <span aria-hidden="true">{nameOf(who)}</span>
          </>
        )}
      </span>
      <span className="search-when">{at !== undefined && <When at={at} />}</span>
    </>
  )
}
