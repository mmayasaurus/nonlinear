import { activeMain } from '../../parts/panes/active.ts'
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { articleById, articles, type Article as Written } from '../../guide/articles.ts'
import { chapters } from '../../guide/chapters.ts'
import type { Here } from '../../guide/names.ts'
import { Icon } from '../../icons/icon.tsx'
import { capsFor, capsOfLine, keyGroups } from '../../keys.ts'
import { Button, IconButton, MayBeOff } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import { normalize } from '../../parts/find-words.ts'
import { useGoesAway } from '../../parts/hanging.ts'
import { Keys } from '../../parts/keys.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { useVeilIsGone } from '../../parts/veil-is-gone.ts'
import { counted } from '../said/said.ts'
import { Article } from './article.tsx'
import { findArticles, wordsOf } from './search.ts'
import type { useGuide } from './use-guide.ts'
import './guide.css'

interface PanelProps {
  guide: ReturnType<typeof useGuide>
  at: Here
  canOpen?: ((path: string) => boolean) | undefined
  /** Set while Nonlinear isn't responding: pins a quiet note at the foot of the panel. */
  off?: string | undefined
  /** Opens full search with the typed words. */
  onSearchEverything?: ((typed: string) => void) | undefined
}

export function Panel({ guide, at, canOpen, off, onSearchEverything }: PanelProps) {
  const { article, from, follows, dialog } = guide
  const sign = () => dialog ? document.querySelector<HTMLElement>('.dialog [data-guide-sign]') : activeMain()?.querySelector<HTMLElement>('[data-guide-sign]') ?? null
  const restoreNow = () => guide.restore(sign)
  const restore = useEffectEvent(restoreNow)
  const wasClosed = useEffectEvent(guide.wasClosed)
  // A dialog below can also go by itself, while somebody types here.
  const panel = useGoesAway<HTMLElement>(restoreNow, guide.wasClosed)
  // Clicking the shade or × in WebKit can blur the guide to body before unmount; restore once
  // the panel is gone and ScreenFrame has taken inert off the screen behind it.
  useLayoutEffect(() => {
    const it = panel.current
    return () => {
      if (!wasClosed() || !it || it.contains(document.activeElement)) return
      const has = document.activeElement
      if (has && has !== document.body) return
      queueMicrotask(() => {
        if (it.isConnected) return
        const now = document.activeElement
        if (!now || now === document.body) (restore() ?? activeMain())?.focus()
      })
    }
  }, [panel])
  const close = guide.close
  const field = useRef<HTMLInputElement>(null)
  const [typed, setTyped] = useState('')
  const [browse, setBrowse] = useState(false)
  const defaultChapter = from?.chapter ?? article?.chapter ?? chapters.find((chapter) => articles.some((one) => one.chapter === chapter))
  const [openChapters, setOpenChapters] = useState<ReadonlySet<string>>(() => new Set(defaultChapter ? [defaultChapter] : []))
  const [seen, setSeen] = useState(guide.turn)
  if (seen !== guide.turn) {
    setSeen(guide.turn)
    setTyped('')
    setBrowse(false)
  }
  const searching = normalize(typed) !== ''
  const back = from?.title ?? 'This screen'
  const focusTitle = useRef(false)
  // Only a choice here takes the focus. Following the screen or a dialog never does.
  useLayoutEffect(() => {
    if (!focusTitle.current) return
    focusTitle.current = false
    panel.current?.querySelector('h2')?.focus()
  })
  const choose = (id?: string) => {
    focusTitle.current = true
    setTyped('')
    setBrowse(false)
    guide.open(id)
  }
  const all = () => {
    focusTitle.current = true
    setTyped('')
    setBrowse(true)
    setOpenChapters(new Set(defaultChapter ? [defaultChapter] : []))
  }
  const toggleChapter = (chapter: string) => {
    setOpenChapters((prev) => {
      const next = new Set(prev)
      if (next.has(chapter)) next.delete(chapter)
      else next.add(chapter)
      return next
    })
  }
  const clear = () => {
    field.current?.focus()
    setTyped('')
  }
  const hits = searching ? findArticles(articles, typed) : []
  const view = searching ? 'search' : browse ? 'all' : article?.id
  return (
    <>
      {!dialog && <div className="guide-shade" aria-hidden="true" data-takes-press onClick={close} />}
      <aside
        ref={panel}
        className="guide"
        aria-label="Guide"
        data-react-aria-top-layer={dialog || undefined}
        // A press beside its text means the guide too: the next arrow is for that, and not for a list
        // of the page.
        onClick={() => {
          if (document.activeElement === document.body) panel.current?.querySelector<HTMLElement>('.guide-scroll')?.focus()
        }}
        onKeyDownCapture={(event) => {
          if (event.key !== 'Escape' || !event.currentTarget.contains(event.target as Node)) return
          event.preventDefault()
          event.stopPropagation()
          close()
        }}
      >
        {guide.takesFocus && <TakesFocus inDialog={dialog} onFree={() => {
          panel.current?.querySelector('h2')?.focus()
          guide.tookFocus()
        }} />}
        <div className="guide-top">
          <Field
            type="search"
            label="Search the guide"
            hideLabel
            placeholder="Search the guide"
            look="medium"
            icon="search"
            inputRef={field}
            value={typed}
            onChange={setTyped}
            end={typed && <IconButton label="Clear search" icon="close" size={26} iconSize={13} onPress={clear} />}
          />
          <IconButton label="All articles" icon="docs" onPress={all} />
          <IconButton label="Close guide" icon="close" onPress={close} />
        </div>
        {!searching && (browse || !follows) && (
          <div className="guide-back">
            <Button look="text" icon="chevron" label={`Back to ${back}`} onPress={() => { choose() }}>{back}</Button>
          </div>
        )}
        <Scroller key={view} label="Article text" className="guide-scroll">
          {searching ? hits.length === 0 ? (
            <div className="guide-body guide-nothing">
              <Icon name="search" size={26} color="acc" />
              <h2 tabIndex={-1}>Nothing in the guide matches “<Words>{typed}</Words>”</h2>
              <p>No article mentions those words. Here’s what you can try instead.</p>
              <ul className="guide-options guide-fallbacks">
                <li>
                  <MayBeOff onPress={clear}>
                    <Icon name="search" size={16} color="mut" />
                    <span className="guide-fallback-text">
                      <strong>Try another search</strong>
                      <span className="guide-fallback-sub">Use a shorter term, or the name another app uses (for example, “sprint” or “ticket”).</span>
                    </span>
                    <Icon name="chevron" size={14} color="mut" />
                  </MayBeOff>
                </li>
                <li>
                  <MayBeOff onPress={all}>
                    <Icon name="docs" size={16} color="mut" />
                    <span className="guide-fallback-text">
                      <strong>All articles</strong>
                      <span className="guide-fallback-sub">Read all {articles.length} articles by topic.</span>
                    </span>
                    <Icon name="chevron" size={14} color="mut" />
                  </MayBeOff>
                </li>
                <li>
                  <MayBeOff onPress={() => { choose() }}>
                    <Icon name="help" size={16} color="mut" />
                    <span className="guide-fallback-text">
                      <strong>Back to <Words>{back}</Words></strong>
                      <span className="guide-fallback-sub">Return to the guide for the screen that’s open.</span>
                    </span>
                    <Icon name="chevron" size={14} color="mut" />
                  </MayBeOff>
                </li>
              </ul>
            </div>
          ) : (
            <>
              <div className="guide-count">
                <span>{counted(hits.length, 'article')} for <strong>“<Words>{typed}</Words>”</strong></span>
                <Button look="text" onPress={clear}>Clear search</Button>
              </div>
              <ul className="guide-hits" aria-label="Guide search results">
                {hits.map(({ article: hit, why }) => (
                  <li key={hit.id}>
                    <MayBeOff onPress={() => { choose(hit.id) }}>
                      <strong><Words>{hit.title}</Words><Icon name="chevron" color="mut" size={14} /></strong>
                      <span>{why}</span>
                      <span><Words>{wordsOf(hit).first}</Words></span>
                      <span>{hit.chapter}</span>
                    </MayBeOff>
                  </li>
                ))}
              </ul>
              {onSearchEverything && (
                <div className="guide-everything">
                  <p className="guide-everything-ask">Looking for your own issues or comments?</p>
                  <MayBeOff className="guide-everything-go" onPress={() => { onSearchEverything(typed.trim()) }}>
                    <span>Search everything for “<Words>{typed.trim()}</Words>”</span>
                    <Keys press={capsFor('search')} />
                  </MayBeOff>
                </div>
              )}
            </>
          ) : browse ? (
            <div className="guide-body">
              <h2 tabIndex={-1}>All articles</h2>
              {chapters.map((chapter) => {
                const inChapter = articles.filter((one) => one.chapter === chapter)
                if (inChapter.length === 0) return null
                const isChapterOpen = openChapters.has(chapter)
                return (
                  <section key={chapter} className="guide-chapter">
                    <h3 className="guide-chapter-head">
                      <MayBeOff
                        className="guide-chapter-toggle"
                        aria-expanded={isChapterOpen}
                        onPress={() => { toggleChapter(chapter) }}
                      >
                        <Icon name="chevron" size={14} color="mut" />
                        <span className="guide-chapter-name">{chapter}</span>
                        <span className="guide-chapter-count">{inChapter.length}</span>
                      </MayBeOff>
                    </h3>
                    {isChapterOpen && <ArticleList list={inChapter} choose={choose} currentId={from?.id} embedded />}
                  </section>
                )
              })}
            </div>
          ) : (
            <div className="guide-body">
              {follows && <p className="guide-here">About this screen</p>}
              {article ? (
                <>
                  <Article
                    article={article}
                    at={at}
                    onArticle={choose}
                    canOpen={canOpen}
                    afterFirst={<Actions article={article} choose={choose} />}
                  />
                  {article.related.length > 0 && (
                    <>
                      <h3>Related</h3>
                      <ArticleList list={namedArticles(article.related)} choose={choose} related />
                    </>
                  )}
                </>
              ) : (
                <>
                  <h2 tabIndex={-1}>This screen doesn’t have a guide article yet.</h2>
                  <p>Search the guide or browse all articles.</p>
                  <Button look="text" icon="docs" onPress={all}>All articles</Button>
                </>
              )}
            </div>
          )}
        </Scroller>
        {off !== undefined && (
          <p className="guide-away" role="note">
            The guide is part of this window, so it still works.
          </p>
        )}
      </aside>
    </>
  )
}

