import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { NotSaved } from '../../not-saved.tsx'
import { Button } from '../../parts/button.tsx'
import { LinksProvider } from '../../parts/link.tsx'
import { toast, Toasts } from '../../parts/toast.tsx'
import { useBasics, useCalledNow, useIssue, useNotNow, usePref, useRow, useRows, useSameIssue, useStanding, useStore } from '../../store/hooks.tsx'
import { useChosenLook } from '../../theme/chosen-look.ts'
import type { CopyKind } from '../../wire/CopyKind.ts'
import { useShortcuts } from '../shortcuts/use-shortcuts.ts'
import { Around, type AroundAScreen, type ScreenKeys } from './around.ts'
import { AwayBar, CopyBar } from './bars.tsx'
import { bringBack } from './bring-back.ts'
import { Broke } from './broke.tsx'
import { Nowhere, titleOf } from './nowhere.tsx'
import { GoneIssue } from './gone-issue.tsx'
import { useOwnKeys } from './own-keys.ts'
import { moveOn, nameOfFocus, placeOf, staysHere } from './places.ts'
import { ChoicesBelow, find, Router, useAddress, useGo } from './router.tsx'
import { addressOf, entryOf, homeOf, isAlways, isBuilt, lookUp, nameOf, teamOf, type Built, type Known, type Leads, type Line } from './screen.ts'
import { NARROWEST, Sidebar, WIDEST } from './sidebar.tsx'
import { UndoingProvider } from './undoing.tsx'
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
  if (path === '/') {
    // Without a team there is nothing to see anywhere, and one has to be added first.
    const makes = built.find(({ is }) => is === 'new-team')
    if (known.teams.length === 0 && makes) return { to: 'nowhere', why: 'no team', screen: makes }
    if (home !== undefined) return { to: 'elsewhere', address: home }
    if (built.length === 0 || known.teams.length > 0) return { to: 'nowhere', why: 'nothing' }
    return { to: 'nowhere', why: 'no team' }
  }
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
  const [under, setUnder] = useState(isOver ? { path: '/', choices: '', entry: address.entry, step: address.step } : address)
  if (!isOver && under !== address) setUnder(address)
  const below = isOver ? under : address
  let shown = isOver ? whereTo(built, basics, under.path, home) : here
  if (isOver && shown.to === 'elsewhere') shown = whereTo(built, basics, shown.address, home)
  const shownPath = below.path
  const isAlone = shown.to === 'screen' && shown.screen.alone === true
  // An issue that goes to another team has another address then, and its screen goes on.
  const shownName = useNameOf(shown, shownPath)
  const overName = useNameOf(here, address.path)

  // The sidebar follows the address to another team, once for each address. After that the owner
  // can choose another one, also on a screen that is about a project or an issue.
  const named = shown.to === 'screen' ? teamOf(shown.at, basics.teams)?.prefix : undefined
  const addressNamed = `${shownPath} ${named ?? ''}`
  const [followed, setFollowed] = useState<string>()
  if (followed !== addressNamed) {
    setFollowed(addressNamed)
    if (named !== undefined) setTeam(named)
  }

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
  const before = useRef({ below, entry: address.entry })
  useLayoutEffect(() => {
    const was = before.current
    if (was.entry === address.entry && was.below.path === below.path) return
    before.current = { below, entry: address.entry }
    // An address that was put in the place of another is the same entry under a new name.
    if (address.came === 'instead') moveOn(was.entry, address.entry)
    const frame = main.current
    if (!frame || isOver || staysHere(was.below, below, address.came)) return
    if (address.came === 'back') return bringBack(frame, address.entry)
    // A new screen: the focus goes to where it begins, unless the screen took it itself.
    if (!frame.contains(document.activeElement)) frame.focus()
    return
  }, [address, below, isOver])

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
      // From a screen that stands alone, such as the first start, only the screen leads on.
      if (isAlone) return false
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
  const isThere = useCallback((of: string) => built.some((line) => line.address === of), [built])
  const instead = address.came === 'instead'
  const around = useMemo<AroundAScreen>(() => ({ entry: below.entry, instead, takeKeys, isBuilt: isThere, team }), [below.entry, instead, takeKeys, isThere, team])
  /** For a screen that stands over another: it has no keys of the list, and its own entry. */
  const aroundOver = useMemo<AroundAScreen>(() => ({ entry: address.entry, instead, takeKeys: () => () => undefined, isBuilt: isThere, team }), [address.entry, instead, isThere, team])
  /** What had the focus is gone. Without this one would begin at the top of the window again. */
  const onTurned = () => {
    if (document.activeElement === document.body) main.current?.focus()
  }
  const close = () => {
    // Opened in this window: back to where it was opened. Whoever came to it by a step back or
    // forward goes to the entry of the screen below, so that one isn't in the history twice.
    // Opened as the first thing: there is no such entry, and it takes the place of this one.
    const by = under.step === undefined || address.step === undefined ? 0 : under.step - address.step
    if (address.came === 'new') go.back()
    else if (by !== 0) go.by(by)
    else go.to(under.path === '/' ? (home ?? '/') : under.path + under.choices, { instead: true })
  }

  return (
    <LinksProvider openLink={openLink} issue={issue}>
      <UndoingProvider>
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
                const place = placeOf(below.entry)
                const { scrollTop: top, scrollLeft: left } = target
                if (place.isBroughtBack !== true) place.scrolled.set(target.dataset['place'], { top, left, rest: target.scrollHeight - target.clientHeight - top })
              }}
              onFocusCapture={({ target, currentTarget }) => {
                if (target !== currentTarget) placeOf(below.entry).focus = nameOfFocus(target, currentTarget)
              }}
            >
              <ChoicesBelow value={isOver ? under.choices : undefined}>
                <Shown key={shownName} leads={shown} path={shownPath} choices={below.choices} home={homeNamed} close={close} onGone={setGone} onTurned={onTurned} isUnder={isOver} />
              </ChoicesBelow>
            </main>
          </div>
        </div>
      </Around>
      <Around value={aroundOver}>
        {isOver && <Shown key={overName} leads={here} path={address.path} choices={address.choices} home={homeNamed} close={close} onGone={setGone} isOver />}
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
      </UndoingProvider>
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
  /** There is no such issue, the server says. Nothing: there is one, or nobody knows yet. */
  onGone: (id: string | undefined) => void
  /** For a screen in its place: it broke, or it is there again. */
  onTurned?: () => void
  /** It stands over another screen. */
  isOver?: boolean
  /** Another screen stands over it, and the address is that one's. */
  isUnder?: boolean
}

