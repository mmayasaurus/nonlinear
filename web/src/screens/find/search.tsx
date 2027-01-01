import { use, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { Autocomplete } from 'react-aria-components/Autocomplete'
import { Header } from 'react-aria-components/Header'
import { ListBox, ListBoxItem, ListBoxSection, ListStateContext } from 'react-aria-components/ListBox'
import { Input, SearchField } from 'react-aria-components/SearchField'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { Flag, FromOutside, StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { When } from '../../parts/ago.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { Found } from '../../parts/found.tsx'
import { Keys } from '../../parts/keys.tsx'
import { useVirtualLines } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { Segments } from '../../parts/segments.tsx'
import { Title } from '../../parts/title.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import { useToday } from '../brain/today.ts'
import { fileIcon } from '../files/said.tsx'
import { ClaimQuestion } from '../issues/claim-question.tsx'
import type { IssuesProps } from '../issues/issues.tsx'
import { useRowMenu, type RowActions } from '../issues/row-menu.tsx'
import { nothingKnown } from '../issues/view.ts'
import { flagsOf } from '../issues/flags.ts'
import { FlagWords } from '../issues/words.tsx'
import { leadsTo } from './leads.ts'
import { aboutFile, countOf, hitChoices, inGroups, MOST, nameOf, saidBy, titleOf, whatShows, whoOf, type Found as FoundHits, type HitChoice, type SearchHit } from './hits.ts'
import './search.css'

export interface SearchProps {
  /** What is typed. It is kept outside, so it is still there after a look at an issue. */
  words: string
  onWords: (words: string) => void
  /** What was found, the best first, and for which words. Ask the server for one more than
      `MOST`, or let it say `more`. Until the answer for `words` is there, the page says that
      it is searching, and shows of the old answer only what fits the new words. */
  found: FoundHits
  issues?: RowActions & Pick<IssuesProps, 'known' | 'off' | 'snoozing' | 'onEdit'>
  /** Why there is no answer for `words`, in one sentence. */
  problem?: string | undefined
  /** The key of the hit that is marked, for whoever comes back to it. Without `onMark` nobody
      keeps it. */
  marked?: string | undefined
  onMark?: ((key: string) => void) | undefined
  /** Which kind of hits shows. Without these two it is forgotten when the page goes. */
  choice?: HitChoice | undefined
  onChoice?: ((choice: HitChoice) => void) | undefined
  crew: readonly CrewView[]
  onOpen: (hit: SearchHit) => void
  /** Without it nothing offers a new issue. */
  onNewIssue?: ((title: string) => void) | undefined
  /** By Esc: back to where somebody came from. */
  onLeave: () => void
}

/** Search, as a whole page. */
export function Search({ words, onWords, found, problem, marked, onMark, crew, onOpen, onNewIssue, onLeave, issues, ...props }: SearchProps) {
  const today = useToday()
  const [ownChoice, setOwnChoice] = useState<HitChoice>('all')
  const choice = props.choice ?? ownChoice
  const setChoice = props.onChoice ?? setOwnChoice
  const typed = words.trim()
  const { hits, isSearching, isNothing, isMore } = whatShows(found, words)
  const groups = inGroups(hits, choice)
  // Whoever comes back finds the line that they left marked, as soon as it is there. After that
  // the mark is theirs, and nothing moves it.
  const [comesBack] = useState(marked)
  const isBack = useRef(false)
  const field = useRef<HTMLInputElement>(null)
  const lines = useVirtualLines(`${choice}\n${words}`, groups.flatMap((group) => group.hits.map(({ key }) => key)), !isSearching)
  const results = groups.find(({ id }) => id === 'issues')?.hits ?? []
  const shown = results.flatMap(({ hit }) => hit.row ?? [])
  const returnTo = () => field.current
  const menu = useRowMenu({
    ...issues, shown, returnTo, known: issues?.known ?? nothingKnown,
    onOpen: (id) => {
      const result = results.find(({ hit }) => hit.id === id)
      if (result) onOpen(result.hit)
    },
  })
  return (
    <div
      className="search"
      onContextMenuCapture={menu.events.onContextMenuCapture}
      onKeyDownCapture={(event) => {
        // The menu can have a search field and a marked line of its own.
        if (!event.currentTarget.contains(event.target as Node)) return
        lines.onKeyDownCapture(event)
        menu.events.onKeyDownCapture(event)
      }}
      // React Aria sends this to the line that it marks. The focus itself stays where one types.
      onFocusCapture={(event) => {
        if (!event.currentTarget.contains(event.target)) return
        lines.onFocusCapture(event)
        const key = event.target.closest<HTMLElement>('[role=option]')?.dataset['key']
        if (key !== undefined) onMark?.(key)
      }}
    >
      <h1 className="unseen">Search</h1>
      <Autocomplete
        inputValue={words}
        onInputChange={(now) => {
          isBack.current = true
          onWords(now)
        }}
      >
        <div className="search-line">
          <Icon name="search" size={19} />
          <SearchField aria-label="Search everything" autoFocus className="search-input">
            <Input
              ref={field}
              placeholder="Search everything"
              onKeyDownCapture={(event) => {
                // React Aria sends every key on to the list. There Backspace means "one page
                // back" to WebKit.
                if (event.key === 'Backspace') event.stopPropagation()
                // By itself the first Esc would only empty the line.
                if (event.key !== 'Escape') return
                event.preventDefault()
                event.stopPropagation()
                onLeave()
              }}
            />
          </SearchField>
          {words !== '' && <IconButton label="Clear search" icon="close" size={26} iconSize={13} onPress={() => {
            isBack.current = true
            onWords('')
            field.current?.focus()
          }} />}
          <Keys press={['Esc']} />
        </div>
        {typed !== '' && !isNothing && (
          <div className="search-kinds">
            <Segments
              label="Result types"
              size="medium"
              // With more than it shows, the count of all is only where it begins.
              choices={hitChoices.map(({ id, name }) => ({ id, name: `${name} ${String(countOf(hits, id))}${isMore && id === 'all' ? '+' : ''}` }))}
              value={choice}
              onChange={setChoice}
            />
          </div>
        )}
        <p className={isSearching ? 'search-looking' : 'unseen'} role="status">
          {isSearching ? (problem === undefined ? 'Searching…' : <Words>{problem}</Words>) : hits.length > 0 && `${isMore ? 'More than ' : ''}${String(hits.length)} found`}
        </p>
        {groups.length > 0 && (
          <ListBox aria-label="Search results" className="search-hits" data-place="found" shouldFocusWrap>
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
                    data-tab-href={leadsTo(hit, () => true)}
                    data-issue={issues && hit.kind === 'issue' ? hit.row?.id : undefined}
                    textValue={titleOf(hit)}
                    onAction={() => {
                      onOpen(hit)
                    }}
                  >
                    <Line hit={hit} words={typed} crew={crew} today={today} isBackRef={key === comesBack ? isBack : undefined} lineKey={key} />
                  </ListBoxItem>
                ))}
              </ListBoxSection>
            ))}
          </ListBox>
        )}
      </Autocomplete>
      {issues && <ClaimQuestion {...issues} rows={shown} shown={shown} returnTo={returnTo}>{menu.menu}</ClaimQuestion>}
      {isMore && groups.length > 0 && <p className="search-more">These are the first {MOST}. Add a word to find the others.</p>}
      {groups.length === 0 && (
        <div className="search-nothing">
          {isNothing ? (
            <Empty
              icon="search"
              title={`Nothing found for “${typed}”`}
              actions={
                onNewIssue && (
                  <Button
                    icon="write"
                    onPress={() => {
                      onNewIssue(typed)
                    }}
                  >
                    <Words>{`New issue called “${typed}”`}</Words>
                  </Button>
                )
              }
            >
              Check the spelling or try fewer words. {PLACES} Search skips file contents and Trash.
            </Empty>
          ) : (
            <p>{typed === '' ? PLACES : isSearching ? null : 'No matches in this category.'}</p>
          )}
        </div>
      )}
    </div>
  )
}

