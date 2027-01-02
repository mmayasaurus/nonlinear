import { activeScreen } from '../../parts/panes/active.ts'
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { Keys } from '../../parts/keys.tsx'
import { useThrowAway } from '../../parts/thrown-away.ts'
import { isSuggestion } from '../../store/pages.ts'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import type { NewPage } from '../../wire/NewPage.ts'
import { Panes, Quiet, useStaysOpen } from '../panes/panes.tsx'
import { Problem, useSending } from '../panes/sending.tsx'
import { Refused } from '../said/refused.tsx'
import { Article, type ArticleProps } from './article.tsx'
import { NewPageButtons, WikiHome, type WikiHomeProps } from './home.tsx'
import type { OldVersions, OpenPage, PageChanges, PageLine } from './made-of.ts'
import type { PlaceOfPage } from './moving.ts'
import { PageTree, type PageTreeProps, type PageTreeRef } from './page-tree.tsx'
import { fromTop, insideOf, inGroups, inTree, nextTo } from './tree.ts'
import { Versions } from './versions.tsx'
import './docs.css'

export interface PagesProps extends PageChanges, Pick<PageTreeProps, 'homeName' | 'homeHref' | 'isHome' | 'onHome' | 'files' | 'onFile' | 'folded' | 'onFold'> {
  /** "Wiki home", which stands in the place of the page. `null`: it is another screen, and `onHome` leads there. */
  home: Omit<WikiHomeProps, 'onList'> | null
  /** What the project is called. */
  project?: string | undefined
  /** The pages of this project, each list of siblings in its order. */
  pages: readonly PageLine[]
  /** The page that the address names. `null`: none. Then a wide window shows the first one, and a
      narrow one the list. */
  open: number | null
  newFromHome?: { id: number; seen: () => void } | undefined
  onOpen: (page: number) => void
  /** What there is of a page, and what is being written in it. It is a hook of the store, and is
      called for one page at a time. `needsAbout`: what stands behind "About this page", too. */
  usePage: (page: number, needsAbout: boolean) => OpenPage
  /** Whether "About this page" is open. It is closed at first, and stays as it was for the next page. */
  isAboutOpen: boolean
  onAbout: (isOpen: boolean) => void
  /** Makes a page at the top of the list with this name, and gives back which one it is. As the
      others that change something, it ends in the sentence of the server if that says no. */
  onNew: (name: string, choices: Pick<NewPage, 'private' | 'parent'>) => Promise<number>
  canChoose?: boolean
  /** Puts a page somewhere else in the list. `isShown`: whoever did it sees where it went. */
  onMove?: ((page: number, to: PlaceOfPage, isShown: boolean) => Promise<void>) | undefined
  /** Whether all versions of the open page show, in the place of the list and the page. The head of
      the project is quiet then (`isQuiet`): "Put this one back" is what to press. */
  isVersionsOpen: boolean
  onVersions: (isOpen: boolean) => void
  /** All versions of the page, and one of them beside the page as it is now. It is a hook of the
      store. `null`: none is asked for yet. */
  usePageVersions: (page: number, version: number | null) => OldVersions
  /** Where a page is, for a link to it by its name. */
  hrefOf: (page: PageLine) => string
  /** The names of all agents who could look after a page. */
  crew: readonly string[]
  /** What the agents call the owner. Its first letter is on the owner's mark. */
  ownerName: string
  /** The `portrait` of a crew member, by name. */
  faceOf: (name: string) => string | null
  /** Why nothing can be changed now. What is being written can still be written. */
  off?: string | undefined
}

/** What a page is called until somebody has given it a name: right after it is made. */
const NEW = 'New page'

/** The name of the page that is open, or its place, which hands the focus on once that is here. */
const placeOfPage = () => {
  const place = activeScreen().querySelector<HTMLElement>('.docs-open')
  return place?.querySelector<HTMLElement>('.docs-name-words') ?? place
}

/** The pages of one project: the list of them at the left, and the page that is open. It goes
    below the head of the project. */
