import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { toast } from '../../parts/toast.tsx'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import { Panes, Quiet, useStaysOpen } from '../panes/panes.tsx'
import { useSending } from '../panes/sending.tsx'
import { Refused } from '../said/refused.tsx'
import { Article } from './article.tsx'
import type { OpenPage, PageLine, TakenBack } from './made-of.ts'
import { PageTree, type PageTreeRef } from './page-tree.tsx'
import { afterGone, fromTop, insideOf, inTree, nextTo } from './tree.ts'
import './docs.css'

export interface PagesProps {
  /** The pages of this project, each list of siblings in its order. */
  pages: readonly PageLine[]
  /** The page that the address names. `null`: none. Then a wide window shows the first one, and a
      narrow one the list. */
  open: number | null
  onOpen: (page: number) => void
  /** What there is of a page, and what is being written in it. It is a hook of the store, and is
      called for one page at a time. `needsAbout`: what stands behind "About this page", too. */
  usePage: (page: number, needsAbout: boolean) => OpenPage
  /** Whether "About this page" is open. It is closed at first, and stays as it was for the next page. */
  isAboutOpen: boolean
  onAbout: (isOpen: boolean) => void
  /** Makes a page at the top of the list with this name, and gives back which one it is. As the
      others that change something, it ends in the sentence of the server if that says no. */
  onNew: (name: string) => Promise<number>
  /** Takes back what somebody changed in this version, and leaves whatever came later. */
  onTakeBack: (page: number, version: number) => Promise<TakenBack>
  /** With all pages inside it. */
  onTrash: (page: number) => Promise<void>
  /** What the agents call the owner. Its first letter is on the owner's mark. */
  ownerName: string
  /** The `portrait` of a crew member, by name. */
  faceOf: (name: string) => string | null
  /** Why nothing can be changed now. What is being written can still be written. */
  off?: string | undefined
}

/** What a page is called until somebody has given it a name: right after it is made. */
const NEW = 'New page'

/** The pages of one project: the list of them at the left, and the page that is open. It goes
    below the head of the project. */
export function Pages(props: PagesProps) {
  const { pages, open, onOpen, onNew, off } = props
  const tree = useMemo(() => inTree(pages), [pages])
  const shown = useStaysOpen(open === null ? null : String(open), pages.length === 0 ? undefined : String(tree[0]?.id))
  const list = useRef<PageTreeRef>(null)
  const left = useRef<HTMLElement>(null)
  /** The page that was made here last. */
  const [fresh, setFresh] = useState<number | null>(null)
  /** Those that were put away here. */
  const own = useRef(new Set<number>())
  /** The one that was put away last. */
  const [goneHere, setGoneHere] = useState<number | null>(null)
  const now = useRef({ open, tree })
  useLayoutEffect(() => {
    now.current = { open, tree }
  })
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('new')
  const make = () => {
    const from = open
    send('new', async () => {
      const made = await onNew(NEW)
      // Whoever went to another page meanwhile stays there.
      if (now.current.open !== from) return
      setFresh(made)
      onOpen(made)
    })
  }
  const refused = problem !== undefined && <Refused what="There is no new page.">{problem}</Refused>
  // Unless somebody else took the last one away: then the page says so, with what was being written.
  const isNothing = pages.length === 0 && (open === null || open === goneHere)
  // In a narrow window the list goes when a page is opened in it, and the focus with it. The page
  // has it then: a new one has it already, at its name.
  const before = useRef(open)
  useLayoutEffect(() => {
    const isOpened = before.current === null && open !== null
    before.current = open
    const [has, its] = [document.activeElement, left.current]
    if (!isOpened || !its || its.checkVisibility() || (has !== document.body && !its.contains(has))) return
    // If the page isn't here yet, its place has the focus until then, and hands it on.
    const place = its.parentElement?.querySelector<HTMLElement>('.docs-open')
    ;(place?.querySelector<HTMLElement>('.docs-name-words') ?? place)?.focus()
  }, [open])

  if (isNothing) {
    return <None onMake={make} {...{ isSending, off, refused }} />
  }
  const id = shown === null ? null : Number(shown)
  return (
    <Panes>
      <section ref={left} className="docs-list" data-behind={open !== null || undefined} aria-label="Pages">
        <PageTree ref={list} tree={tree} open={id} onOpen={onOpen} isOwn={(page) => own.current.has(page)} />
        <div className="docs-list-foot">
          {refused}
          <Button icon="plus" off={off} isPending={isSending} onPress={make}>
            New page
          </Button>
        </div>
      </section>
      <div className="docs-open" tabIndex={-1} data-behind={open === null || undefined}>
        {id !== null && (
          <Opened
            key={id}
            {...props}
            id={id}
            inside={insideOf(tree, id).length}
            isNew={fresh === id}
            onSeen={() => {
              if (fresh === id) setFresh(null)
            }}
            returnTo={() => {
              // In a narrow window the list isn't there. The name of the next page has the focus,
              // or the place of the page, which hands it on once that is here.
              const place = document.querySelector<HTMLElement>('.docs-open')
              if (left.current?.checkVisibility() === false) return place?.querySelector<HTMLElement>('.docs-name-words') ?? place
              const next = afterGone(tree, id) ?? tree[0]?.page
              if (!next) return null
              list.current?.focusOn(next.id)
              // The line has it by now, unless it is far down and isn't drawn yet. Then the
              // page has the focus for a moment, and the list hands it on.
              const has = document.activeElement
              return has instanceof HTMLElement && has.dataset['key'] === String(next.id) ? has : null
            }}
            onGo={(name) => {
              own.current.add(id)
              setGoneHere(id)
              for (const page of insideOf(tree, id)) own.current.add(page.id)
              toast({ text: `“${name}” is in the trash`, icon: 'trash' })
              // Whoever went to another page meanwhile stays there.
              if (now.current.open !== open) return
              const here = new Set(fromTop(now.current.tree).map((page) => page.id))
              const next = nextTo(tree, id).find((page) => here.has(page.id))
              if (next) onOpen(next.id)
            }}
          />
        )}
      </div>
    </Panes>
  )
}

