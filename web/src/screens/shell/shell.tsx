import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { NotSaved } from '../../not-saved.tsx'
import { Button } from '../../parts/button.tsx'
import { LinksProvider } from '../../parts/link.tsx'
import { toast, Toasts } from '../../parts/toast.tsx'
import { useBasics, useIssue, useNotNow, usePref, useRow, useRows, useStanding, useStore } from '../../store/hooks.tsx'
import { useChosenLook } from '../../theme/chosen-look.ts'
import type { CopyKind } from '../../wire/CopyKind.ts'
import { useShortcuts } from '../shortcuts/use-shortcuts.ts'
import { Around, type AroundAScreen, type ScreenKeys } from './around.ts'
import { AwayBar, CopyBar } from './bars.tsx'
import { Broke } from './broke.tsx'
import { Nowhere, titleOf } from './nowhere.tsx'
import { useOwnKeys } from './own-keys.ts'
import { findFocus, moveOn, nameOfFocus, placeOf } from './places.ts'
import { ChoicesBelow, find, Router, useAddress, useGo } from './router.tsx'
import { addressOf, entryOf, homeOf, isAlways, isBuilt, lookUp, nameOf, type Built, type Known, type Leads, type Line } from './screen.ts'
import { NARROWEST, Sidebar, WIDEST } from './sidebar.tsx'
import './shell.css'

// The window around every screen: the bars, the sidebar, the screen that the address names,
// and what all screens need around them. ../all.ts says which screens there are.

export interface ShellProps {
  /** The list of screens. */
  lines: readonly Line[]
  /** Only the page for development says this: the kind of copy that the bar is shown for. */
  copy?: CopyKind | undefined
}

export function Shell(props: ShellProps) {
  return (
    <Broke as="window" name="Nonlinear">
      <Router>
        <Window {...props} />
      </Router>
    </Broke>
  )
}

/** Under these names the window keeps what the owner chose about itself. */
const prefs = { width: 'shell.sidebar', team: 'shell.team' } as const

/** A small window, as the drawings have it at 960 by 640: the sidebar is narrower there. */
const small = '(max-width: 1100px), (max-height: 700px)'
function onSize(tell: () => void) {
  const query = window.matchMedia(small)
  query.addEventListener('change', tell)
  return () => {
    query.removeEventListener('change', tell)
  }
}

/** What an address leads to. `/` is where the window begins. */
function whereTo(built: readonly Built[], known: Known, path: string, home: string | undefined): Leads {
  if (path === '/') return home === undefined ? { to: 'nowhere', why: 'nothing' } : { to: 'elsewhere', address: home }
  const found = find(built, path)
  return found ? lookUp(found.screen, found.parts, known, path) : { to: 'nowhere', why: 'address' }
}