/** A name for the screen at an address, which stays the same through a move of its issue. */
function useNameOf(leads: Leads, path: string): string {
  const issue = leads.to === 'screen' ? leads.at.issue : undefined
  const name = useSameIssue(issue ?? '')
  return leads.to === 'screen' && issue !== undefined ? JSON.stringify([leads.screen.address, { ...leads.parts, issue: name }]) : path
}

/** What an address leads to, drawn. */
function Shown({ leads, path, choices, home, close, onGone, onTurned, isOver = false, isUnder = false }: ShownProps) {
  const go = useGo()
  if (leads.to === 'elsewhere') return <Elsewhere address={leads.address + choices} />
  if (leads.to === 'nowhere') return <Nowhere nothing={leads} path={path} home={home} />
  const { screen, at, parts } = leads
  const onAgain = () => {
    go.to(path + choices)
  }
  const drawn = (
    // What stands over the page goes if it breaks, and the screen below is there again.
    <Broke name={nameOf(screen, at)} choices={choices} onTurned={onTurned} {...(isOver && { as: 'piece', onBroke: close, onAgain })}>
      <screen.screen {...at} close={close} />
    </Broke>
  )
  if (at.issue === undefined) return drawn
  return (
    <ForAnIssue
      id={at.issue}
      onGone={onGone}
      now={isUnder ? undefined : (id) => addressOf(screen.address, { ...parts, issue: id }) + choices}
      gone={(says) => <GoneIssue id={at.issue ?? ''} says={says} home={home} />}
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
  /** The address of the same screen for another ID. Without it the window goes nowhere now. */
  now: ((id: string) => string) | undefined
  /** What stands there if there is no such issue, by what the server says of it. */
  gone: (says: string) => ReactNode
  onGone: (id: string | undefined) => void
  children: ReactNode
}

/** A screen about one issue. An issue that was moved to another team has a new ID, and its old
    one leads there, while the screen goes on. One that is in the trash, or never was, has no
    screen. */
function ForAnIssue({ id, now, gone, onGone, children }: ForAnIssueProps) {
  const { issue, isGone, problem = '' } = useIssue(id)
  const called = useCalledNow(id)
  useEffect(() => {
    // One can come back from the trash.
    onGone(isGone ? id : undefined)
  }, [isGone, id, onGone])
  if (isGone) return gone(problem)
  return (
    <>
      {children}
      {now && called !== id && issue?.id === called && <Elsewhere address={now(called)} />}
    </>
  )
}
