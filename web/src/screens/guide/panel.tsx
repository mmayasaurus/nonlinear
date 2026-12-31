import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { articleById, articles, type Article as Written } from '../../guide/articles.ts'
import { chapters } from '../../guide/chapters.ts'
import type { Here } from '../../guide/names.ts'
import { Icon } from '../../icons/icon.tsx'
import { capsOfLine, keyGroups } from '../../keys.ts'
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
}

export function Panel({ guide, at, canOpen }: PanelProps) {
  const { article, from, follows, dialog } = guide
  const sign = () => document.querySelector<HTMLElement>(dialog ? '.dialog [data-guide-sign]' : 'main [data-guide-sign]')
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
        if (!now || now === document.body) (restore() ?? document.querySelector('main'))?.focus()
      })
    }
  }, [panel])
  const close = guide.close
  const field = useRef<HTMLInputElement>(null)
  const [typed, setTyped] = useState('')
  const [browse, setBrowse] = useState(false)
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
              <h2>Nothing in the guide matches “<Words>{typed}</Words>”</h2>
              <p>Try a shorter term or a name you know from another app.</p>
              <div className="guide-options">
                <Button look="plain" icon="search" onPress={clear}>Try another search</Button>
                <Button look="plain" icon="docs" onPress={all}>All articles</Button>
                <Button look="plain" icon="chevron" onPress={() => { choose() }}>Back to {back}</Button>
              </div>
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
            </>
          ) : browse ? (
            <div className="guide-body">
              <h2 tabIndex={-1}>All articles</h2>
              {chapters.map((chapter) => {
                const inChapter = articles.filter((one) => one.chapter === chapter)
                return inChapter.length > 0 && (
                  <section key={chapter}>
                    <h3>{chapter}</h3>
                    <ArticleList list={inChapter} choose={choose} />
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

function ArticleList({ list, choose, related = false }: { list: Written[]; choose: (id: string) => void; related?: boolean }) {
  return (
    <ul className={related ? 'guide-related' : 'guide-options'}>
      {list.map((one) => (
        <li key={one.id}>
          <MayBeOff onPress={() => { choose(one.id) }}>
            {related && <Icon name="docs" size={15} color="mut" />}
            <span><Words>{one.title}</Words></span>
            {!related && <Icon name="chevron" size={14} color="mut" />}
          </MayBeOff>
        </li>
      ))}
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
