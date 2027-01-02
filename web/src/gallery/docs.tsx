import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Button } from '../parts/button.tsx'
import { later } from '../parts/days.ts'
import { LinksProvider, TextLink } from '../parts/link.tsx'
import { toast, Toasts } from '../parts/toast.tsx'
import { ALL_DOCS } from '../screens/docs/docs-table.tsx'
import { Docs } from '../screens/docs/home.tsx'
import type { OldVersions, OpenPage, PageLine, PageView } from '../screens/docs/made-of.ts'
import { Pages } from '../screens/docs/pages.tsx'
import type { Writing } from '../screens/panes/store.ts'
import { ProjectScreen } from '../screens/project/top.tsx'
import { stillThere } from '../parts/changed.ts'
import { useLook } from '../theme/look.ts'
import { asked, howMany } from './asked.ts'
import { about, before, bothView, changedView, claims, compared, crew, doubts, files, lines, many, outView, projects, today, viewOf, whole } from './docs-data.ts'
import { madeUp, type MadeUp } from './made-up-store.ts'
import './screens-waiting.css'

// The pages of a project, with made-up ones: `gallery.html?only=docs`. In the address:
// - `page=1` opens one, `page=changed` one in which an agent has just changed three places
// - `page=both`: the owner and an agent changed the same paragraph. `page=out`: an agent took out two
//   of the owner's. `page=4` needs a fresh look. `page=private`: only the owner sees it
// - `versions`: all versions of the page
// - `empty`, `rows=5000`, `about`, `off`, `wiki` for the wiki home, and `home` for the pages of all projects together
// - `later`: a page isn't there until an agent does `arrives`
// - `writes`: the text is written where it is read, as in the app
// - `slow` and `fails`, as in made-up-store.ts
// A test says what an agent does meanwhile with the event `gallery-do`. What was sent stands at
// the left.

const from = new URLSearchParams(window.location.search)
const AWAY = 'Unavailable while Nonlinear isn’t responding'
const faceOf = (name: string) => crew.find((one) => one.name === name)?.portrait ?? null
const issues: Record<string, string> = { 'TST-17': 'Claims expire when an agent goes quiet', 'TST-14': 'Two agents can’t claim the same issue' }

const count = howMany(from.get('rows'))
const asksFor = from.get('page')
const first: readonly PageLine[] = from.has('empty') ? [] : count > 0 ? many(count) : asksFor === 'private' ? [...lines, doubts] : lines
/** The states of one page that have a name in the address, and which page it is. */
const states: Record<string, { id: number; view: (one: PageLine) => PageView }> = {
  changed: { id: 1, view: changedView }, both: { id: 1, view: bothView }, out: { id: 3, view: outView }, private: { id: 12, view: viewOf },
}
const named = asksFor === null ? undefined : states[asksFor]