interface OpenedProps extends PagesProps {
  id: number
  inside: number
  isNew: boolean
  onSeen: () => void
  /** Where the focus goes if the page goes while somebody is in it: to the next one in the list. */
  returnTo: ReturnTo
  /** Somebody here put it in the trash, and the server has done it. */
  onGo: (name: string) => void
}

function Opened({ id, inside, isNew, onSeen, returnTo, onGo, usePage, isAboutOpen, onAbout, onTakeBack, onTrash, ownerName, faceOf, off }: OpenedProps) {
  const { page, name, text, isSaving, about } = usePage(id, isAboutOpen)
  if (page === undefined) return <p className="docs-waits" aria-busy="true">Opening the page…</p>
  if (page === null) {
    const written = Object.fromEntries(
      Object.entries({ name, text }).flatMap(([where, one]) => (one.isWritten ? [[where, { from: '', text: one.value }]] : [])),
    )
    const of = (where: string) => (where === 'name' ? name : text)
    return (
      <div className="docs-gone">
        <YouWereWriting
          drafts={written}
          gone={(where) => (where === 'name' ? 'the name of a page that isn’t there any more' : 'in a page that isn’t there any more')}
          write={(where, words) => {
            of(where).onChange(words)
          }}
          throwAway={(where) => {
            of(where).reset()
          }}
        />
        <Quiet>
          <Empty icon="file" color="mut" title="This page isn’t there any more">
            Somebody may have put it in the trash. You can take it out again there.
          </Empty>
        </Quiet>
      </div>
    )
  }
  return (
    <Article
      {...{ page, name, text, isSaving, about, inside, isNew, onSeen, isAboutOpen, onAbout, ownerName, faceOf, returnTo, off }}
      onTakeBack={(version) => onTakeBack(id, version)}
      onTrash={async () => {
        await onTrash(id)
        onGo(page.name)
      }}
    />
  )
}

/** No page yet: what pages are for, and the one thing to do. */
function None({ onMake, isSending, off, refused }: { onMake: () => void; isSending: boolean; off: string | undefined; refused: ReactNode }) {
  // If somebody else makes the first page, the button goes. The list has one like it.
  const box = useGoesAway<HTMLDivElement>(() => document.querySelector<HTMLElement>('.docs-list-foot button'))
  return (
    <div ref={box} className="docs-none">
      <Quiet>
        <Empty
          icon="docs"
          title="No pages yet"
          actions={
            <>
              <Button look="primary" size="medium" icon="plus" off={off} isPending={isSending} onPress={onMake}>
                New page
              </Button>
              {refused}
            </>
          }
          note={
            <>
              Your agents can read pages and write in them.
              <br />
              If a page is only for you, no agent sees it.
            </>
          }
        >
          Write down what should last: how something works, what you decided, what you found out. A page can have lists, tables and pictures, and other pages inside it.
        </Empty>
      </Quiet>
    </div>
  )
}