function Window({ lines, copy: madeUp }: ShellProps) {
  useChosenLook()
  const store = useStore()
  const basics = useBasics()
  const standing = useStanding()
  const notNow = useNotNow()
  const rows = useRows()
  const address = useAddress()
  const go = useGo()
  const built = useMemo(() => lines.filter(isBuilt), [lines])
  const always = useMemo(() => lines.filter(isAlways), [lines])
  const copy = madeUp ?? basics.copy
  // In a backup that is only looked into nothing can be made, so nothing offers to.
  const isStill = typeof copy === 'object' && 'backup' in copy
  const offered = useMemo(() => (isStill ? built.filter(({ makes }) => makes !== true) : built), [built, isStill])

  // ---- The team that the sidebar shows ----

  const [keptTeam, keepTeam] = usePref<string>(prefs.team, '')
  const [chosenTeam, setTeam] = useState(keptTeam)
  const team = (basics.teams.find(({ prefix }) => prefix === chosenTeam) ?? basics.teams[0])?.prefix
  const home = homeOf(built, team)

  // ---- What the address leads to ----

  const here = whereTo(built, basics, address.path, home)
  const isOver = here.to === 'screen' && here.screen.over === true
  // A screen that stands over another one leaves that one where it is.
  // With its own choices, and its own place in the history.
  const [under, setUnder] = useState(isOver ? { path: '/', choices: '', entry: address.entry } : address)
  if (!isOver && under !== address) setUnder(address)
  const below = isOver ? under : address
  let shown = isOver ? whereTo(built, basics, under.path, home) : here
  if (isOver && shown.to === 'elsewhere') shown = whereTo(built, basics, shown.address, home)
  const shownPath = below.path

  // The sidebar follows the address to another team.
  const named = shown.to === 'screen' ? shown.at.team?.prefix : undefined
  if (named !== undefined && named !== chosenTeam) setTeam(named)

  const onTeam = (prefix: string) => {
    setTeam(prefix)
    // What the owner chose is where the next window begins. Not while it can't be kept.
    if (notNow === undefined) keepTeam(prefix)
    // The same place of the other team, if this is a place of a team.
    if (shown.to === 'screen' && shown.parts['team'] !== undefined) {
      go.to(addressOf(shown.screen.address, { ...shown.parts, team: prefix }) + address.choices)
    }
  }

  // ---- Its name ----

  const titled = isOver ? here : shown
  const row = useRow(titled.to === 'screen' ? (titled.at.issue ?? '') : '')
  /** The ID of an issue that the server says there isn't. Only it knows. */
  const [gone, setGone] = useState<string>()
  const name =
    titled.to === 'nowhere' || (titled.to === 'screen' && titled.at.issue !== undefined && titled.at.issue === gone)
      ? titleOf(titled)
      : titled.to === 'screen'
        ? nameOf(titled.screen, titled.at, row)
        : undefined
  useEffect(() => {
    if (name !== undefined) document.title = name
  }, [name])
  const homeLine = home === undefined ? undefined : find(built, home)?.screen
  const homeNamed = home !== undefined && homeLine ? { address: home, name: nameOf(homeLine, { words: {} }) } : undefined

  // ---- Where somebody was ----

  const main = useRef<HTMLElement>(null)
  const before = useRef({ path: shownPath, entry: address.entry })
  useLayoutEffect(() => {
    const was = before.current
    if (was.entry === address.entry && was.path === shownPath) return
    before.current = { path: shownPath, entry: address.entry }
    // An address that was put in the place of another is the same entry under a new name.
    if (address.came === 'instead') moveOn(was.entry, address.entry)
    const frame = main.current
    // The same screen as before, which never went away: back from something that stood over it.
    if (!frame || isOver || was.path === shownPath) return
    if (address.came === 'back') return bringBack(frame, address.entry)
    // A new screen: the focus goes to where it begins, unless the screen took it itself.
    if (!frame.contains(document.activeElement)) frame.focus()
    return
  }, [address, shownPath, isOver])

  // ---- Its width ----

  const isSmall = useSyncExternalStore(onSize, () => window.matchMedia(small).matches)
  const usual = isSmall ? 224 : 236
  const [keptWidth, keepWidth] = usePref<number>(prefs.width, 0)
  const [dragged, setDragged] = useState<number>()
  const chosen = dragged ?? (keptWidth >= NARROWEST && keptWidth <= WIDEST ? keptWidth : undefined)
  const onWidth = (width: number | undefined, isDone: boolean) => {
    // While Nonlinear doesn't answer it is only so in this window.
    if (isDone && notNow === undefined) {
      keepWidth(width ?? 0)
      setDragged(undefined)
    } else {
      setDragged(width ?? usual)
    }
  }

  // ---- Keys ----

  const keys = useRef<ScreenKeys>(undefined)
  const [open, setOpen] = useState<string>()
  const newWindow = useCallback((to: string) => store.call({ window: { new_window: { address: to } } }), [store])
  useOwnKeys({ ...go, newWindow })
  useShortcuts(
    () => keys.current?.where() ?? 'page',
    (does) => {
      if (keys.current?.act(does) === true) return true
      const piece = always.find(({ key }) => key === does)
      if (piece) {
        setOpen(piece.name)
        return true
      }
      const line = offered.find(({ key }) => key === does)
      const leads = line && entryOf(line, team)
      if (leads === undefined) return false
      go.to(leads)
      return true
    },
  )

  // ---- What every screen needs around it ----

  const openLink = useCallback(
    (url: string) => {
      store.call({ window: { open_link: { url } } }).catch((why: unknown) => {
        toast({ text: 'The link wasn’t opened.', note: why instanceof Error ? why.message : String(why), wrong: true })
      })
    },
    [store],
  )
  const issue = useCallback(
    (id: string) => {
      const found = store.row(id)
      return found && { title: found.title, href: addressOf('/issue/:issue', { issue: found.id }) }
    },
    [store],
  )
  const takeKeys = useCallback((mine: ScreenKeys) => {
    keys.current = mine
    return () => {
      if (keys.current === mine) keys.current = undefined
    }
  }, [])
  const around = useMemo<AroundAScreen>(() => ({ entry: below.entry, takeKeys }), [below.entry, takeKeys])
  /** For a screen that stands over another: it has no keys of the list, and its own entry. */
  const aroundOver = useMemo<AroundAScreen>(() => ({ entry: address.entry, takeKeys: () => () => undefined }), [address.entry])
  const isAlone = shown.to === 'screen' && shown.screen.alone === true
  const close = () => {
    // Opened in this window: back to where it was opened. Else to the screen below it.
    if (address.came === 'new') go.back()
    else go.to(under.path === '/' ? (home ?? '/') : under.path + under.choices, { instead: true })
  }

  return (
    <LinksProvider openLink={openLink} issue={issue}>
      <Around value={around}>
        <div className="window">
          <div className="unseen skip">
            <Button look="primary" onPress={() => main.current?.focus()}>Skip to the screen</Button>
          </div>
          <CopyBar copy={copy} />
          <AwayBar standing={standing} onTryNow={store.tryNow} />
          <div className="window-body">
            {!isAlone && (
              <Sidebar
                built={offered}
                teams={basics.teams}
                team={team}
                onTeam={onTeam}
                projects={basics.projects.filter((one) => one.team === team)}
                rows={rows}
                here={shown.to === 'screen' ? { line: shown.screen, project: shown.at.project?.id } : undefined}
                width={chosen ?? usual}
                isUsual={chosen === undefined}
                onWidth={onWidth}
              />
            )}
            <main
              id="content"
              ref={main}
              className={isAlone ? 'main main-alone' : 'main'}
              tabIndex={-1}
              aria-label={name}
              onScrollCapture={({ target }) => {
                if (!(target instanceof HTMLElement) || target.dataset['place'] === undefined) return
                placeOf(below.entry).scrolled.set(target.dataset['place'], { top: target.scrollTop, left: target.scrollLeft })
              }}
              onFocusCapture={({ target, currentTarget }) => {
                if (target !== currentTarget) placeOf(below.entry).focus = nameOfFocus(target, currentTarget)
              }}
            >
              <ChoicesBelow value={isOver ? under.choices : undefined}>
                <Shown key={shownPath} leads={shown} path={shownPath} choices={below.choices} home={homeNamed} close={close} onGone={setGone} />
              </ChoicesBelow>
            </main>
          </div>
        </div>
      </Around>
      <Around value={aroundOver}>
        {isOver && <Shown key={address.path} leads={here} path={address.path} choices={address.choices} home={homeNamed} close={close} onGone={setGone} isOver />}
        {always.map(({ name: piece, always: Piece }) => {
          const onClose = () => {
            setOpen((now) => (now === piece ? undefined : now))
          }
          return (
            <Broke key={piece} as="piece" name={piece} onBroke={onClose}>
              <Piece isOpen={open === piece} onClose={onClose} />
            </Broke>
          )
        })}
      </Around>
      <Toasts>
        <NotSaved />
      </Toasts>
    </LinksProvider>
  )
}

