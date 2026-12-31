import { use, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { Autocomplete } from 'react-aria-components/Autocomplete'
import { Header } from 'react-aria-components/Header'
import { ListBox, ListBoxItem, ListBoxSection, ListStateContext } from 'react-aria-components/ListBox'
import { Input, SearchField } from 'react-aria-components/SearchField'
import { articles } from '../../guide/articles.ts'
import { Icon } from '../../icons/icon.tsx'
import { Flag, FromOutside, StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { isComposing } from '../../parts/composing.ts'
import { Empty } from '../../parts/empty.tsx'
import { Found } from '../../parts/found.tsx'
import { Keys } from '../../parts/keys.tsx'
import { useVirtualLines } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { Segments } from '../../parts/segments.tsx'
import { Title } from '../../parts/title.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import { useToday } from '../brain/today.ts'
import { fileIcon } from '../files/said.tsx'
import { findArticles, wordsOf } from '../guide/search.ts'
import { About } from '../said/about.tsx'
import { flagsOf } from '../issues/flags.ts'
import { FlagWords } from '../issues/words.tsx'
import { aboutFile, countOf, hitChoices, inGroups, leads, MOST, nameOf, reasons, saidBy, titleOf, whatShows, whoOf, type Found as FoundHits, type HitChoice, type SearchHit } from './hits.ts'
import { ByWords, CheckedHere, Closest, Preview } from './preview.tsx'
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
  /** Without it nothing offers a new issue. */
  onNewIssue?: ((title: string) => void) | undefined
  /** By Esc: back to where somebody came from. */
  onLeave: () => void
  projects?: readonly ProjectView[]
  settings?: string | undefined
  onShowMore?: () => void
  onExpand?: () => void
  onGuide?: ((id: string) => void) | undefined
}

/** Search, as a whole page. */
export function Search({ words, onWords, found, problem, marked, onMark, crew, onOpen, onNewIssue, onLeave, ...props }: SearchProps) {
  const today = useToday()
  const [ownChoice, setOwnChoice] = useState<HitChoice>('all')
  const choice = props.choice ?? ownChoice
  const setChoice = props.onChoice ?? setOwnChoice
  const typed = words.trim()
  const { hits, isSearching, isNothing, isMore } = whatShows(found, words)
  const answer = isSearching || !typed ? undefined : found.answer
  const groups = inGroups(hits, choice)
  const withGuide = props.onGuide !== undefined
  const articlesHere = useMemo(() => withGuide && typed ? findArticles(articles, typed) : [], [typed, withGuide])
  const guide = choice === 'all' ? articlesHere : []
  const total = hits.length + articlesHere.length
  const results = groups.flatMap((group) => group.hits)
  const selected = results.find((one) => one.key === marked) ?? results[0]
  const highlighted = guide.find(({ article }) => `guide ${article.id}` === marked)
  const current = highlighted ? undefined : selected?.hit
  const reading = highlighted ?? (!current ? guide[0] : undefined)
  const by = answer?.more_from ?? []
  const filled = results.length > 0 || guide.length > 0
  const ranked = props.onShowMore !== undefined
  const keys = [...results.map(({ key }) => key), ...guide.map(({ article }) => `guide ${article.id}`)]
  const choices = ranked ? hitChoices.filter(({ id }) => id === 'all' || id === choice || countOf(hits, id) > 0)
    : hitChoices.filter(({ id }) => id !== 'chats' && id !== 'notes')
  // Whoever comes back finds the line that they left marked, as soon as it is there. After that
  // the mark is theirs, and nothing moves it.
  const [comesBack] = useState(marked)
  const isBack = useRef(false)
  const lines = useVirtualLines(`${choice}\n${words}`, keys, !isSearching)
  return (
    <div
      className="search"
      data-ranked={ranked || undefined}
      onKeyDownCapture={lines.onKeyDownCapture}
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
              // Before an arrow marks a line, Enter opens what the preview shows.
              if (ranked && event.key === 'Enter' && !isComposing(event) && !isSearching && filled && !event.currentTarget.getAttribute('aria-activedescendant')) {
                event.preventDefault()
                event.stopPropagation()
                if (reading) props.onGuide?.(reading.article.id)
                else if (current) onOpen(current)
                return
              }
              // By itself the first Esc would only empty the line.
              if (event.key !== 'Escape') return
              event.preventDefault()
              event.stopPropagation()
              onLeave()
            }}
          />
          <Keys press={['Esc']} />
        </SearchField>
        {answer && <ByWords answer={answer} settings={props.settings} />}
        {typed !== '' && (!isNothing || articlesHere.length > 0) && (
          <div className="search-kinds">
            <Segments
              label="Result types"
              size="medium"
              // With more than it shows, the count of all is only where it begins.
              choices={choices.map(({ id, name }) => ({ id, name: `${name} ${String(id === 'all' ? total : countOf(hits, id))}${isMore && id === 'all' ? '+' : ''}` }))}
              value={choice}
              onChange={setChoice}
            />
            {answer && !answer.by_words_only && (
              <span className="search-how">By words and by meaning <About what="How Search works">You’ll see results with the same words and others that mean nearly the same thing.</About></span>
            )}
          </div>
        )}
        <p className={isSearching ? 'search-looking' : 'unseen'} role="status">
          {isSearching ? (problem === undefined ? 'Searching…' : <Words>{problem}</Words>) : total > 0 && `${isMore ? 'More than ' : ''}${String(total)} found`}
        </p>
        {filled && (
          <div className="search-split">
            <ListBox aria-label="Search results" className="search-hits" data-place="found" shouldFocusWrap>
              {groups.map(({ id, name, hits: some }) => (
                <ListBoxSection key={id} id={id}>
                  <Header className={ranked ? 'unseen' : 'search-group'}>
                    {name}
                    <span>{some.length}</span>
                  </Header>
                  {some.map(({ key, hit }) => (
                    <ListBoxItem
                      key={key}
                      id={key}
                      className="search-hit"
                      data-preview={(ranked && current === hit) || undefined}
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
              {guide.length > 0 && (
                <ListBoxSection id="guide">
                  <Header className="search-group">From the guide</Header>
                  {guide.map(({ article, why }) => (
                    <ListBoxItem
                      key={article.id} id={`guide ${article.id}`} textValue={article.title}
                      className="search-hit" data-preview={reading?.article === article || undefined}
                      onAction={() => { props.onGuide?.(article.id) }}
                    >
                      <Icon name="help" color="acc" />
                      <span className="search-words">
                        <Title found={typed}>{article.title}</Title>
                        <span className="search-where"><Words>{why}</Words></span>
                      </span>
                    </ListBoxItem>
                  ))}
                </ListBoxSection>
              )}
            </ListBox>
            {current?.match && (
              <Preview
                key={selected?.key}
                hit={current}
                match={current.match}
                words={typed}
                today={today}
                project={props.projects?.find((one) => one.id === current.project)?.name}
                onOpen={() => { onOpen(current) }}
              />
            )}
            {reading && (
              <section className="search-preview" aria-label="Preview">
                <div className="search-open">From the guide <Button size="snug" onPress={() => { props.onGuide?.(reading.article.id) }}>Open in Guide</Button></div>
                <div className="search-preview-words">
                  <h2><Words>{reading.article.title}</Words></h2>
                  <p><Found words={typed}>{wordsOf(reading.article).first}</Found></p>
                </div>
              </section>
            )}
          </div>
        )}
      </Autocomplete>
      {by.length > 0 && props.onExpand && (
        <div className="search-more">
          {by.map(([author, n]) => <span key={author}><Words>{`${String(n)} more from ${nameOf(author)}`}</Words></span>)}
          <Button look="text" onPress={props.onExpand}>Show them</Button>
        </div>
      )}
      {isMore && (props.onShowMore
        ? <div className="search-more"><Button look="text" again onPress={props.onShowMore}>Show more results</Button></div>
        : groups.length > 0 && <p className="search-more">These are the first {MOST}. Add a word to find the others.</p>)}
      {!filled && (
        <div className="search-nothing">
          {isNothing ? (
            <Empty
              icon="search"
              title={ranked ? 'Nothing fits.' : `Nothing found for “${typed}”`}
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
              {ranked ? (
                <>
                  <Words>{`No results for “${typed}”.`}</Words>
                  {answer?.closest && <Closest match={answer.closest} words={typed} today={today} onOpen={onOpen} />}
                </>
              ) : <>Check the spelling or try fewer words. {PLACES} Search skips file contents and Trash.</>}
            </Empty>
          ) : (
            <p>{typed === '' ? ranked ? 'Search issues, comments, pages, files, code notes, chats, the shared brain, and the guide.' : PLACES : isSearching ? null : 'No matches in this category.'}</p>
          )}
        </div>
      )}
    </div>
  )
}

const PLACES = 'Search covers issues, comments, pages, notes in folders, filenames, and the shared brain.'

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
  const { match } = hit
  const who = match ? hit.authors.length ? hit.authors.map(nameOf).join(', ') : nameOf(hit.by) : whoOf(hit)
  const said = where ?? saidBy(hit)
  const flag = kind === 'issue' && row ? flagsOf(row, today)[0] : undefined
  return (
    <>
      <span className="search-lead">
        {kind === 'issue' && row ? <StatusMark kind={row.status_kind} /> : kind === 'file' ? <Icon name={fileIcon(titleOf(hit))} /> : <Icon name={leads[kind] ?? 'brain'} />}
      </span>
      <span className="search-words">
        <span className="search-title">
          <Title found={words}>{titleOf(hit)}</Title>
          {kind !== 'file' && match?.heading.length ? <small> under <Words>{match.heading.join(' › ')}</Words></small> : null}
          {match && outside && <FromOutside />}
        </span>
        {(snippet !== '' || reported) && (
          <span className="search-where">
            {said !== undefined && `${said}: `}
            {kind === 'file' ? <Words>{aboutFile(hit)}</Words> : <Found words={words}>{match ? `“${snippet}”` : snippet}</Found>}
            {reported && ' An agent relayed this answer. You haven’t confirmed it yet.'}
          </span>
        )}
      </span>
      {match && (
        <span className="search-explains">
          <strong>{reasons[match.why]}</strong>
          {who && <Words>{who}</Words>}
          <When at={at} />
          <CheckedHere {...{ match, today }} />
        </span>
      )}
      {!match && outside && <FromOutside />}
      {flag !== undefined && row && <Flag kind={flag}><FlagWords kind={flag} row={row} /></Flag>}
      {!match && <span className="search-who">
        {who !== undefined && (
          <>
            <Portrait name={nameOf(who)} face={crew.find(({ name }) => name === who)?.portrait} owner={who === 'owner'} size={20} />
            <span aria-hidden="true"><Words>{nameOf(who)}</Words></span>
          </>
        )}
      </span>}
      {!match && <span className="search-when"><When at={at} /></span>}
    </>
  )
}
