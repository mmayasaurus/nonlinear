import { createContext, use, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { RouterProvider } from 'react-aria-components'
import { Router as PageRouter, NavigationType, createPath, parsePath, type Navigator, type To, matchRoutes, useHref, useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router'
import { isPressedForNow, leavesPage, listenForPresses } from '../../parts/hanging.ts'
import { toast } from '../../parts/toast.tsx'
import { useBasics, useStore } from '../../store/hooks.tsx'
import type { WindowTabs } from '../../wire/WindowTabs.ts'
import { addressOfTab, begin, change, current, entryOfTab, MOST, type Row, type Step } from '../tabs/history.ts'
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
  act: (step: Step) => void
  focusTab?: number | undefined
}
const Tabs = createContext<OpenTabs | undefined>(undefined)
export const useTabs = () => use(Tabs)

const hrefNow = () => window.location.pathname + window.location.search
const hrefOf = (to: To) => typeof to === 'string' ? to : createPath(to)

/** One React Router for the visible page. Its navigator reads and writes the selected
    memory history, so the other tabs need neither a router tree nor a mounted screen.
    The browser gets a mirror for its own Back button and for reloading a page. */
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
      let row = begin(broken && team && href === '/' ? `${addressOf('/team/:team/issues', { team })}?view=board` : href, layout)
      const requested = href !== '/' && href !== addressOfTab(current(row)) && previous === undefined
      if (layout && requested) {
        row = change(row, { open: href })
      }
      const save = keep ? writer(store, id) : undefined
      const old = readEntry('physical')
      let physical = typeof old === 'number' ? old : 0
      const positions = new Map<number, string>()
      const show = (type: NavigationType, focusTab?: number, initial = false) => {
        const tab = current(row)
        const key = entryOfTab(tab)
        const url = addressOfTab(tab)
        const state = { windowNumber: id, key, idx: tab.at, physical, inTabs: !preview }
        if (type === NavigationType.Push) {
          window.history.pushState(state, '', url)
        } else {
          const same = initial && href === url
          const kept: unknown = window.history.state
          window.history.replaceState(same && kept && typeof kept === 'object' ? { ...kept, ...state } : state, '', url)
        }
        positions.set(physical, key)
        setNavigation({ row, act, type, navigator, focusTab })
        if (!initial || requested || (!layout && url !== '/')) save?.(row)
      }
      const act = (step: Step) => {
        const before = row
        row = change(row, step)
        if (before === row) return
        const same = before.active === row.active
        const closes = step !== 'reopen' && ('close' in step || 'others' in step)
        const focus = closes ? row.active : undefined
        if (same && entryOfTab(current(before)) === entryOfTab(current(row))) {
          setNavigation((now) => now && { ...now, row, focusTab: focus })
          save?.(row)
          return
        }
        const type = !same || step === 'reopen' || 'by' in step ? NavigationType.Pop : 'replace' in step ? NavigationType.Replace : NavigationType.Push
        if (type === NavigationType.Push) {
          physical++
          for (const index of positions.keys()) if (index >= physical || index < physical - MOST) positions.delete(index)
        }
        show(type, focus)
      }
      let moving: number | undefined
      const navigator: Navigator = {
        createHref: hrefOf,
        push: (to) => { act({ push: hrefOf(to) }) },
        replace: (to) => {
          const tab = current(row)
          const href = hrefOf(to)
          // A page in Docs changes the query string like a view choice, but has a tab of its own.
          const doc = (url: string) => new URLSearchParams(parsePath(url).search).get('doc')
          if (tab.pinned && doc(addressOfTab(tab)) !== doc(href)) act({ open: href })
          else act({ replace: href })
        },
        go: (by) => {
          const tab = current(row)
          const key = tab.keys[tab.at + by]
          if (key && positions.get(physical + by) === key) {
            moving = row.active
            window.history.go(by)
          } else act({ by })
        },
      }
      const pop = () => {
        const index = readEntry('physical')
        if (typeof index === 'number') {
          // A quick tab switch can beat the browser's answer to Back.
          if (moving === undefined || moving === row.active) row = change(row, { by: index - physical })
          moving = undefined
          physical = index
        } else {
          physical++
          row = change(row, { push: hrefNow() })
        }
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
  return useMemo(() => ({ path: pathname, choices: search, entry: key, came, step: stepNow() }), [pathname, search, key, came])
}

export interface Going {
  /** Goes to an address of the window. `instead`: the one before isn't kept in the history. */
  to: (address: string, how?: { instead?: boolean }) => void
  back: () => void
  forward: () => void
  /** So many steps at once: back if it is less than 0. */
  by: (steps: number) => void
}

export function useGo(): Going {
  const navigate = useNavigate()
  return useMemo(
    () => ({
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
    [navigate],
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

/** Words that belong to the address of a screen, such as what is searched for. As a choice they
    are no step of their own. Give them once nobody types for a moment, and not with each letter:
    WebKit takes only so many addresses in a while. */
export function useWords(name: string): [string, (to: string) => void] {
  const below = use(ChoicesBelow)
  const [inAddress, setAll] = useSearchParams()
  const words = (below === undefined ? inAddress : new URLSearchParams(below)).get(name) ?? ''
  const set = useCallback(
    (to: string) => {
      if (below !== undefined) return
      setAll(
        (before) => {
          const next = new URLSearchParams(before)
          if (to === '') next.delete(name)
          else next.set(name, to)
          return next
        },
        { replace: true },
      )
    },
    [setAll, name, below],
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
  const [inAddress, setAll] = useSearchParams()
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
        { replace: true },
      )
    },
    [setAll, name, usual, below],
  )
  return [value, set]
}