interface ShownProps {
  leads: Leads
  path: string
  choices: string
  home: { address: string; name: string } | undefined
  close: () => void
  /** There is no such issue, the server says. */
  onGone: (id: string) => void
  /** It stands over another screen. */
  isOver?: boolean
}

/** What an address leads to, drawn. */
function Shown({ leads, path, choices, home, close, onGone, isOver = false }: ShownProps) {
  if (leads.to === 'elsewhere') return <Elsewhere address={leads.address + choices} />
  if (leads.to === 'nowhere') return <Nowhere nothing={leads} path={path} home={home} />
  const { screen, at, parts } = leads
  const drawn = (
    // What stands over the page goes if it breaks, and the screen below is there again.
    <Broke name={nameOf(screen, at)} {...(isOver && { as: 'piece', onBroke: close })}>
      <screen.screen {...at} close={close} />
    </Broke>
  )
  if (at.issue === undefined) return drawn
  return (
    <ForAnIssue
      id={at.issue}
      onGone={onGone}
      now={(id) => addressOf(screen.address, { ...parts, issue: id }) + choices}
      gone={<Nowhere nothing={{ to: 'nowhere', why: 'issue', named: at.issue }} path={path} home={home} />}
    >
      {drawn}
    </ForAnIssue>
  )
}