function namedArticles(ids: string[]) {
  return ids.map(articleById).filter((one) => one !== undefined)
}

function Actions({ article, choose }: { article: Written; choose: (id: string) => void }) {
  const lines = keyGroups.flatMap(({ lines }) => lines).filter(({ does }) => does.some(({ area }) => article.keys.includes(area)))
  return (
    <>
      {article.does.length > 0 && (
        <>
          <h3>Actions</h3>
          <ArticleList list={namedArticles(article.does)} choose={choose} />
        </>
      )}
      {lines.length > 0 && (
        <>
          <h3>Keyboard shortcuts</h3>
          <ul className="guide-keys">
            {lines.map((line) => <li key={line.words}>{line.words}<Keys press={capsOfLine(line)} /></li>)}
          </ul>
        </>
      )}
    </>
  )
}

function ArticleList({
  list,
  choose,
  related = false,
  currentId,
  embedded = false,
}: {
  list: Written[]
  choose: (id: string) => void
  related?: boolean
  currentId?: string | undefined
  embedded?: boolean
}) {
  return (
    <ul className={related ? 'guide-related' : embedded ? 'guide-options guide-options-embedded' : 'guide-options'}>
      {list.map((one) => {
        const isCurrent = currentId !== undefined && one.id === currentId
        return (
          <li key={one.id}>
            <MayBeOff
              className={isCurrent ? 'guide-current' : undefined}
              aria-current={isCurrent ? 'page' : undefined}
              onPress={() => { choose(one.id) }}
            >
              {related && <Icon name="docs" size={15} color="mut" />}
              <span><Words>{one.title}</Words></span>
              {isCurrent ? (
                <span className="guide-current-tag">This screen</span>
              ) : (
                !related && <Icon name="chevron" size={14} color="mut" />
              )}
            </MayBeOff>
          </li>
        )
      })}
    </ul>
  )
}

/** The command menu and the list of shortcuts hold the focus until they have left the page.
    A dialog that the guide is read beside stays. */
function TakesFocus({ inDialog, onFree }: { inDialog: boolean; onFree: () => void }) {
  const isFree = useVeilIsGone(inDialog ? 1 : 0)
  const free = useEffectEvent(onFree)
  useEffect(() => {
    if (isFree) free()
  }, [isFree])
  return null
}
