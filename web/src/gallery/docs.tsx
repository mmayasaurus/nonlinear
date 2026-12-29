import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Button } from '../parts/button.tsx'
import { LinksProvider, TextLink } from '../parts/link.tsx'
import { toast, Toasts } from '../parts/toast.tsx'
import { Docs } from '../screens/docs/home.tsx'
import type { OpenPage, PageLine, PageView } from '../screens/docs/made-of.ts'
import { Pages } from '../screens/docs/pages.tsx'
import type { Writing } from '../screens/panes/store.ts'
import { ProjectScreen } from '../screens/project/top.tsx'
import { stillThere } from '../parts/changed.ts'
import { useLook } from '../theme/look.ts'
import { asked, howMany } from './asked.ts'
import { about, before, changedView, claims, crew, lines, many, projects, viewOf } from './docs-data.ts'
import { madeUp, type MadeUp } from './made-up-store.ts'
import './screens-waiting.css'

// The pages of a project, with made-up ones: `gallery.html?only=docs`. In the address:
// - `page=1` opens one, `page=changed` one in which an agent has just changed three places
// - `empty`, `rows=5000`, `about`, `off`, and `home` for the pages of all projects together
// - `later`: a page isn't there until an agent does `arrives`
// - `slow` and `fails`, as in made-up-store.ts
// A test says what an agent does meanwhile with the event `gallery-do`. What was sent stands at
// the left.

const from = new URLSearchParams(window.location.search)
const AWAY = 'Not while Nonlinear doesn’t answer'
const faceOf = (name: string) => crew.find((one) => one.name === name)?.portrait ?? null
const issues: Record<string, string> = { 'TST-17': 'Claims expire when an agent goes quiet', 'TST-14': 'Two agents can’t claim the same issue' }

const count = howMany(from.get('rows'))
const first: readonly PageLine[] = from.has('empty') ? [] : count > 0 ? many(count) : lines

export function DocsScreens() {
  useLook(asked())
  const [store] = useState(madeUp)
  const [all, setAll] = useState<readonly PageView[]>(() =>
    first.map((one) => (one.id === 1 && from.get('page') === 'changed' ? changedView(one) : viewOf(one))),
  )
  const asksFor = from.get('page')
  const [open, setOpen] = useState<number | null>(asksFor === null ? null : asksFor === 'changed' ? 1 : Number(asksFor))
  const [isHome, setHome] = useState(from.has('home'))
  const [isAboutOpen, setAbout] = useState(from.has('about'))
  const [off, setOff] = useState(from.has('off') ? AWAY : undefined)
  const [isLate, setLate] = useState(from.has('later'))
  const change = (id: number, more: Partial<PageView>) => {
    setAll((now) => now.map((one) => (one.id === id ? { ...one, ...more } : one)))
  }
  const goes = (id: number) => {
    setAll((now) => {
      const gone = new Set([id])
      for (const one of now) if (one.parent !== null && gone.has(one.parent)) gone.add(one.id)
      return now.filter((one) => !gone.has(one.id))
    })
  }
  const make = async (name: string, project: number | null) => {
    const id = Math.max(0, ...all.map((one) => one.id)) + 1
    await store.ask(JSON.stringify({ new_page: { project, name } }), () => {
      const [like] = lines
      if (like) setAll((now) => [...now, { ...viewOf({ ...like, id, name, project, checked: 'no' }), text: '' }])
      return undefined
    })
    return id
  }
  useAgents(store, {
    changes: () => {
      const [one] = all.filter(({ id }) => id === 1)
      if (one) change(1, changedView(one))
    },
    'changes-again': () => {
      const [one] = all.filter(({ id }) => id === 1)
      const next = one && changedView(one).changed
      if (next) change(1, { changed: { ...next, version: 10, by: 'agent-c', places: next.places.slice(0, 1) } })
    },
    'changes-as-many': () => {
      const [one] = all.filter(({ id }) => id === 1)
      const next = one && changedView(one).changed
      if (next) change(1, { changed: { ...next, version: 11 } })
    },
    'changes-one': () => {
      const [one] = all.filter(({ id }) => id === 1)
      const next = one && changedView(one).changed
      if (next) change(1, { text: claims, changed: { ...next, places: next.places.slice(0, 1) } })
    },
    'taken-back': () => {
      change(1, { text: claims, changed: null })
    },
    deeper: () => {
      change(6, { parent: 2 })
    },
    writes: () => {
      change(1, { text: 'Quite other words of agent-b.' })
    },
    renames: () => {
      change(1, { name: 'A name that agent-b gave it' })
    },
    'open-goes': () => {
      if (open !== null) goes(open)
    },
    'third-goes': () => {
      goes(3)
    },
    'fourth-inside': () => {
      change(4, { parent: 1 })
    },
    comes: () => {
      setAll((now) => [viewOf({ ...(lines[0] as PageLine), id: 90, name: 'A page that agent-b made' }), ...now])
    },
    arrives: () => {
      setLate(false)
    },
    away: () => {
      setOff(AWAY)
    },
    back: () => {
      setOff(undefined)
    },
  })

  function usePage(id: number, needsAbout: boolean): OpenPage {
    const page = all.find((one) => one.id === id)
    const name = useWriting(store, id, 'name', page?.name ?? '', (to) => {
      change(id, { name: to })
    })
    const text = useWriting(store, id, 'text', page?.text ?? '', (to) => {
      // As the core does it: it finds the places again in the new text, and leaves out those in
      // which somebody has written.
      const lines = to.split('\n')
      const places = page?.changed?.places.flatMap((place) => {
        const line = lines.indexOf(place.now ?? '')
        return line < 0 ? [] : [{ ...place, line }]
      })
      change(id, { text: to, changed: page?.changed && places ? { ...page.changed, places } : null })
    })
    return { page: isLate ? undefined : (page ?? null), name, text, isSaving: name.isSaving || text.isSaving, about: needsAbout && !from.has('looking') ? about : undefined }
  }
  const [project] = projects
  const own = count > 0 ? all : all.filter(({ project }) => project === 1)
  const rest = { ownerName: 'Owner', faceOf, off }
  return (
    <LinksProvider openLink={() => undefined} issue={(id) => (issues[id] === undefined ? undefined : { title: issues[id], href: `#${id}` })}>
      <div className="one-screen">
        <nav aria-label="Where the sidebar is">
          <h2 className="unseen">Gallery: pages</h2>
          <TextLink href="/gallery.html">Back to the gallery</TextLink>
          <Button size="small" again onPress={() => { setHome(!isHome) }}>{isHome ? 'One project' : 'Docs'}</Button>
          <Button size="small" again onPress={() => { setOpen(null) }}>No page in the address</Button>
          <Said store={store} />
        </nav>
        <main tabIndex={-1}>
          {isHome || !project ? (
            <Docs {...rest} pages={all} projects={projects} hrefOf={({ id }) => `#page-${String(id)}`} projectHref={(id) => `#project-${String(id)}`} onNew={(name) => make(name, null)} />
          ) : (
            <ProjectScreen
              project={project}
              tab="pages"
              issuesHref="#issues"
              brainHref="#brain"
              pagesHref="#pages"
              settingsHref="#settings"
              onTrash={() => undefined}
              crew={crew}
              onNew={() => undefined}
              isQuiet={own.length === 0}
              off={off}
            >
              <Pages
                {...rest}
                pages={own}
                open={open}
                onOpen={setOpen}
                usePage={usePage}
                isAboutOpen={isAboutOpen}
                onAbout={setAbout}
                onNew={(name) => make(name, 1)}
                onTakeBack={async (id, version) => {
                  let stayed = 0
                  await store.ask(JSON.stringify({ take_back: { page: id, version } }), () => {
                    // Only what this version changed. What somebody changed since then stays.
                    setAll((now) =>
                      now.map((one) => {
                        if (one.id !== id || one.changed?.version !== version) return one
                        const { text } = one
                        const places = stillThere(text, one.changed.places)
                        stayed = 3 - places.length
                        if (stayed === 0) return { ...one, text: before, changed: null }
                        const lines: (string | null)[] = text.split('\n')
                        for (const { line, was } of places) lines[line] = was
                        return { ...one, text: lines.filter((line) => line !== null).join('\n'), changed: null }
                      }),
                    )
                    return undefined
                  })
                  await new Promise((done) => setTimeout(done))
                  return { stayed }
                }}
                onTrash={(id) =>
                  store.ask(JSON.stringify({ trash: { page: id } }), () => {
                    goes(id)
                    return undefined
                  })
                }
              />
            </ProjectScreen>
          )}
        </main>
      </div>
      <Toasts />
    </LinksProvider>
  )
}