/** The right address for the same thing: the window goes there, and the wrong one isn't kept. */
function Elsewhere({ address }: { address: string }) {
  const go = useGo()
  useEffect(() => {
    go.to(address, { instead: true })
  }, [go, address])
  return null
}

interface ForAnIssueProps {
  id: string
  /** The address of the same screen for another ID. */
  now: (id: string) => string
  /** What to say if there is no such issue. */
  gone: ReactNode
  onGone: (id: string) => void
  children: ReactNode
}

/** A screen about one issue. An issue that was moved to another team has a new ID, and its old
    one leads there. One that is in the trash, or never was, has no screen. */
function ForAnIssue({ id, now, gone, onGone, children }: ForAnIssueProps) {
  const { issue, isGone } = useIssue(id)
  const called = issue?.id
  useEffect(() => {
    if (isGone) onGone(id)
  }, [isGone, id, onGone])
  if (isGone) return gone
  if (called !== undefined && called !== id) return <Elsewhere address={now(called)} />
  return children
}

/** Whoever comes back is where they were: every list as far down as it was, and the focus on
    what they had opened. A long list draws its lines only as it is scrolled, so this tries for
    a moment until they are there. It stops as soon as somebody does something. */
function bringBack(frame: HTMLElement, entry: string): () => void {
  const { scrolled, focus } = placeOf(entry)
  let tries = 60
  let next = 0
  let hasFocus = false
  /** For so many looks in a row everything was in its place. */
  let still = 0
  const stop = () => {
    tries = 0
    cancelAnimationFrame(next)
    for (const name of ['pointerdown', 'keydown', 'wheel'] as const) window.removeEventListener(name, stop, true)
  }
  const attempt = () => {
    let isThere = true
    for (const [name, { top, left }] of scrolled) {
      const box = frame.querySelector(`[data-place="${CSS.escape(name)}"]`)
      if (!box) isThere = false
      else if (Math.abs(box.scrollTop - top) > 1 || Math.abs(box.scrollLeft - left) > 1) {
        box.scrollTo(left, top)
        isThere = false
      }
    }
    // Only once the lists are where they were, and have heard of it: a list that gets the focus
    // in a line brings that line into sight, by where it believes it is.
    if (isThere && !hasFocus) {
      const line = focus && findFocus(focus, frame)
      if (line) line.focus({ preventScroll: true })
      else if (focus === undefined && !frame.contains(document.activeElement)) frame.focus()
      hasFocus = line !== undefined || focus === undefined
    }
    still = isThere && hasFocus ? still + 1 : 0
    tries -= 1
    if (still < 2 && tries > 0) {
      next = requestAnimationFrame(attempt)
      return
    }
    // The line isn't there any more: the screen itself is where it begins.
    if (!hasFocus && !frame.contains(document.activeElement)) frame.focus()
    stop()
  }
  for (const name of ['pointerdown', 'keydown', 'wheel'] as const) window.addEventListener(name, stop, true)
  attempt()
  return stop
}
