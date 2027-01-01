import { createContext, use, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { RouterProvider } from 'react-aria-components'
import { Router as PageRouter, NavigationType, createPath, parsePath, type Navigator, type To, matchRoutes, useHref, useLocation, useNavigate, useNavigationType } from 'react-router'
import { isPressedForNow, leavesPage, listenForPresses } from '../../parts/hanging.ts'
import { LinksProvider, useLinks, whereTo } from '../../parts/link.tsx'
import { toast } from '../../parts/toast.tsx'
import { useBasics, useStore } from '../../store/hooks.tsx'
import type { WindowTabs } from '../../wire/WindowTabs.ts'
import { addressOfTab, begin, change, current, entryOfTab, later, mirror, MOST, snapshot, type Resume, type ResumeTab, type Revision, type Row, type Step, type Tab } from '../tabs/history.ts'
import { writer } from '../tabs/keep.ts'
import { addressOf, type Built } from './screen.ts'

declare global {
  interface Window {
    /** Stable across restarts. Browsers get a number from the server instead. */
    givenWindow?: number
  }
}

export interface OpenTabs {
  row: Row
  currentEntry?: (id: number) => string | undefined
  act: (step: Step, from?: number) => void
  focusTab?: number | undefined
  beside?: { off: string | undefined; open: (href: string, existing?: number) => void }
}
const Tabs = createContext<OpenTabs | undefined>(undefined)
export const useTabs = () => use(Tabs)
export const TabsAround = Tabs

const hrefNow = () => window.location.pathname + window.location.search
const hrefOf = (to: To) => typeof to === 'string' ? to : createPath(to)

const isRevision = (value: unknown): value is Revision =>
  Array.isArray(value) && value.length === 2 && value.every(Number.isSafeInteger)

function validTab(tab: ResumeTab | null): boolean {
  if (!tab || !Number.isSafeInteger(tab.id) || typeof tab.pinned !== 'boolean' ||
    !Number.isInteger(tab.at) || tab.at < 0 || tab.at >= MOST) return false
  if (!('entries' in tab)) return typeof tab.href === 'string' && !!whereTo(tab.href).page
  return Array.isArray(tab.entries) && tab.entries.length <= MOST && !!tab.entries[tab.at] &&
    tab.entries.every((url) => typeof url === 'string' && whereTo(url).page)
}

function onReload(): Resume | undefined {
  const raw = readEntry('resume')
  if (!raw || typeof raw !== 'object') return
  const { tab, tabs, revision, panes } = raw as Partial<Resume>
  if (!tab || !validTab(tab) || !Array.isArray(tab.entries) || !isRevision(revision)) return
  if (tabs === undefined) return { tab, revision }
  if (!Array.isArray(tabs) || !tabs.every(validTab)) return
  const ids = new Set(tabs.map((one) => one.id))
  if (!ids.has(tab.id) || ids.size !== tabs.length) return
  return { tab, tabs, revision, panes }
}

/** One React Router mirrors the selected history for the browser’s Back button
    and reload. Each visible pane reads its own visit through InTab. */
export function Router({ children, preview = false }: { children: ReactNode; preview?: boolean }) {
  const store = useStore()
  const [team] = useState(useBasics().teams[0]?.prefix)
  const [navigation, setNavigation] = useState<OpenTabs & { type: NavigationType; navigator: Navigator }>()
  useEffect(() => {
    let stopped = false
    const previous = readEntry('windowNumber')
    const number = window.givenWindow ?? (typeof previous === 'number' ? previous : null)
    const start = (id: number, layout: WindowTabs | null, keep: boolean, broken = false) => {
      if (stopped) return
      const href = hrefNow()
      const reload = previous === id && !preview && !broken
      const resume = reload ? onReload() : undefined
      let row = begin(broken && team && href === '/' ? `${addressOf('/team/:team/issues', { team })}?view=board` : href, layout, resume)
      let revision: Revision = layout?.revision ?? [0, 0]
      const page = Math.max(revision[0], resume?.revision[0] ?? 0) + 1
      let writes = 0
      let recovered = resume && later(resume.revision, revision)
      // Entries from before the tab was kept here still have the URL and step number.
      if (reload && !resume && !layout?.revision && href !== addressOfTab(current(row))) {
        const tab = current(row)
        const at = stepNow() ?? tab.at + 1
        const entries = tab.entries.slice(0, at)
        row = begin(href, layout, { tab: { ...tab, entries: [...entries, href], at: entries.length }, revision })
        recovered = true
      }
      const requested = href !== '/' && href !== addressOfTab(current(row)) && previous === undefined
      if (layout && requested) {
        row = change(row, { open: href })
      }
      const save = keep ? writer(store, id) : undefined
      const old = readEntry('physical')
      const browser = mirror(typeof old === 'number' ? old : 0)
      const currentEntry = (id: number) => {
        const tab = row.tabs.find((one) => one.id === id)
        return tab && entryOfTab(tab)
      }
      const show = (type: NavigationType, focusTab?: number, initial = false) => {
        const tab = current(row)
        const key = entryOfTab(tab)
        const url = addressOfTab(tab)
        const write = !initial || requested || recovered || (!layout && url !== '/')
        if (write) revision = [page, ++writes]
        const physical = browser.show(tab, type === NavigationType.Push)
        const state = { windowNumber: id, key, idx: tab.at, physical, inTabs: !preview, resume: preview ? undefined : snapshot(row, revision) }
        if (type === NavigationType.Push) {
          window.history.pushState(state, '', url)
        } else {
          const same = initial && href === url && !(resume && layout?.revision && later(layout.revision, resume.revision))
          const kept: unknown = window.history.state
          window.history.replaceState(same && kept && typeof kept === 'object' ? { ...kept, ...state } : state, '', url)
        }
        setNavigation({ row, currentEntry, act, type, navigator, focusTab })
        if (write) save?.(row, revision)
      }
      const act = (step: Step, from?: number) => {
        if (from === row.active && step !== 'reopen' && 'by' in step) {
          navigator.go(step.by)
          return
        }
        const before = row
        // A late callback still belongs to its original tab. It must never open a tab
        // or take the keyboard from the person who has moved on.
        if (from !== undefined && from !== row.active) {
          if (step === 'reopen' || !('replace' in step)) return
          const source = row.tabs.find((one) => one.id === from)
          if (!source) return
          const changed = change({ ...row, active: from }, step)
          row = { ...row, next: changed.next, tabs: changed.tabs }
        } else row = change(row, step)
        if (before === row) return
        const same = before.active === row.active
        const closes = step !== 'reopen' && ('close' in step || 'others' in step)
        const focus = closes ? row.active : undefined
        if (same && entryOfTab(current(before)) === entryOfTab(current(row))) {
          setNavigation((now) => now && { ...now, row, focusTab: focus })
          // A divider moved. The browser keeps the arrangement, but nothing in
          // tabs.json changed, and no server request is needed.
          if (row.tabs === before.tabs) {
            if (!preview) keepInEntry('resume', snapshot(row, revision))
            return
          }
          revision = [page, ++writes]
          if (!preview) keepInEntry('resume', snapshot(row, revision))
          save?.(row, revision)
          return
        }
        const type = !same || step === 'reopen' || 'by' in step ? NavigationType.Pop : 'replace' in step ? NavigationType.Replace : NavigationType.Push
        show(type, focus)
      }
      const navigator: Navigator = {
        createHref: hrefOf,
        push: (to) => { act({ push: hrefOf(to) }) },
        replace: (to) => {
          const tab = current(row)
          const href = hrefOf(to)
          // A page in Docs changes the query string like a view choice, but has a tab of its own.
          if (tab.pinned && changesDoc(addressOfTab(tab), href)) act({ open: href })
          else act({ replace: href })
        },
        go: (by) => {
          if (browser.go(current(row), by)) window.history.go(by)
          else act({ by })
        },
      }
      const pop = () => {
        const index = readEntry('physical')
        row = browser.pop(row, typeof index === 'number' ? index : hrefNow(), onReload)
        show(NavigationType.Pop)
      }
      window.addEventListener('popstate', pop, listening)
      show(NavigationType.Pop, undefined, true)
    }
    const listening = new AbortController()
    if (preview) start(0, null, false)
    else store.call({ window: { tabs: { window: number } } }).then(
      (result) => { start(result.window, result.layout, true, result.broken) },
      () => {
        // Never overwrite a row that the server couldn't read.
        start(number ?? 0, null, false)
        if (!stopped) toast({ text: 'Couldn’t load your tabs. Reopen the window to try again.', wrong: true })
      },
    )
    return () => {
      stopped = true
      listening.abort()
    }
  }, [store, preview, team])
  if (!navigation) return null
  const tab = current(navigation.row)
  const location = { ...parsePath(addressOfTab(tab)), key: entryOfTab(tab) }
  return (
    <Tabs value={navigation}>
      <PageRouter location={location} navigator={navigation.navigator} navigationType={navigation.type} useTransitions={false}>
        <ForLinks>{children}</ForLinks>
      </PageRouter>
    </Tabs>
  )
}

/** The next address comes by itself, after an answer of the server for example: nobody pressed
    anything for it right then. A step back that this file knows nothing of is by hand, too. */
let comesByItself = false
const noteWhoGoes = () => {
  comesByItself = !isPressedForNow()
}

function ForLinks({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const { pathname, key } = useLocation()
  const before = useRef(pathname)
  useLayoutEffect(listenForPresses, [])
  // It comes with the new page, right before what went with the old one asks whose doing that was.
  // With a choice nothing of the page goes, but it is a step too, and the next one is another.
  useLayoutEffect(() => {
    if (before.current !== pathname && !comesByItself) leavesPage()
    before.current = pathname
    comesByItself = false
  }, [pathname, key])
  return (
    <RouterProvider
      navigate={(address) => {
        noteWhoGoes()
        settle(navigate(address, { replace: isHere(address) }))
      }}
      useHref={useHref}
    >
      {children}
    </RouterProvider>
  )
}

/** Whoever goes to where they are makes no step: one step back has to lead away. */
const isHere = (address: string) => address === window.location.pathname + window.location.search

/** Whether the window is at this address now, or at one below it: `/project/3` also for its
    settings. For what happens long after a press, when somebody may be somewhere else. */
export const isAt = (address: string) => `${window.location.pathname}/`.startsWith(`${address}/`)

/** In its plain form the router goes at once, and gives nothing back. It would give a promise
    if it had loaders to wait for, and it has none here. */
function settle(going: void | Promise<void>) {
  if (going instanceof Promise) {
    going.catch(() => {
      // Nothing was asked for that could fail: the store loads what a screen shows.
    })
  }
}

export interface Address {
  /** `/issue/TST-14`. */
  path: string
  /** `?view=board`, or nothing. */
  choices: string
  /** A name for this entry of the history. It is the same again when somebody comes back. */
  entry: string
  /** How the window got here: `back` is by going back or forward in the history. */
  came: 'new' | 'back' | 'instead'
  /** The step in this tab, counted from zero. */
  step: number | undefined
}

function stepNow(): number | undefined {
  const { state } = window.history as { state: unknown }
  const step = typeof state === 'object' && state !== null && 'idx' in state ? state.idx : undefined
  return typeof step === 'number' ? step : undefined
}

/** Reads a value kept on the current history entry by `keepInEntry`. It outlives a reload
    without using the browser's storage. */
export function readEntry(name: string): unknown {
  const { state } = window.history as { state: unknown }
  if (typeof state !== 'object' || state === null) return undefined
  return (state as Record<string, unknown>)[name]
}

/** The entry that the window is at. `useAddress` says which one was drawn, and that comes a
    moment later. */
export const entryNow = () => readEntry('key') ?? 'default'

/** Keeps a small value on the current history entry without making a new step or disturbing
    the router's own keys (`idx`, `key`, `usr`). */
export function keepInEntry(name: string, value: unknown) {
  const { state } = window.history as { state: unknown }
  const base = typeof state === 'object' && state !== null ? (state as Record<string, unknown>) : {}
  if (JSON.stringify(base[name]) === JSON.stringify(value)) return
  window.history.replaceState({ ...base, [name]: value }, '')
}

const cameBy = { PUSH: 'new', POP: 'back', REPLACE: 'instead' } as const

export function useAddress(): Address {
  const { pathname, search, key } = useLocation()
  const came = cameBy[useNavigationType()]
  const pane = use(Pane)
  const address = useMemo(() => ({ path: pathname, choices: search, entry: key, came, step: stepNow() }), [pathname, search, key, came])
  return pane?.address ?? address
}

export interface Going {
  /** Goes to an address of the window. `instead`: the one before isn't kept in the history. */
  to: (address: string, how?: { instead?: boolean }) => void
  back: () => void
  forward: () => void
  /** So many steps at once: back if it is less than 0. */
  by: (steps: number) => void
}

const Pane = createContext<{ address: Address; go: Going; entryNow: () => unknown } | undefined>(undefined)

/** The router advances before React draws. Check the original tab even if another has the keys. */
export const useEntryNow = () => use(Pane)?.entryNow ?? entryNow

/** The window mirrors one history in the browser. The other visible screens read
    their own entries, including their query choices, even during a focus change. */
export function InTab({ tab, act, children }: { tab: Tab; act: OpenTabs['act']; children: ReactNode }) {
  const front = useAddress()
  const currentEntry = useTabs()?.currentEntry
  const entry = entryOfTab(tab)
  const href = addressOfTab(tab)
  const came = front.entry === entry ? front.came : 'back'
  const { id, at, pinned } = tab
  const pane = useMemo(() => {
    const { pathname = '/', search = '' } = parsePath(href)
    const by = (by: number) => { act({ by }, id) }
    const go: Going = {
      to(to, { instead } = {}) {
        noteWhoGoes()
        if (instead && pinned && changesDoc(href, to)) act({ open: to }, id)
        else act(instead || to === href ? { replace: to } : { push: to }, id)
      },
      back: () => { by(-1) }, forward: () => { by(1) }, by,
    }
    return { entryNow: currentEntry ? () => currentEntry(id) : entryNow, address: { path: pathname, choices: search, entry, step: at, came }, go }
  }, [act, id, at, href, entry, came, pinned, currentEntry])
  const links = useLinks()
  return <Pane value={pane}><RouterProvider navigate={pane.go.to} useHref={useHref}>
    {links ? <LinksProvider {...links} onGo={pane.go.to}>{children}</LinksProvider> : children}
  </RouterProvider></Pane>
}

function changesDoc(from: string, to: string) {
  const doc = (url: string) => new URLSearchParams(parsePath(url).search).get('doc')
  return doc(from) !== doc(to)
}

export function useGo(): Going {
  const navigate = useNavigate()
  const pane = use(Pane)
  return useMemo<Going>(
    () => pane?.go ?? ({
      to: (address, { instead = false } = {}) => {
        noteWhoGoes()
        settle(navigate(address, { replace: instead || isHere(address) }))
      },
      back: () => {
        noteWhoGoes()
        settle(navigate(-1))
      },
      forward: () => {
        noteWhoGoes()
        settle(navigate(1))
      },
      by: (steps) => {
        noteWhoGoes()
        settle(navigate(steps))
      },
    }),
    [navigate, pane],
  )
}

/** The line that an address belongs to, and what stands in the address for each of its parts
    with a colon. A line with more plain words in it comes before one with fewer. */
export function find(screens: readonly Built[], path: string): { screen: Built; parts: Readonly<Record<string, string | undefined>> } | undefined {
  const lines = screens.map(({ address }, at) => ({ id: String(at), path: address }))
  const [found] = matchRoutes(lines, path) ?? []
  const screen = found && screens[Number(found.route.id)]
  return screen ? { screen, parts: found.params } : undefined
}

/** The choices of a screen that something else stands over, such as "New issue": the address
    is the other one's then, and the screen below stays as it was. */
export const ChoicesBelow = createContext<string | undefined>(undefined)

function useParameters() {
  const { path, choices } = useAddress()
  const go = useGo()
  const params = useMemo(() => new URLSearchParams(choices), [choices])
  const set = useCallback((change: (before: URLSearchParams) => URLSearchParams) => {
    const words = change(params).toString()
    go.to(words ? path + '?' + words : path, { instead: true })
  }, [go, params, path])
  return [params, set] as const
}

/** Words that belong to the address of a screen, such as what is searched for. As a choice they
    are no step of their own. Give them once nobody types for a moment, and not with each letter:
    WebKit takes only so many addresses in a while. */
export function useWords(name: string, clear?: string): [string, (to: string) => void] {
  const below = use(ChoicesBelow)
  const [inAddress, setAll] = useParameters()
  const words = (below === undefined ? inAddress : new URLSearchParams(below)).get(name) ?? ''
  const set = useCallback(
    (to: string) => {
      if (below !== undefined) return
      setAll(
        (before) => {
          const next = new URLSearchParams(before)
          if (clear) next.delete(clear)
          if (to === '') next.delete(name)
          else next.set(name, to)
          return next
        },
      )
    },
    [setAll, name, below, clear],
  )
  return [words, set]
}

/** A choice of a view that belongs to its address: which tab, how it is grouped. Whoever opens
    the same address sees the same. It stands behind the `?`, and the usual one isn't written.
    `among` says what it can be. Anything else counts as the usual one.

    ```tsx
    const [view, setView] = useChoice('view', 'board', ['board', 'list'])
    ``` */
export function useChoice<T extends string>(name: string, usual: T, among: readonly T[]): [T, (to: T) => void] {
  const below = use(ChoicesBelow)
  const [inAddress, setAll] = useParameters()
  const all = below === undefined ? inAddress : new URLSearchParams(below)
  const written = all.get(name)
  const value = among.find((one) => one === written) ?? usual
  const set = useCallback(
    (to: T) => {
      // Nothing can be chosen in a screen that something stands over.
      if (below !== undefined) return
      setAll(
        (before) => {
          const next = new URLSearchParams(before)
          if (to === usual) next.delete(name)
          else next.set(name, to)
          return next
        },
        // A choice is no step of its own: going back leaves the screen.
      )
    },
    [setAll, name, usual, below],
  )
  return [value, set]
}