export function Pages(props: PagesProps) {
  const { pages, open, onOpen, onNew, off } = props
  const { shared, own: ownPages } = useMemo(() => inGroups(pages), [pages])
  /** From top to bottom, as the list shows them. */
  const listed = useMemo(() => [...fromTop(shared), ...fromTop(ownPages)], [shared, ownPages])
  /** As they lie in each other, whoever sees them. They go along with each other that way. */
  const whole = useMemo(() => inTree(pages), [pages])
  /** The page that was open last. Without one in the address it stays, as long as it is there. */
  const [last, setLast] = useState(open)
  if (open !== null && open !== last) setLast(open)
  /** The wiki home shows. It has the place of a page, and none is marked in the list. */
  const isHome = props.isHome && open === null
  const kept = last !== null && pages.some(({ id }) => id === last) ? last : null
  const shown = useStaysOpen(open === null ? (kept === null ? null : String(kept)) : String(open), pages.length === 0 ? undefined : String(listed[0]?.id))
  /** With little room: somebody looks at the list, and the page waits behind it. */
  const [isAtList, setAtList] = useState(false)
  /** What the address names. */
  const named = isHome ? 'home' : open
  const [wasNamed, setWasNamed] = useState(named)
  if (named !== wasNamed) {
    setWasNamed(named)
    if (isAtList) setAtList(false)
  }
  if (props.isVersionsOpen && isAtList) setAtList(false)
  const openPage = (page: number) => {
    setAtList(false)
    onOpen(page)
  }
  const openHome = () => {
    setAtList(false)
    props.onHome()
  }
  const list = useRef<PageTreeRef>(null)
  const left = useRef<HTMLElement>(null)
  /** The page that was made here last. */
  const [fresh, setFresh] = useState<number | null>(null)
  /** Those that were put away here. */
  const own = useRef(new Set<number>())
  /** The one that was put away last. */
  const [goneHere, setGoneHere] = useState<number | null>(null)
  /** The line of the list that has the focus once the list is there. */
  const wantsLine = useRef<number | null>(null)
  const wantsHome = useRef(false)
  useLayoutEffect(() => {
    if (wantsHome.current) {
      list.current?.focusOn('home')
      wantsHome.current = false
    }
    if (wantsLine.current !== null) {
      list.current?.focusOn(wantsLine.current)
      wantsLine.current = null
    }
  })
  const at = isAtList ? null : open
  const now = useRef({ open, at, listed })
  useLayoutEffect(() => {
    now.current = { open, at, listed }
  })
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('new')
  /** The very first page is being made. It is in the list before the answer is here. */
  const [isFirst, setFirst] = useState(false)
  const make = (parent: number | null, onlyMe: boolean) => {
    const from = at
    setFirst(pages.length === 0)
    send('new', async () => {
      const made = await onNew(NEW, { parent, private: onlyMe })
      // Whoever went to another page meanwhile stays there.
      if (now.current.at !== from) return
      setFresh(made)
      openPage(made)
    })
  }
  const refused = problem !== undefined && <Refused what="Couldn’t create the page.">{problem}</Refused>
  // Unless somebody else took the last one away: then the page says so, with what was being written.
  // And the first one waits for its answer, or it would open like one of somebody else.
  const isNothing = (pages.length === 0 && (open === null || open === goneHere)) || (isFirst && isSending && open === null)
  // In a narrow window the list goes when a page is opened in it, and the focus with it. The page
  // has it then: a new one has it already, at its name.
  const before = useRef(named)
  useLayoutEffect(() => {
    const now = isAtList ? null : named
    const isOpened = before.current === null && now !== null
    before.current = now
    const [has, its] = [document.activeElement, left.current]
    if (!isOpened || !its || its.checkVisibility() || (has !== document.body && !its.contains(has))) return
    // If the page isn't here yet, its place has the focus until then, and hands it on.
    const place = its.parentElement?.querySelector<HTMLElement>('.docs-open')
    ;(place?.querySelector<HTMLElement>('.docs-name-words') ?? place)?.focus()
  }, [named, isAtList])

  const id = shown === null || isHome || isNothing ? null : Number(shown)
  const name = pages.find((page) => page.id === id)?.name
  const isLost = props.isVersionsOpen && name === undefined
  const closeVersions = useEffectEvent(() => {
    props.onVersions(false)
  })
  // The page went while its versions showed. The next one shows itself, and not its versions.
  useEffect(() => {
    if (isLost) closeVersions()
  }, [isLost])
  const buttons = { isSending, off, onMake: () => { make(null, false) }, onPrivate: props.canChoose ? () => { make(null, true) } : undefined }
  if (isNothing && !props.files.length) {
    return <None actions={<><NewPageButtons primary {...buttons} />{refused}</>} />
  }
  const linked = (to: string) => {
    const matches = pages.filter((one) => one.name === to)
    return matches.length === 1 && matches[0] ? props.hrefOf(matches[0]) : undefined
  }
  if (props.isVersionsOpen && id !== null && name !== undefined) {
    return (
      <Versions
        key={id}
        page={id}
        name={name}
        usePageVersions={props.usePageVersions}
        onPutBack={props.onPutBack}
        onClose={() => {
          props.onVersions(false)
        }}
        pages={linked}
        ownerName={props.ownerName}
        faceOf={props.faceOf}
        returnTo={placeOfPage}
        off={off}
      />
    )
  }
  const isAtPage = named !== null && !isAtList && (!isNothing || isHome)
  const inside = id === null ? [] : insideOf(whole, id)
  return (
    <Panes>
      <section ref={left} className="docs-list" data-behind={isAtPage || undefined} aria-label="Pages">
        <PageTree
          ref={list}
          tree={shared}
          own={ownPages}
          open={id}
          onOpen={openPage}
          {...{ homeName: props.homeName, homeHref: props.homeHref, files: props.files, onFile: props.onFile, folded: props.folded, onFold: props.onFold }}
          isHome={isHome}
          onHome={openHome}
          isOwn={(page) => own.current.has(page)}
          {...{ pages, whole, off }}
          onMove={props.onMove && ((page, to) => props.onMove?.(page, to, true) ?? Promise.resolve())}
        />
        <div className="docs-list-foot">
          {refused}
          <NewPageButtons {...buttons} />
          {props.onMove && pages.length > 1 && <p className="docs-list-hint">Drag, or press <Keys press={['⌥↑']} /> <Keys press={['⌥↓']} /> to move.</p>}
        </div>
      </section>
      <div className="docs-open" tabIndex={-1} data-behind={!isAtPage || undefined}>
        {(isHome || isNothing) && props.home && (
          <WikiHome
            {...props.home}
            onList={() => {
              setAtList(true)
              // Its line has the focus there, as that of a page has.
              wantsHome.current = true
            }}
          />
        )}
        {id !== null && (
          <Opened
            key={id}
            {...props}
            id={id}
            inside={inside.length}
            places={props.onMove && { list: fromTop(whole), inside: inside.map((page) => page.id), onPut: (parent) => props.onMove?.(id, { parent, above: null }, false) ?? Promise.resolve() }}
            linked={linked}
            onList={() => {
              setAtList(true)
              // The list comes, and the button goes with the page.
              wantsLine.current = id
            }}
            onInside={() => { make(id, false) }}
            onPrivateInside={props.canChoose ? () => { make(id, true) } : undefined}
            isNew={fresh === id || props.newFromHome?.id === id}
            onSeen={() => {
              if (fresh === id) setFresh(null)
              if (props.newFromHome?.id === id) props.newFromHome.seen()
            }}
            returnTo={() => {
              // In a narrow window the list isn't there. The name of the next page has the focus,
              // or the place of the page, which hands it on once that is here.
              if (left.current?.checkVisibility() === false) return placeOfPage()
              // It is still there, and somebody pressed a link to another one: that has it then.
              if (now.current.open !== id && now.current.listed.some((page) => page.id === id)) return placeOfPage()
              const next = nextTo(listed, id, inside)[0] ?? listed[0]
              if (!next) return null
              list.current?.focusOn(next.id)
              // The line has it by now, unless it is far down and isn't drawn yet. Then the
              // page has the focus for a moment, and the list hands it on.
              const has = document.activeElement
              return has instanceof HTMLElement && has.dataset['key'] === String(next.id) ? has : null
            }}
            onGo={() => {
              own.current.add(id)
              setGoneHere(id)
              for (const page of inside) own.current.add(page.id)
              // Whoever went to another page meanwhile stays there.
              if (now.current.open !== open) return
              const here = new Set(now.current.listed.map((page) => page.id))
              const next = nextTo(listed, id, inside).find((page) => here.has(page.id))
              if (next) openPage(next.id)
            }}
          />
        )}
      </div>
    </Panes>
  )
}

