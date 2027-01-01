import { createContext, use, useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { RouterProvider } from 'react-aria-components'
import { BrowserRouter, matchRoutes, useHref, useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router'
import { isPressedForNow, leavesPage, listenForPresses } from '../../parts/hanging.ts'
import type { Built } from './screen.ts'

// The one file that knows the router, which is React Router in its plain form: it keeps the
// address and the history, and finds the line that an address belongs to. Nothing of its
// loaders or its server is used. What a screen needs of an address it gets from here.

/** Around the whole window. Links of the parts then go to a screen without loading the page
    anew, because React Aria is told how. */
export function Router({ children }: { children: ReactNode }) {
  return (
    // Otherwise React draws a new page whenever it finds the time, and the letters typed right
    // behind "/" or C are gone: their field isn't there yet.
    <BrowserRouter useTransitions={false}>
      <ForLinks>{children}</ForLinks>
    </BrowserRouter>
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
  /** Which entry of the history it is, counted from the first one. The router writes that into
      the entry for itself, and its documentation doesn't say so. Without it nothing is known. */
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

// A new step drops every step ahead of it. Replacing a choice on this page keeps them.
// Remember the end on the current entry too, in case the window reloads after going back.
export function useCanGoForward({ came, entry, step }: Address) {
  const [end, setEnd] = useState(() => {
    if (step === undefined) return 0
    const kept = readEntry('forwardUntil')
    return typeof kept === 'number' ? kept : 0
  })
  const last = step === undefined || came === 'new' ? step ?? 0 : Math.max(end, step)
  if (last !== end) setEnd(last)
  useLayoutEffect(() => {
    if (step !== undefined && last > step && entryNow() === entry) keepInEntry('forwardUntil', last)
  }, [entry, last, step])
  return step !== undefined && step < last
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
export function useWords(name: string, clear?: string): [string, (to: string) => void] {
  const below = use(ChoicesBelow)
  const [inAddress, setAll] = useSearchParams()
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
        { replace: true },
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
