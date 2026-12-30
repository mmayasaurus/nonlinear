import { use, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { Autocomplete } from 'react-aria-components/Autocomplete'
import { Header } from 'react-aria-components/Header'
import { ListBox, ListBoxItem, ListBoxSection, ListStateContext } from 'react-aria-components/ListBox'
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
import { useVirtualLines } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { Segments } from '../../parts/segments.tsx'
import { Title } from '../../parts/title.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import { finishes } from '../issues/flags.ts'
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
  /** Whether a hit has no page that shows it, so that `onOpen` folds it out in its place. */
  isFolded?: ((hit: SearchHit) => boolean) | undefined
  /** The one that is folded out: the hit's `id`, and all of its text once that is there. */
  whole?: { id: string; text: string | undefined; problem?: string | undefined } | undefined
  /** Without it nothing offers a new issue. */
  onNewIssue?: ((title: string) => void) | undefined
  /** By Esc: back to where somebody came from. */
  onLeave: () => void
}

/** Search, as a whole page. */
export function Search({ words, onWords, found, problem, marked, onMark, crew, onOpen, isFolded, whole, onNewIssue, onLeave, ...props }: SearchProps) {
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
  const lines = useVirtualLines(`${choice}\n${words}`, groups.flatMap((group) => group.hits.map(({ key }) => key)), !isSearching)
  return (
    <div
      className="search"
      {...lines}
      // React Aria sends this to the line that it marks. The focus itself stays where one types.
      onFocusCapture={(event) => {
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
        <SearchField className="search-line" aria-label="Search everything" autoFocus>
          <Icon name="search" size={19} />
          <Input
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
          <Keys press={['Esc']} />
        </SearchField>
        {typed !== '' && !isNothing && (
          <div className="search-kinds">
            <Segments
              label="What to show"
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
        {/* The keyboard stays in the field, so VoiceOver would hear nothing of it. */}
        <p className="unseen" role="status">{whole && <Words>{whole.text ?? whole.problem ?? ''}</Words>}</p>
        {groups.length > 0 && (
          <ListBox aria-label="What was found" className="search-hits" data-place="found" shouldFocusWrap>
            {groups.map(({ id, name, hits: some }) => (
              <ListBoxSection key={id} id={id}>
                <Header className="search-group">
                  {name}
                  <span>{some.length}</span>
                </Header>
                {some.map(({ key, hit }) => {
                  const folds = isFolded?.(hit) === true
                  return (
                  <ListBoxItem
                    key={key}
                    id={key}
                    className="search-hit"
                    textValue={titleOf(hit)}
                    onAction={() => {
                      onOpen(hit)
                    }}
                  >
                    <Line hit={hit} words={typed} crew={crew} isBackRef={key === comesBack ? isBack : undefined} lineKey={key} folds={folds} whole={folds && whole?.id === hit.id ? whole : undefined} />
                  </ListBoxItem>
                  )
                })}
              </ListBoxSection>
            ))}
          </ListBox>
        )}
      </Autocomplete>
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
              Check how it is spelled, or try one word less. {PLACES} It doesn’t look inside files or in the trash.
            </Empty>
          ) : (
            <p>{typed === '' ? PLACES : isSearching ? null : 'Nothing of this kind has these words.'}</p>
          )}
        </div>
      )}
    </div>
  )
}

const PLACES = 'Search looks in issues, comments, the names of files and the shared brain.'

/** Of anything else it is the shared brain's. */
const leads: Record<string, IconName | undefined> = { issue: 'todo', comment: 'comment', file: 'file' }

interface LineProps {
  hit: SearchHit
  words: string
  crew: readonly CrewView[]
  lineKey: string
  /** For the line that was marked when somebody left: whether it has its mark again. */
  isBackRef: RefObject<boolean> | undefined
  /** It opens in its place. */
  folds: boolean
  whole: SearchProps['whole']
}

function Line({ hit, words, crew, lineKey, isBackRef, folds, whole }: LineProps) {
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
  const isOpen = whole?.text !== undefined || whole?.problem !== undefined
  const flag = row && !finishes(row.status_kind) ? row.flags[0] : undefined
  return (
    <>
      <span className="search-lead">
        {kind === 'issue' && row ? <StatusMark kind={row.status_kind} /> : <Icon name={leads[kind] ?? 'brain'} />}
      </span>
      <span className="search-words">
        {whole?.text === undefined ? (
          <span className="search-title">
            <Title found={words}>{titleOf(hit)}</Title>
          </span>
        ) : (
          <span className="search-whole"><Found words={words}>{whole.text}</Found></span>
        )}
        {whole?.problem !== undefined && <span className="search-where"><Words>{whole.problem}</Words></span>}
        {(snippet !== '' || reported) && (
          <span className="search-where">
            {said !== undefined && (whole?.text === undefined ? `${said}: ` : <>{said}, <When at={at} form="at" />.</>)}
            {whole?.text === undefined && (kind === 'file' ? <Words>{aboutFile(hit)}</Words> : <Found words={words}>{snippet}</Found>)}
            {reported && ' An agent passed this on, and you haven’t confirmed it.'}
          </span>
        )}
      </span>
      {outside && <FromOutside />}
      {kind === 'issue' && flag !== undefined && <Flag kind={flagKind(flag)} />}
      <span className="search-who">
        {who !== undefined && (
          <>
            <Portrait name={nameOf(who)} face={crew.find(({ name }) => name === who)?.portrait} owner={who === 'owner'} size={20} />
            <span aria-hidden="true"><Words>{nameOf(who)}</Words></span>
          </>
        )}
      </span>
      <span className="search-when"><When at={at} /></span>
      {folds && <span className="search-folds" data-open={isOpen || undefined}><Icon name="chevron" size={14} label={isOpen ? 'Enter shows less of it' : 'Enter shows all of it'} /></span>}
    </>
  )
}