interface OpenedProps extends PagesProps {
  onInside: () => void
  onPrivateInside: (() => void) | undefined
  id: number
  linked: (name: string) => string | undefined
  onList: () => void
  inside: number
  places: ArticleProps['places']
  isNew: boolean
  onSeen: () => void
  /** Where the focus goes if the page goes while somebody is in it: to the next one in the list. */
  returnTo: ReturnTo
  /** Somebody here put it in the trash, and the server has done it. */
  onGo: () => void
}

function Opened({ id, linked, onGo, usePage, onVersions, ...props }: OpenedProps) {
  const opened = usePage(id, props.isAboutOpen)
  const { page, name, text, writing } = opened
  const fieldOf = (where: string) => (where === 'name' ? name : where === 'text' ? text : undefined)
  /** Everything that is written here and nowhere else, once the page has gone. */
  const written = {
    ...writing.drafts,
    ...Object.fromEntries(Object.entries({ name, text }).flatMap(([where, one]) => (one.isWritten ? [[where, { from: '', text: one.value }]] : []))),
  }
  const write = (where: string, words: string, from: string) => {
    const field = fieldOf(where)
    if (field) field.onChange(words)
    else writing.write(where, words, from)
  }
  const throwAway = (where: string) => {
    const field = fieldOf(where)
    if (field) field.reset()
    else writing.throwAway(where)
  }
  // Here, and not in the page: its Undo stays when somebody else puts the page in the trash.
  const drop = useThrowAway({ drafts: written, write, throwAway, between: (where) => (where === 'name' ? ' ' : '\n\n') })
  if (page === undefined) return opened.problem ? <Problem>{opened.problem}</Problem> : <p className="docs-waits" aria-busy="true">Opening the page…</p>
  if (page === null) {
    return (
      <div className="docs-gone">
        <YouWereWriting
          drafts={written}
          gone={(where) => (where === 'name' ? 'the name of a page that’s no longer available' : where === 'text' ? 'on a page that’s no longer available' : isSuggestion(where) ? 'Suggestion for a page that’s no longer available' : 'about a page that’s no longer available')}
          write={write}
          throwAway={throwAway}
          drop={drop}
        />
        <Quiet>
          <Empty icon="file" color="mut" title="This page is no longer available" actions={<Button href="/trash">Open Trash</Button>}>
            The page may be in Trash. You can restore it there.
          </Empty>
        </Quiet>
      </div>
    )
  }
  return (
    <Article
      {...props}
      {...opened}
      page={page}
      pages={opened.linked ?? linked}
      drop={drop}
      onVersions={() => {
        onVersions(true)
      }}
      onTrash={async () => {
        await props.onTrash(id)
        onGo()
      }}
    />
  )
}

/** No page yet: what pages are for, and how to start one. */
function None({ actions }: { actions: ReactNode }) {
  // If somebody else makes the first page, the button goes. The list has one like it.
  const box = useGoesAway<HTMLDivElement>(() => activeScreen().querySelector<HTMLElement>('.docs-list-foot button'))
  return (
    <div ref={box} className="docs-none">
      <Quiet>
        <Empty
          icon="docs"
          title="No pages yet"
          actions={actions}
          note={
            <>
              Your agents can read and edit pages.
              <br />
              If a page is only for you, no agent sees it.
            </>
          }
        >
          Document how things work, decisions, and discoveries. A page can include lists, tables, pictures, and other pages.
        </Empty>
      </Quiet>
    </div>
  )
}
