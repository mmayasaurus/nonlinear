import { use, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { Autocomplete } from 'react-aria-components/Autocomplete'
import { Header } from 'react-aria-components/Header'
import { ListBox, ListBoxItem, ListBoxSection, ListStateContext } from 'react-aria-components/ListBox'
import { Input, SearchField } from 'react-aria-components/SearchField'
import { articles } from '../../guide/articles.ts'
import { Icon } from '../../icons/icon.tsx'
import { Flag, FromOutside, StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { ActionDots, Actions } from '../../parts/actions/actions.tsx'
import { FoundFileLines } from '../../parts/actions/file.tsx'
import { When } from '../../parts/ago.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { Found } from '../../parts/found.tsx'
import { Keys } from '../../parts/keys.tsx'
import { usePaneActive } from '../../parts/panes/active.ts'
import { useVirtualLines } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { number } from '../../parts/number.ts'
import { Segments } from '../../parts/segments.tsx'
import { Title } from '../../parts/title.tsx'
import { isComposing } from '../../parts/composing.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import { useToday } from '../brain/today.ts'
import { fileIcon } from '../files/said.tsx'
import { findArticles, wordsOf } from '../guide/search.ts'
import { About } from '../said/about.tsx'
import { ClaimQuestion } from '../issues/claim-question.tsx'
import type { IssuesProps } from '../issues/issues.tsx'
import { useRowMenu, type RowActions } from '../issues/row-menu.tsx'
import { nothingKnown } from '../issues/view.ts'
import { flagsOf } from '../issues/flags.ts'
import { FlagWords } from '../issues/words.tsx'
import { Around } from '../shell/around.ts'
import { leadsTo } from './leads.ts'
import { MoreFrom } from './short-list.tsx'
import { aboutFile, countOf, hitChoices, inGroups, hitIcons, nameOf, reasons, saidBy, titleOf, whatShows, whoOf, type Found as FoundHits, type HitChoice, type SearchHit } from './hits.ts'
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
  issues?: RowActions & Pick<IssuesProps, 'known' | 'off' | 'snoozing' | 'onEdit'>
  /** Why there is no answer for `words`, in one sentence. */
  problem?: string | undefined
  pending?: boolean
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
  onShowMore?: (sparse: boolean) => void
  onExpand?: () => void
  onGuide?: ((id: string) => void) | undefined
}

/** Search, as a whole page. */
export function Search({ words, onWords, found, problem, marked, onMark, crew, onOpen, onNewIssue, onLeave, issues, ...props }: SearchProps) {
  const today = useToday()
  const isBuilt = use(Around)?.isBuilt ?? (() => true)
  const [ownChoice, setOwnChoice] = useState<HitChoice>('all')
  const choice = props.choice ?? ownChoice
  const setChoice = props.onChoice ?? setOwnChoice
  const typed = words.trim()
  const { hits, isSearching, isNothing, isMore } = whatShows(found, words)
  const answer = isSearching || !typed ? undefined : found.answer
  const groups = inGroups(hits, choice)
  const withGuide = props.onGuide !== undefined
  const articlesHere = useMemo(() => withGuide && typed ? findArticles(articles, typed) : [], [typed, withGuide])
  // The guide comes after all workspace hits, never briefly in their place.
  const guide = choice === 'all' && !isSearching && !isMore ? articlesHere : []
  const total = (answer?.total ?? hits.length) + articlesHere.length
  const busy = isSearching || props.pending === true
  const results = groups.flatMap((group) => group.hits)
  const selected = results.find((one) => one.key === marked) ?? results[0]
  const highlighted = guide.find(({ article }) => `guide ${article.id}` === marked)
  const current = highlighted ? undefined : selected?.hit
  const reading = highlighted ?? (!current ? guide[0] : undefined)
  const by = answer?.more_from ?? []
  const incomplete = isMore || by.length > 0
  const visible = results.length + guide.length
  const filled = visible > 0
  const count = choice === 'all' ? total : visible
  const ranked = props.onShowMore !== undefined
  const keys = [...results.map(({ key }) => key), ...guide.map(({ article }) => `guide ${article.id}`)]
  const choices = ranked ? hitChoices.filter(({ id }) => id === 'all' || id === choice || countOf(hits, id) > 0)
    : hitChoices.filter(({ id }) => id !== 'chats' && id !== 'notes')
  // Whoever comes back finds the line that they left marked, as soon as it is there. After that
  // the mark is theirs, and nothing moves it.
  const [comesBack] = useState(marked)
  const isBack = useRef(false)
  const field = useRef<HTMLInputElement>(null)
  const lines = useVirtualLines(`${choice}\n${words}`, keys, !isSearching)
  const implicit = reading ? `guide ${reading.article.id}` : selected?.key
  useLayoutEffect(() => { if (ranked) lines.cameTo(implicit ?? null) }, [lines, implicit, ranked])
  const list = useRef<HTMLDivElement>(null)
  const load = props.onShowMore
  useLayoutEffect(() => {
    if (!load || !isMore || busy || problem !== undefined) return
    const box = list.current
    if (!box) {
      load(true)
      return
    }
    let asked = false
    const nearEnd = () => {
      if (asked || !box.clientHeight || box.scrollHeight - box.scrollTop - box.clientHeight > 600) return
      asked = true
      load(box.scrollHeight <= box.clientHeight)
    }
    const resize = new ResizeObserver(nearEnd)
    resize.observe(box)
    box.addEventListener('scroll', nearEnd)
    return () => {
      resize.disconnect()
      box.removeEventListener('scroll', nearEnd)
    }
  }, [busy, isMore, load, problem, visible])
  const issueResults = results.filter(({ hit }) => hit.kind === 'issue')
  const shown = issueResults.flatMap(({ hit }) => hit.row ?? [])
  const active = usePaneActive()
  // A new pane starts hidden until Dockview positions it. React Aria tries
  // autoFocus just once, which can be before the input can take the keys.
  const [openedInFront] = useState(active)
  useLayoutEffect(() => {
    const input = field.current
    const layer = input?.closest<HTMLElement>('.dv-render-overlay')
    if (!openedInFront || !input || !layer || layer.style.visibility !== 'hidden') return
    const before = document.activeElement
    const placing = new MutationObserver(() => {
      if (layer.style.visibility === 'hidden') return
      placing.disconnect()
      const has = document.activeElement
      if (!input.closest('[data-background], [inert]') && (has === before || has === document.body || has === input.closest('main'))) {
        input.focus({ preventScroll: true })
      }
    })
    placing.observe(layer, { attributes: true, attributeFilter: ['style'] })
    return () => { placing.disconnect() }
  }, [openedInFront])
  const returnTo = () => field.current
  const menu = useRowMenu({
    ...issues, shown, returnTo, known: issues?.known ?? nothingKnown,
    onOpen: (id, key) => {
      const result = issueResults.find((one) => one.hit.id === id && one.key === key)
      if (result) onOpen(result.hit)
    },
  })
  return (
    <div
      className="search"
      data-ranked={ranked || undefined}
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
          <SearchField aria-label="Search everything" autoFocus={active} className="search-input">
            <Input
              ref={field}
              placeholder="Search everything"
              onKeyDownCapture={(event) => {
                // React Aria sends every key on to the list. There Backspace means "one page
                // back" to WebKit.
                if (event.key === 'Backspace') event.stopPropagation()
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
          </SearchField>
          {words !== '' && <IconButton label="Clear search" icon="close" size={26} iconSize={13} onPress={() => {
            isBack.current = true
            onWords('')
            field.current?.focus()
          }} />}
          <Keys press={['Esc']} />
        </div>
        {answer && <ByWords answer={answer} settings={props.settings} />}
        {typed !== '' && !isNothing && choices.length > 1 && (
          <div className="search-kinds">
            <Segments
              label="Result types"
              size="medium"
              choices={choices.map(({ id, name }) => ({ id, name: `${name} ${number(id === 'all' ? total : countOf(hits, id))}${isMore && id !== 'all' ? '+' : ''}` }))}
              value={choice}
              onChange={setChoice}
            />
            {answer && !answer.by_words_only && (
              <span className="search-how">By words and by meaning <About what="How Search works">You’ll see results with the same words and others that mean nearly the same thing.</About></span>
            )}
          </div>
        )}
        <p className={busy || problem !== undefined || (isNothing && filled) ? 'search-looking' : 'unseen'} role="status">
          {problem !== undefined ? <Words>{problem}</Words> : busy ? 'Searching…' : typed && (count > 0 ? `${String(count)} found` : incomplete ? null : 'No results')}
        </p>
        {(!filled || isNothing) && (
          <div className="search-nothing" data-guide={filled || undefined}>
            {isNothing ? (
              <Empty
                icon="search"
                title={filled ? 'Nothing fits in this workspace.' : ranked ? 'Nothing fits.' : `Nothing found for “${typed}”`}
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
                    {!filled && <Words>{`No results for “${typed}”.`}</Words>}
                    {answer?.closest && <Closest match={answer.closest} words={typed} today={today} onOpen={onOpen} />}
                  </>
                ) : <>Check the spelling or try fewer words. {PLACES} Search skips file contents and Trash.</>}
              </Empty>
            ) : (
              <p>{typed === '' ? ranked ? 'Search issues, comments, pages, attachments, code notes, chats, the shared brain, and the guide. To search work files, use Find files and code in Code.' : PLACES : busy || incomplete || problem !== undefined ? null : 'No matches in this category.'}</p>
            )}
          </div>
        )}
        {filled && (
          <div className="search-split">
            <ListBox ref={list} aria-label="Search results" className="search-hits" data-place="found" shouldFocusWrap>
              {groups.map(({ id, name, hits: some }) => (
                <ListBoxSection key={id} id={id}>
                  <Header className={ranked ? 'unseen' : 'search-group'}>
                    {name}
                    <span>{some.length}</span>
                  </Header>
                  {some.map(({ key, hit }) => {
                    const href = leadsTo(hit, isBuilt, typed)
                    const issue = issues && hit.kind === 'issue' ? hit.row?.id : undefined
                    const name = titleOf(hit)
                    return (
                      <ListBoxItem
                        key={key}
                        id={key}
                        className="search-hit"
                        data-issue={issue}
                        data-tab-href={href}
                        data-actions={!!href || !!issue || undefined}
                        data-preview={(ranked && current === hit) || undefined}
                        textValue={name}
                        onAction={() => { onOpen(hit) }}
                      >
                        <Line hit={hit} words={typed} crew={crew} today={today} isBackRef={active && key === comesBack ? isBack : undefined} lineKey={key} />
                        {issue ? (
                          <span className="row-actions" data-takes-press onPointerDown={(event) => { event.stopPropagation() }} onClick={(event) => { event.stopPropagation() }}>
                            <ActionDots label={`Actions for ${issue}`} open={menu.onMore} />
                          </span>
                        ) : href && (hit.kind === 'file' && hit.file !== null && hit.match ? (
                          <Actions inside name={name} returnTo={returnTo}>
                            <FoundFileLines id={hit.file} version={hit.match.at.version} href={href} />
                          </Actions>
                        ) : <Actions inside name={name} href={href} returnTo={returnTo} />)}
                      </ListBoxItem>
                    )
                  })}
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
      {issues && <ClaimQuestion {...issues} rows={shown} shown={shown} returnTo={returnTo}>{menu.menu}</ClaimQuestion>}
      {by.length > 0 && props.onExpand && <MoreFrom by={by} busy={busy} onExpand={props.onExpand} />}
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
  const who = match ? hit.authors.length ? hit.authors.map(nameOf).join(', ') : kind === 'page' ? undefined : nameOf(hit.by) : whoOf(hit)
  const said = where ?? saidBy(hit)
  const flag = kind === 'issue' && row ? flagsOf(row, today)[0] : undefined
  return (
    <>
      <span className="search-lead">
        {kind === 'issue' && row ? <StatusMark kind={row.status_kind} /> : kind === 'file' ? <Icon name={fileIcon(titleOf(hit))} /> : <Icon name={hitIcons[kind] ?? 'brain'} />}
      </span>
      <span className="search-words">
        <span className="search-title">
          <Title found={words}>{titleOf(hit)}</Title>
          {kind !== 'file' && match?.heading.length ? <small> under <Words>{match.heading.join(' › ')}</Words></small> : null}
          {match && outside && <FromOutside />}
        </span>
        {(snippet !== '' || reported) && (
          <span className="search-where">
            {said !== undefined && <Words>{`${said}: `}</Words>}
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