/** As `useField` of the store: what is being written stays, whatever comes meanwhile. */
function useWriting(store: MadeUp, id: number, field: 'name' | 'text', shown: string, onSaved: (to: string) => void): Writing & { isSaving: boolean } {
  const about = `page-${String(id)}`
  const { drafts, putAway, throwAway } = store.useDrafts(about)
  const [problem, setProblem] = useState<string>()
  const [isSaving, setSaving] = useState(false)
  const draft = drafts[field]
  /** What the server has, when the answer comes. */
  const now = useRef(shown)
  useEffect(() => {
    now.current = shown
  })
  const save = () => {
    if (!draft || isSaving) return
    if (draft.text === shown) {
      throwAway(field)
      return
    }
    setProblem(undefined)
    setSaving(true)
    store
      .ask(JSON.stringify({ page: id, [field]: draft.text }), () => {
        if (draft.from !== '' && now.current !== draft.from) return 'Somebody else changed this page since you began. Nothing was written over.'
        onSaved(draft.text)
        return undefined
      })
      .then(
        () => {
          putAway(field, draft.text)
        },
        (why: unknown) => {
          setProblem(why instanceof Error ? why.message : String(why))
        },
      )
      .finally(() => {
        setSaving(false)
      })
  }
  return {
    isSaving,
    value: draft?.text ?? shown,
    isWritten: draft !== undefined,
    state: draft && problem !== undefined ? { state: 'refused', says: problem } : undefined,
    onChange: (text) => {
      store.writeOver(about, field, text, shown)
    },
    saveTyped: save,
    saveShown: save,
    reset: () => {
      throwAway(field)
    },
  }
}

function useAgents(store: MadeUp, does: Record<string, () => void>) {
  const take = useEffectEvent((what: string) => {
    if (what === 'fails' || what === 'works') store.fail(what === 'fails')
    else if (what === 'holds' || what === 'answers') store.hold(what === 'holds')
    else if (does[what]) does[what]()
    else toast({ text: `Nobody here can do “${what}”`, wrong: true })
  })
  useEffect(() => {
    const hear = (event: Event) => {
      take((event as CustomEvent<string>).detail)
    }
    window.addEventListener('gallery-do', hear)
    return () => {
      window.removeEventListener('gallery-do', hear)
    }
  }, [])
}

function Said({ store }: { store: MadeUp }) {
  return (
    <div className="one-screen-said">
      <ol aria-label="What was sent">
        {store.useSent().map((what, i) => <li key={i}>{what}</li>)}
      </ol>
    </div>
  )
}