const PLACES = 'Search covers issues, comments, pages, notes in folders, filenames, and the shared brain.'

/** Of anything else it is the shared brain's. */
const leads: Record<string, IconName | undefined> = { issue: 'todo', comment: 'comment', file: 'file', page: 'docs', folder_note: 'folder' }

interface LineProps {
  hit: SearchHit
  words: string
  crew: readonly CrewView[]
  today: string
  lineKey: string
  /** For the line that was marked when somebody left: whether it has its mark again. */
  isBackRef: RefObject<boolean> | undefined
}

function Line({ hit, words, crew, today, lineKey, isBackRef }: LineProps) {
  // It stands in the list, so it can say there which line is marked.
  const manager = use(ListStateContext)?.selectionManager
  useLayoutEffect(() => {
    if (!isBackRef || isBackRef.current || !manager) return
    isBackRef.current = true
    manager.setFocused(true)
    manager.setFocusedKey(lineKey)
  }, [isBackRef, manager, lineKey])
  const { kind, row, where, snippet, at, outside, reported } = hit
  const who = whoOf(hit)
  const said = where ?? saidBy(hit)
  const flag = kind === 'issue' && row ? flagsOf(row, today)[0] : undefined
  return (
    <>
      <span className="search-lead">
        {kind === 'issue' && row ? <StatusMark kind={row.status_kind} /> : kind === 'file' ? <Icon name={fileIcon(snippet)} /> : <Icon name={leads[kind] ?? 'brain'} />}
      </span>
      <span className="search-words">
        <span className="search-title">
          <Title found={words}>{titleOf(hit)}</Title>
        </span>
        {(snippet !== '' || reported) && (
          <span className="search-where">
            {said !== undefined && `${said}: `}
            {kind === 'file' ? <Words>{aboutFile(hit)}</Words> : <Found words={words}>{snippet}</Found>}
            {reported && ' An agent relayed this answer. You haven’t confirmed it yet.'}
          </span>
        )}
      </span>
      {outside && <FromOutside />}
      {flag !== undefined && row && <Flag kind={flag}><FlagWords kind={flag} row={row} /></Flag>}
      <span className="search-who">
        {who !== undefined && (
          <>
            <Portrait name={nameOf(who)} face={crew.find(({ name }) => name === who)?.portrait} owner={who === 'owner'} size={20} />
            <span aria-hidden="true"><Words>{nameOf(who)}</Words></span>
          </>
        )}
      </span>
      <span className="search-when"><When at={at} /></span>
    </>
  )
}