export function DocsScreens() {
  useLook(asked())
  const [store] = useState(madeUp)
  const [all, setAll] = useState<readonly PageView[]>(() =>
    first.map((one) => {
      const made = one.id === named?.id ? named.view(one) : viewOf(one)
      const view = from.has('due') && one.id === named?.id ? { ...made, checked: { due: later(today, { days: -3 }) } } : made
      return one.id === 1 && from.has('about') ? { ...view, here: [{ name: 'agent-a', doing: 'Reading for TST-14' }] } : view
    }),
  )
  const [open, setOpen] = useState<number | null>(asksFor === null ? null : (named?.id ?? Number(asksFor)))
  const [isVersionsOpen, setVersions] = useState(from.has('versions'))
  const [isHome, setHome] = useState(from.has('home'))
  const [isWikiHome, setWikiHome] = useState(from.has('wiki'))
  const [view, onView] = useState(ALL_DOCS)
  const [folded, onFold] = useState<string[]>([])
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
    'both-again': () => {
      setAll((now) => now.map((one) => (one.id === 1 ? { ...one, beside: [...one.beside, { id: 8, line: 0, was: null, now: one.text.split('\n')[0] ?? '', text: 'A claim is a promise.', author: 'agent-c', at: Date.now() }] } : one)))
    },
    'both-below': () => {
      setAll((now) => now.map((one) => {
        if (one.id !== 1) return one
        const lines = one.text.split('\n')
        const line = lines.findLastIndex((it) => it !== '')
        return { ...one, beside: [...one.beside, { id: 10, line, was: null, now: lines[line] ?? '', text: 'Nobody asks twice.', author: 'agent-c', at: Date.now() }] }
      }))
    },
    'both-row': () => {
      setAll((now) => now.map((one) => (one.id === 1 ? { ...one, beside: [{ id: 9, line: 6, was: null, now: '| One | Two |', text: '| safe\u202Egnp.exe | Three |', author: 'agent-c', at: Date.now() }] } : one)))
    },
    'takes-out': () => {
      setAll((now) => now.map((one) => (one.id === 3 ? outView(one) : one)))
    },
    'checks-4': () => {
      change(4, { checked: { until: later(today, { days: 30 }) } })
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
    // A page that everybody sees lies in one that only the owner sees, and the other way round.
    'sixth-inside-own': () => {
      change(6, { parent: 12 })
    },
    'own-inside': () => {
      change(12, { parent: 1 })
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
      flushSync(() => { setOff(AWAY) })
    },
    back: () => {
      setOff(undefined)
    },
  })

  // The links are those of the app: they lead to a page by its address.
  const goTo = useEffectEvent(() => {
    const [, id] = /^#page-(\d+)$/.exec(window.location.hash) ?? []
    if (id === undefined) return
    setHome(false)
    setWikiHome(false)
    setOpen(Number(id))
  })
  useEffect(() => {
    window.addEventListener('hashchange', goTo)
    return () => {
      window.removeEventListener('hashchange', goTo)
    }
  }, [])

  function usePage(id: number, needsAbout: boolean): OpenPage {
    const page = all.find((one) => one.id === id)
    const name = useWriting(store, id, 'name', page?.name ?? '', (to) => {
      change(id, { name: to })
    })
    const text = useWriting(store, id, 'text', page?.text ?? '', (to) => {
      // As the core does it: it finds the places again in the new text, and leaves out those in
      // which somebody has written.
      const lines = to.split('\n')
      const places = from.has('raw') ? page?.changed?.places : page?.changed?.places.flatMap((place) => {
        const line = lines.indexOf(place.now ?? '')
        return line < 0 ? [] : [{ ...place, line }]
      })
      change(id, { text: to, changed: page?.changed && places ? { ...page.changed, places } : null })
    })
    const writes = {
      enter: () => undefined,
      onGo: (href: string) => { window.location.hash = href },
      pageNames: all.map((one) => one.name),
      issues: Object.entries(issues).map(([id, title]) => ({ id, title })),
    }
    return { page: isLate ? undefined : (page ?? null), name, text: from.has('writes') ? { ...text, ...writes } : text, isSaving: name.isSaving || text.isSaving, about: needsAbout && !from.has('looking') ? about : undefined, writing: store.useDrafts(`page-${String(id)}`) }
  }
  /** One change of a page: it is sent, and then the page is another one. */
  const does = (id: number, said: object, to: (page: PageView) => Partial<PageView>) =>
    store.ask(JSON.stringify(said), () => {
      setAll((now) => now.map((one) => (one.id === id ? { ...one, ...to(one) } : one)))
      return undefined
    })
  const usePageVersions = (id: number, version: number | null): OldVersions => {
    const page = all.find((one) => one.id === id)
    return { versions: page && about.versions, compare: version === null || from.has('looking') ? undefined : compared(version) }
  }
  // A page is shown in its own project. One without a project stands with the first.
  const its = all.find(({ id }) => id === open)?.project ?? null
  const project = projects.find(({ id }) => id === its) ?? projects[0]
  const own = count > 0 ? all : all.filter((page) => page.project === project?.id || page.id === open)
  const toDocs = () => {
    // The same page can be opened again from there: that needs another address before.
    if (!isHome) window.history.replaceState(null, '', window.location.pathname + window.location.search)
    setHome(!isHome)
  }
  const rest = { ownerName: 'Owner', faceOf, off }
  const hrefOf = ({ id }: PageLine) => `#page-${String(id)}`
  const table = { projects, view, onView, hrefOf, fileHref: ({ id }: { id: number }) => `#file-${String(id)}`, ownerName: 'Owner', faceOf }
  const shownFiles = from.has('empty') || count > 0 ? [] : files
  const ownFiles = shownFiles.filter((file) => file.project === project?.id)
  return (
    <LinksProvider openLink={() => undefined} issue={(id) => (issues[id] === undefined ? undefined : { title: issues[id], href: `#${id}` })}>
      <div className="one-screen">
        <nav aria-label="Where the sidebar is">
          <h2 className="unseen">Gallery: pages</h2>
          <TextLink href="/gallery.html">Back to the gallery</TextLink>
          <Button size="small" again onPress={toDocs}>{isHome ? 'One project' : 'Docs'}</Button>
          <Button size="small" again onPress={() => { setOpen(null); setWikiHome(false) }}>No page in the address</Button>
          <Said store={store} />
        </nav>
        <main tabIndex={-1}>
          {isHome || !project ? (
            <Docs {...table} off={off} pages={all} files={shownFiles} projectHref={(id) => `#project-${String(id)}`} onNew={(name) => make(name, null)} />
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
              isQuiet={own.length === 0 || isVersionsOpen}
              off={off}
            >
              <Pages
                {...rest}
                pages={own}
                project={project.name}
                homeName="Wiki home"
                isHome={isWikiHome}
                onHome={() => { setOpen(null); setWikiHome(true) }}
                home={{ ...table, pages: own, files: ownFiles, name: project.name, goal: project.goal }}
                files={ownFiles}
                onFile={({ id }) => { toast({ text: `This would open file ${String(id)}` }) }}
                {...{ folded, onFold }}
                open={open}
                onOpen={(id) => { setWikiHome(false); setOpen(id) }}
                usePage={usePage}
                isAboutOpen={isAboutOpen}
                onAbout={setAbout}
                isVersionsOpen={isVersionsOpen}
                onVersions={setVersions}
                usePageVersions={usePageVersions}
                hrefOf={hrefOf}
                crew={crew.map((one) => one.name)}
                onOwner={(id, owner) => does(id, { page_owner: { page: id, owner } }, () => ({ owner }))}
                onAccess={(id, access) => does(id, { access: { page: id, access } }, () => ({ private: access === 'none', only_owner_writes: access !== 'write', suggests: access === 'suggest' }))}
                onCheck={(id, until, how) => does(id, { check_page: { page: id, until, how } }, () => ({ checked: { until }, checked_at: Date.now(), needs_work: null }))}
                onKeepWords={(id, words) => does(id, { needs_work: { page: id, words } }, () => ({ needs_work: { text: words, at: Date.now() } }))}
                onIssue={async (id, words) => {
                  await does(id, { new_issue: { page: id, words } }, () => ({}))
                  return !from.has('closes')
                }}
                onSettle={(id, beside, how) =>
                  does(id, { settle_beside: { id: beside, how } }, (page) => {
                    const one = page.beside.find((it) => it.id === beside)
                    const lines = page.text.split('\n')
                    if (one && how === 'take') lines[one.line] = one.text ?? ''
                    if (one && how === 'both') lines.splice(one.line + 1, 0, '', one.text ?? '')
                    return { text: lines.join('\n'), beside: page.beside.filter((it) => it.id !== beside) }
                  })
                }
                onPutPiecesBack={(id, version) => does(id, { take_back_pieces: { page: id, version } }, () => ({ text: whole, left_out: null }))}
                onLeaveOut={(id, version) => does(id, { leave_out: { page: id, version } }, () => ({ left_out: null }))}
                onPutBack={(id, version) => does(id, { put_back: { page: id, version } }, () => ({ text: before, changed: null }))}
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
                    toast({ text: `“${all.find((one) => one.id === id)?.name ?? ''}” is in Trash`, icon: 'trash' })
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
export function useWriting(store: MadeUp, id: number, field: 'name' | 'text', shown: string, onSaved: (to: string) => void): Writing & { isSaving: boolean } {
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

export function useAgents(store: MadeUp, does: Record<string, () => void>) {
  const take = useEffectEvent((what: string) => {
    if (what === 'fails' || what === 'works') store.fail(what === 'fails')
    else if (what === 'holds' || what === 'answers') store.hold(what === 'holds')
    else if (does[what]) does[what]()
    else toast({ text: `Nobody here can do “${what}”`, wrong: true })
  })
  useEffect(() => {
    // It is drawn at once, or whatever a test does next can come before it.
    const hear = (event: Event) => {
      flushSync(() => {
        take((event as CustomEvent<string>).detail)
      })
    }
    window.addEventListener('gallery-do', hear)
    return () => {
      window.removeEventListener('gallery-do', hear)
    }
  }, [])
}

export function Said({ store }: { store: MadeUp }) {
  return (
    <div className="one-screen-said">
      <ol aria-label="What was sent">
        {store.useSent().map((what, i) => <li key={i}>{what}</li>)}
      </ol>
    </div>
  )
}
