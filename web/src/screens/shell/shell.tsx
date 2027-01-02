import { OpinionWindows } from '../opinions/ask.tsx'
import { StoppedLink, useStop, useStopped } from '../crew/live-stop.tsx'
import { Tooltip, TooltipTrigger } from 'react-aria-components/Tooltip'
import { createPortal, flushSync } from 'react-dom'
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from 'react'
import { ForAgents } from '../canvas/for-agents.tsx'
import { LiveQuick } from '../quick/live.tsx'
import { isTriageDraft } from '../triage/sort.ts'
import { useFavorites } from '../yours/live-favorites.tsx'
import { useLoadedSnoozed } from '../yours/live-snooze.ts'
import { useWaitingByTeam } from '../waiting/summary.ts'
import { OnShiftLine } from '../yours/favorites-list.tsx'
import { useSavedViews, viewAddress, viewIcon } from '../yours/saved-views.tsx'
import { NotSaved } from '../../not-saved.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { Keys } from '../../parts/keys.tsx'
import { useWordCount, WordCountChoice } from '../docs/word-count.ts'
import { LinksProvider } from '../../parts/link.tsx'
import { ScreenFrame } from '../../parts/screen-frame.tsx'
import { toast, Toasts } from '../../parts/toast.tsx'
import { useAnswer, useBasics, useCalledNow, useIssue, useNotNow, usePref, useRow, useRows, useSameIssue, useStanding, useStore } from '../../store/hooks.tsx'
import { ChosenLook } from '../appearance/chosen.tsx'
import { capsFor, isKeyFor, isSendWith, SEND_WITH_PREF, type Does, type SendWith } from '../../keys.ts'
import { isComposing } from '../../parts/composing.ts'
import { SendWithContext } from '../../parts/send-with.ts'
import type { CopyKind } from '../../wire/CopyKind.ts'
import { BackupActions } from '../backups/live-copy.tsx'
import { PracticeActions } from '../practice/live.tsx'
import { LiveProjectActions } from '../projects/live-actions.tsx'
import { addressOfTab, current, entryOfTab, type Tab } from '../tabs/history.ts'
import { PaneLayout, ScreenPanes } from '../tabs/panes.tsx'
import { PaneActive } from '../../parts/panes/active.ts'
import { FavoriteStar } from '../yours/favorites-list.tsx'
import { WindowTabs } from '../tabs/tabs.tsx'
import { splitAddress, useLately } from '../command/lately.ts'
import { isOfTeam } from '../issues/of-team.ts'
import { newIssuesOf } from '../new/filing.ts'
import { searchFor } from '../find/leads.ts'
import { Panel } from '../guide/panel.tsx'
import { LeadPanel, useLeadPanel } from '../plan/panel.tsx'
import { captureFocus, useGuide, type FocusBack } from '../guide/use-guide.ts'
import { byWork, CREW } from '../crew/live-asks.ts'
import { onTheirWay } from '../files/on-their-way.ts'
import { useShortcuts, WRITING } from '../shortcuts/use-shortcuts.ts'
import { NameChanged } from '../preferences/name-changed.tsx'
import { useIsStarting } from '../welcome/how-far.ts'
import { Around, type AroundAScreen, type ScreenKeys } from './around.ts'
import { AwayBar, CopyBar, GitHubBar } from './bars.tsx'
import { bringBack } from './bring-back.ts'
import { Broke } from './broke.tsx'
import { Nowhere, titleOf } from './nowhere.tsx'
import { FromTheMac } from './from-the-mac.tsx'
import { GoneIssue } from './gone-issue.tsx'
import { useListKeys } from './list-keys.ts'
import { ActionHost } from '../../parts/actions/actions.tsx'
import { useOwnKeys } from './own-keys.ts'
import { moveOn, nameOfFocus, placeOf, staysHere } from './places.ts'
import { ChoicesBelow, InTab, useEntryNow, find, isAt, keepInEntry, readEntry, Router, useAddress, useGo, useTabs } from './router.tsx'
import { addressOf, agentPage, entryOf, homeOf, listOf, isAlways, isBuilt, lookUp, nameOf, reachOf, teamOf, type Built, type Known, type Leads, type Line } from './screen.ts'
import { useAIs } from '../chats/context.tsx'
import { afterNavigation, bringSetting, buildSettingsGroups, isSettingsScreen, onShiftFrom, readReturnPlace, settingsTarget, type ReturnPlace, type SettingHit, type SettingTarget } from './settings-find.ts'
import { SettingsSide } from './settings-side.tsx'
import { ICONS, NARROWEST, ShiftGroup, Sidebar, type SideFold, useSmallWindow, WIDEST } from './sidebar.tsx'
import { UndoingProvider, useUndoing } from './undoing.tsx'
import { LiveVotes } from '../votes/live.tsx'
import './shell.css'

// The window around every screen: the bars, the sidebar, the screen that the address names,
// and what all screens need around them. ../all.ts says which screens there are.

export interface ShellProps {
  /** The list of screens. */
  lines: readonly Line[]
  /** Only the page for development says this: the kind of copy that the bar is shown for. */
  copy?: CopyKind | undefined
}

/** The keys of a screen rest while somebody is in the guide beside it. */
const isInGuide = () => !!document.activeElement?.closest('.guide')

export function Shell(props: ShellProps) {
  const basics = useBasics()
  const copy = props.copy ?? basics.copy
  const [quick] = useState(() => isAt('/quick') && readEntry('inTabs') !== true)
  return (
    <ChosenLook>
      <Broke as="window" name="Nonlinear">
        <Router preview={quick || (typeof copy === 'object' && 'backup' in copy)}>
          {quick ? <LiveQuick /> : (
            <UndoingProvider>
              <LiveVotes><OpinionWindows><Window {...props} /></OpinionWindows></LiveVotes>
              <ForAgents />
            </UndoingProvider>
          )}
        </Router>
      </Broke>
    </ChosenLook>
  )
}

/** Under these names the window keeps what the owner chose about itself. */
const prefs = { width: 'shell.sidebar', hidden: 'shell.sidebar.hidden', team: 'shell.team', projects: 'shell.projects.folded', shift: 'shell.shift.folded' } as const

function useSideFold(key: string, notNow: string | undefined): SideFold {
  const [kept, keep] = usePref<boolean>(key, false)
  // Another window may fold its list while somebody is using this one.
  const [folded, setFolded] = useState(kept)
  return [folded, (next) => {
    setFolded(next)
    if (notNow === undefined) keep(next)
  }]
}

/** Name under which the place before settings is kept on the history entry. */
const BEFORE_SETTINGS = 'beforeSettings'

/** What an address leads to. `/` is where the window begins. `start`: the first start isn't over,
    and is there. */
function whereTo(built: readonly Built[], known: Known, path: string, home: string | undefined, start: string | undefined): Leads {
  if (path === '/') {
    if (start !== undefined) return { to: 'elsewhere', address: start }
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
  const store = useStore()
  const basics = useBasics()
  const standing = useStanding()
  const notNow = useNotNow()
  const rows = useRows()
  const snoozed = useLoadedSnoozed()
  const waitingByTeam = useWaitingByTeam()
  const address = useAddress()
  const tabs = useTabs()
  if (!tabs) throw new Error('The window has no tab row.')
  const tab = current(tabs.row)
  const canForward = tab.at + 1 < tab.entries.length
  const focusPage = tabs.focusTab === undefined
  const go = useGo()
  const built = useMemo(() => lines.filter(isBuilt), [lines])
  const always = useMemo(() => lines.filter(isAlways), [lines])
  const copy = madeUp ?? basics.copy
  // In a backup that is only looked into nothing can be made, so nothing offers to.
  const isStill = typeof copy === 'object' && 'backup' in copy
  const usesTriage = basics.teams.some((team) => team.statuses.some((status) => status.kind === 'triage' && !status.hidden)) || rows.some((row) => row.status_kind === 'triage')
  const hasTriage = useSyncExternalStore(store.subscribe, () => usesTriage || store.allDrafts().some(isTriageDraft))

  // ---- The team that the sidebar shows ----

  const [keptTeam, keepTeam] = usePref<string>(prefs.team, '')
  const wordCount = useWordCount()
  const [sendWith] = usePref<SendWith>(SEND_WITH_PREF, 'usual', isSendWith)
  const [chosenTeam, setTeam] = useState(keptTeam)
  const team = (basics.teams.find(({ prefix }) => prefix === chosenTeam) ?? basics.teams[0])?.prefix
  const teamProjects = team === undefined ? [] : basics.projects.filter((one) => isOfTeam(one, team))
  const hasCycles = !!basics.teams.find((one) => one.prefix === team)?.cycles
  const lasting = useMemo(() => built.filter(({ makes, address }) => (!isStill || !makes) && (address !== '/triage' || hasTriage)), [built, isStill, hasTriage])
  const offered = useMemo(() => lasting.filter(({ address }) => address !== '/team/:team/cycles' || hasCycles), [lasting, hasCycles])
  const home = homeOf(built, team)
  const isStarting = useIsStarting()
  const start = isStarting && !isStill ? built.find(({ is }) => is === 'first-start')?.address : undefined

  // ---- What the address leads to ----

  const here = whereTo(built, basics, address.path, home, start)
  const isOver = here.to === 'screen' && here.screen.over === true
  // A screen that stands over another one leaves that one where it is.
  // With its own choices, and its own place in the history.
  const [lastTab, setLastTab] = useState(tab.id)
  const switched = lastTab !== tab.id
  if (switched) setLastTab(tab.id)
  const [under, setUnder] = useState(isOver ? { path: '/', choices: '', entry: address.entry, step: address.step } : address)
  if (isOver && switched) {
    const at = tab.at - 1
    setUnder({ ...splitAddress(tab.entries[at] ?? '/'), entry: tab.keys[at] ?? address.entry, step: Math.max(0, at) })
  }
  if (!isOver && under !== address) setUnder(address)
  const below = isOver ? under : address
  let shown = isOver ? whereTo(built, basics, under.path, home, start) : here
  if (isOver && shown.to === 'elsewhere') shown = whereTo(built, basics, shown.address, home, start)
  const shownPath = below.path
  const linkedTeam = basics.teams.find((one) => one.repos.length > 0)
  const isAlone = shown.to === 'screen' && shown.screen.alone === true
  /** The first start is on the screen. Only its own buttons lead on, or it would stay unfinished. */
  const isSettingUp = isAlone && start !== undefined
  // An issue that goes to another team has another address then, and its screen goes on.
  const overName = useNameOf(here, address.path)
  const isSettings = shown.to === 'screen' && isSettingsScreen(shown.screen)

  // Remember the last screen outside of settings, so "Back to app" and Esc lead back there even
  // after looking at several settings pages or reloading.
  const beforeThisTab = () => {
    for (let step = tab.at - 1; step >= 0; step--) {
      const place = splitAddress(tab.entries[step] ?? '/')
      const line = find(built, place.path)?.screen
      if (line && !line.alone && !line.over && !isSettingsScreen(line)) return { ...place, step }
    }
    return undefined
  }
  const [beforeSettings, setBeforeSettings] = useState<ReturnPlace | undefined>(() =>
    readReturnPlace(readEntry(BEFORE_SETTINGS)) ?? beforeThisTab(),
  )
  if (!isOver && !isSettings && !isAlone && shown.to === 'screen') {
    if (
      beforeSettings?.path !== below.path ||
      beforeSettings.choices !== below.choices ||
      beforeSettings.step !== below.step
    ) {
      setBeforeSettings({ path: below.path, choices: below.choices, step: below.step })
    }
  } else if (switched) {
    setBeforeSettings(beforeThisTab())
  } else {
    const next = afterNavigation(beforeSettings, address.came, address.step)
    if (next !== beforeSettings) setBeforeSettings(next)
  }
  useEffect(() => {
    if (isSettings && !isOver && beforeSettings !== undefined) keepInEntry(BEFORE_SETTINGS, beforeSettings)
  }, [isSettings, isOver, beforeSettings, address.entry])
  const leaveSettings = () => {
    const move = settingsTarget(beforeSettings, address.step, home, tab.entries)
    if (!move) return
    if (move.kind === 'by') go.by(move.steps)
    else go.to(move.address)
  }

  // The sidebar follows the address to another team, once for each address. After that the owner
  // can choose another one, also on a screen that is about a project or an issue.
  const named = shown.to === 'screen' ? teamOf(shown.at, basics.teams)?.prefix : undefined
  const addressNamed = `${shownPath} ${named ?? ''}`
  const [followed, setFollowed] = useState<string>()
  if (followed !== addressNamed) {
    setFollowed(addressNamed)
    const alreadyListed = shown.to === 'screen' && shown.at.project && teamProjects.includes(shown.at.project)
    if (named !== undefined && !alreadyListed) setTeam(named)
  }

  const onTeam = (prefix: string) => {
    setTeam(prefix)
    // What the owner chose is where the next window begins. Not while it can't be kept.
    if (notNow === undefined) keepTeam(prefix)
    // The same place of the other team, if this is a place of a team.
    if (shown.to === 'screen' && shown.parts['team'] !== undefined) {
      const choices = shown.screen.address === '/team/:team/cycles' ? '' : address.choices
      go.to(addressOf(shown.screen.address, { ...shown.parts, team: prefix }) + choices)
    }
  }

  // ---- Its name ----

  const isThere = useCallback((of: string, page?: string) => built.some((line) => line.address === of && (page === undefined || page in (line.pages ?? {}))), [built])
  const titled = isOver ? here : shown
  const guide = useGuide(titled, address.choices, typeof copy === 'string')
  const { isOpen, toggle, open: openGuide, close: closeGuide, turn: guideTurn } = guide
  const lead = useLeadPanel(shownPath, below.choices, isOver || isAlone, isOpen ? closeGuide : undefined)
  const panel = isOpen && (
    <Panel
      guide={guide}
      at={titled.to === 'screen' ? titled.at : {}}
      canOpen={(path) => !isSettingUp && !!find(offered, path)}
      off={standing.is !== 'here' ? notNow : undefined}
      onSearchEverything={
        isThere('/search') && !isSettingUp
          ? (words) => {
              closeGuide()
              go.to(searchFor(words))
            }
          : undefined
      }
    />
  )
  useLayoutEffect(() => {
    if (isOpen) document.querySelector<HTMLElement>('.guide h2')?.focus()
  }, [isOpen, guideTurn])
  const row = useRow(titled.to === 'screen' ? (titled.at.issue ?? '') : '')
  /** The ID of an issue that the server says there isn't. Only it knows. */
  const [gone, setGone] = useState<string>()
  const { answer: views } = useSavedViews()
  const viewName = views?.find(({ id }) => viewAddress(id) === shownPath)?.name
  const name =
    titled.to === 'nowhere' || (titled.to === 'screen' && titled.at.issue !== undefined && titled.at.issue === gone)
      ? titleOf(titled)
      : titled.to === 'screen'
        ? viewName ?? nameOf(titled.screen, titled.at, row)
        : undefined
  const currentPlace = below.path + below.choices
  const canKeepLately =
    !isOver &&
    !isAlone &&
    shown.to === 'screen' &&
    !(shown.at.issue !== undefined && shown.at.issue === gone)
  const { star, own, openLayout, hasFavorites, tabNames, favoriteFor, favoriteFolders } = useFavorites(lasting, views, currentPlace, canKeepLately && !isStill ? name : undefined, rows, snoozed, tabs.row)
  const lately = useLately({ current: currentPlace, canKeep: canKeepLately, isStill })
  useEffect(() => {
    if (name !== undefined) document.title = name
  }, [name])
  const homeLine = home === undefined ? undefined : find(built, home)?.screen
  const homeNamed = home !== undefined && homeLine ? { address: home, name: nameOf(homeLine, { words: {} }) } : undefined

  // ---- Where somebody was ----

  const main = useRef<HTMLElement>(null)
  const [mounted, setMounted] = useState<HTMLElement | null>(null)
  const pendingSetting = useRef<(SettingTarget & { href: string }) | undefined>(undefined)
  const cancelSetting = useRef<(() => void) | undefined>(undefined)
  useEffect(() => () => {
    cancelSetting.current?.()
    cancelSetting.current = undefined
  }, [])
  const before = useRef({ below, entry: address.entry, tab: tab.id })
  useLayoutEffect(() => {
    const was = before.current
    if (was.entry === address.entry && was.below.path === below.path) return
    const frame = main.current
    if (!frame || frame !== mounted) return
    before.current = { below, entry: address.entry, tab: tab.id }
    // An address that was put in the place of another is the same entry under a new name.
    if (was.tab === tab.id && address.came === 'instead') moveOn(was.entry, address.entry)
    if (isOver) return
    // A press in an already visible pane leaves the caret exactly where it was pressed.
    // The tabs of the chats stand above the panes, and only Chats itself leaves the focus there.
    if (was.tab !== tab.id && (frame.contains(document.activeElement) || (below.path === '/chats' && document.activeElement?.closest('.window-chats')))) return
    // A setting on another part of the page that is open is looked for as on a new page.
    if (staysHere(was.below, below, address.came) && pendingSetting.current === undefined) return
    cancelSetting.current?.()
    cancelSetting.current = undefined
    const target = pendingSetting.current
    pendingSetting.current = undefined
    if (target && target.href === below.path) {
      const stop = bringSetting(frame, target, (text) => {
        toast({ text })
      })
      cancelSetting.current = stop
      return () => {
        stop()
        if (cancelSetting.current === stop) cancelSetting.current = undefined
      }
    }
    if (document.activeElement?.closest('.guide')) return
    if (address.came === 'back') return bringBack(frame, address.entry, focusPage)
    // A new screen: the focus goes to where it begins, unless the screen took it itself.
    if (!frame.contains(document.activeElement)) frame.focus()
    return
  }, [address, below, isOver, focusPage, mounted, tab.id])

  const chooseSetting = (hit: SettingHit, fromLink: boolean) => {
    const frame = main.current
    // Some controls, like saved looks, are on every tab.
    if (hit.href === below.path && (hit.choices !== undefined || below.choices === '' ||
      (hit.settingId !== undefined && frame?.querySelector(`[data-setting="${CSS.escape(hit.settingId)}"]`)))) {
      // It can be on another part of the page that is open. The search is empty again by now, and
      // its link gone before the click, so the link doesn't lead there.
      if (hit.choices !== undefined && hit.settingId !== undefined) {
        pendingSetting.current = { href: hit.href, id: hit.settingId, name: hit.name, focusLabel: hit.focusLabel, ifMissing: hit.ifMissing }
        go.to(hit.href + hit.choices, { instead: true })
        return
      }
      pendingSetting.current = undefined
      cancelSetting.current?.()
      cancelSetting.current = undefined
      if (frame) {
        if (hit.settingId !== undefined) {
          cancelSetting.current = bringSetting(
            frame,
            { id: hit.settingId, name: hit.name, focusLabel: hit.focusLabel, ifMissing: hit.ifMissing },
            (text) => {
              toast({ text })
            },
          )
        } else {
          frame.focus()
        }
      }
      return
    }
    pendingSetting.current =
      hit.settingId !== undefined
        ? { href: hit.href, id: hit.settingId, name: hit.name, focusLabel: hit.focusLabel, ifMissing: hit.ifMissing }
        : undefined
    // A hit for this path leaves with the search results before its link can navigate.
    if (!fromLink || hit.href === below.path) go.to(hit.href + (hit.choices ?? ''))
  }

  // ---- The sidebar ----

  const projectFold = useSideFold(prefs.projects, notNow)
  const shiftFold = useSideFold(prefs.shift, notNow)
  const [hidden, setHidden] = useSideFold(prefs.hidden, notNow)
  const canToggle = !isAlone && !isSettings
  const sideButton = useRef<HTMLButtonElement>(null)
  const [said, setSaid] = useState('')
  const sideAction = hidden ? 'Show main sidebar' : 'Hide main sidebar'
  const toggleSidebar = () => {
    // Moving focus out of a rename can save an unfinished name.
    if (!canToggle || (!hidden && document.querySelector('#sidebar .rename'))) return false
    if (document.activeElement?.closest('#sidebar')) sideButton.current?.focus()
    setHidden(!hidden)
    setSaid(hidden ? 'Main sidebar shown.' : 'Main sidebar hidden.')
    return true
  }
  const isSmall = useSmallWindow()
  const usual = isSmall ? 224 : 236
  const [keptWidth, keepWidth] = usePref<number>(prefs.width, 0)
  const [dragged, setDragged] = useState<number>()
  const requested = dragged ?? keptWidth
  const chosen = (requested === ICONS && canToggle) || (requested >= NARROWEST && requested <= WIDEST) ? requested : undefined
  const onWidth = (width: number | undefined, isDone: boolean) => {
    // While Nonlinear doesn't answer it is only so in this window.
    if (isDone && notNow === undefined) {
      keepWidth(width ?? 0)
      setDragged(undefined)
    } else {
      // At once. Else the next width can still wait when the browser tells a long list how wide it is.
      // React Aria makes React draw right then, the list changes again while it is being told, and
      // the browser complains.
      flushSync(() => { setDragged(width ?? usual) })
    }
  }

  // ---- Keys ----

  const keys = useRef<ScreenKeys>(undefined)
  const undoing = useUndoing()
  /** The last Esc was for something on the page: it closed that, or was pressed in a field. What
      it closed is gone before the window hears of the key. */
  const isEscTaken = useRef(false)
  const [open, setOpen] = useState<string>()
  const beforeAlways = useRef<FocusBack>(undefined)
  const isMenuOrList = open !== undefined && always.some(({ name, key }) => name === open && (key === 'command' || key === 'shortcuts'))
  const canGuideHere = () => {
    if (document.querySelector('.pop:not([data-exiting])') !== null) return false
    if (document.querySelector('.veil:not([data-exiting]) [role=alertdialog]') !== null) return false
    const veils = document.querySelectorAll('.veil:not([data-exiting])').length
    return veils <= (isOver ? 1 : 0) + (isMenuOrList ? 1 : 0)
  }
  const actGuide = (openOnly: boolean) => {
    // First of all: an open guide closes also behind a list or ⌘K, which stay with their keys.
    // Whoever only wants it open keeps the article that they were reading.
    if (isOpen) {
      if (!openOnly) closeGuide()
      return
    }
    if (!canGuideHere()) return
    if (isMenuOrList) {
      setOpen(undefined)
      openGuide(undefined, { takes: true, returnTo: beforeAlways.current })
      return
    }
    openGuide(undefined, { returnTo: captureFocus(isOver) })
  }
  const onMenuGuide = useEffectEvent((event: Event) => {
    event.preventDefault()
    const detail: unknown = event instanceof CustomEvent ? event.detail : undefined
    const openOnly = typeof detail === 'object' && detail !== null && 'open' in detail && detail.open === true
    actGuide(openOnly)
  })
  // Capture phase so a list or cell that stops keys from bubbling still lets the page handle ⌘?
  // and swallow its repeats instead of letting them reach the Mac's Help menu.
  const onGuideKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || isComposing(event) || !isKeyFor('guide', event, { repeats: true })) return
    event.preventDefault()
    event.stopPropagation()
    if (!event.repeat) actGuide(false)
  })
  useEffect(() => {
    const onGuide = (event: Event) => {
      onMenuGuide(event)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        isEscTaken.current = event.repeat || isInGuide() || document.querySelector('.veil, .pop') !== null ||
          [event.target, document.activeElement].some((at) => at instanceof Element && at.closest(WRITING) !== null)
      }
      onGuideKey(event)
    }
    window.addEventListener('nonlinear:guide', onGuide)
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('nonlinear:guide', onGuide)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [])
  const newTab = (href = home ?? '/') => {
    if (isSettingUp) toast({ text: 'Finish setting up Nonlinear first.', icon: 'blocked' })
    else tabs.act({ open: href })
  }
  const closeTab = (id: number) => {
    if (tabs.row.tabs.length > 1) tabs.act({ close: id })
    else if (tabs.row.active === id) window.close()
  }
  const to = (address: string) => {
    if (isSettingUp) toast({ text: 'Finish setting up Nonlinear first.', icon: 'blocked' })
    // The Mac's menu asks for it as the key does.
    else if (address !== '/new' || isOver || !press('new')) go.to(address)
  }
  useOwnKeys({ ...go, to, tabs, newTab, closeTab, isSettingUp })
  useListKeys(main)
  const press = (does: Does) => {
    if (!isInGuide() && keys.current?.act(does) === true) return true
    if (does === 'bell' && !isInGuide()) {
      const bell = main.current?.querySelector<HTMLButtonElement>('[data-bell]')
      bell?.dispatchEvent(new Event('nonlinear:follow'))
      return !!bell
    }
    if (does === 'guide') {
      actGuide(false)
      return true
    }
    // The message may have gone, or the change may still be on its way.
    if (does === 'undo' && shown.to === 'screen' && !isOver && !isAlone) {
      return undoing.undoLast(shown.at.issue)
    }
    if (does === 'back' && isSettings && !isOver && !isAlone) {
      const active = document.activeElement
      if (active instanceof Element && main.current?.contains(active) === true && active.closest(WRITING) !== null) {
        return false
      }
      leaveSettings()
      return true
    }
    if (does === 'back' && shown.to === 'screen' && !isOver && !isAlone) {
      const list = isEscTaken.current ? undefined : listOf(shown.screen, shown.at, home)
      if (list === undefined) return false
      // As ⌘[ does. In a window that began here there is nothing before it.
      if ((address.step ?? 0) > 0) go.back()
      else go.to(list, { instead: true })
      return true
    }
    const piece = always.find(({ key }) => key === does)
    if (piece) {
      if (open === undefined) beforeAlways.current = captureFocus(isOver)
      setOpen(piece.name)
      return true
    }
    // From a screen that stands alone, such as the first start, only the screen leads on.
    if (isAlone) return false
    if (does === 'main-sidebar') return toggleSidebar()
    const line = offered.find(({ key }) => key === (does === 'new-template' ? 'new' : does))
    const leads = line && entryOf(line, team)
    if (leads === undefined) return false
    // Whoever is writing one already goes on with it.
    const to = line?.key === 'new' && !isOver ? newIssuesOf(store).opensHere() : leads
    go.to(does === 'new-template' ? `${to}${to.includes('?') ? '&' : '?'}template=choose` : to)
    return true
  }
  const sideToggle = { button: sideButton, action: sideAction, hidden, onPress: toggleSidebar }
  const tools = (
    <div
      ref={windowTools}
      className="window-tools"
      role="region"
      aria-label="Window"
      style={{ width: chosen === ICONS ? NARROWEST : chosen ?? usual }}
    >
      <Arrow back available={(address.step ?? 0) > 0} onPress={go.back} />
      <Arrow available={canForward} onPress={go.forward} />
      {canToggle && (
        <Broke as="piece" name="The sidebar’s waiting count" fallback={<SideButton {...sideToggle} useCount={undefined} />}>
          <SideButton {...sideToggle} useCount={offered.find(({ address }) => address === '/waiting')?.useCount} />
        </Broke>
      )}
      {always.map(({ key, name }) => key === 'command' || key === 'shortcuts' ? (
        <TooltipTrigger key={key} delay={250} closeDelay={0}>
          <Button look="quiet" size="small" label={name} preventFocusOnPress={key === 'command'} onPress={() => { press(key) }}>
            <Keys press={capsFor(key)} silent />
          </Button>
          <Tooltip className="off-why" placement="bottom" offset={7}>{name}</Tooltip>
        </TooltipTrigger>
      ) : null)}
    </div>
  )
  useShortcuts(() => isInGuide() ? 'page' : keys.current?.where() ?? 'page', press)
  const reach = useMemo(() => {
    if (isAlone) return []
    const line = offered.find(({ address }) => address === '/view/:view')
    return [...reachOf(offered, team), ...(line && views ? views.map(({ id, name, icon }) => ({
      name, address: viewAddress(id), line: { ...line, icon: viewIcon(icon) },
    })) : [])]
  }, [isAlone, offered, team, views])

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
      return found && { title: found.title, href: addressOf('/issue/:issue', { issue: found.id }), status: found.status_kind }
    },
    [store],
  )
  const takeKeys = useCallback((mine: ScreenKeys) => {
    keys.current = mine
    return () => {
      if (keys.current === mine) keys.current = undefined
    }
  }, [])
  const agent = useCallback((name: string) => {
    const one = basics.crew.find((member) => member.name === name)
    return one && isThere('/crew/:page?') ? agentPage(one.id) : undefined
  }, [basics.crew, isThere])
  const instead = address.came === 'instead'
  const around = useMemo<AroundAScreen>(() => ({
    favorite: star, favoriteFor, favoriteFolders, entry: below.entry, instead, takeKeys, isBuilt: isThere, team, guide: { isOpen, toggle, open: (id) => { openGuide(id, { takes: true, returnTo: captureFocus(false) }) } },
  }), [star, favoriteFor, favoriteFolders, below.entry, instead, takeKeys, isThere, team, isOpen, toggle, openGuide])
  /** For a screen that stands over another: it has no keys of the list, and its own entry. */
  const aroundOver = useMemo<AroundAScreen>(() => ({ favoriteFor, entry: address.entry, instead, takeKeys: () => () => undefined, isBuilt: isThere, team }), [favoriteFor, address.entry, instead, isThere, team])
  const over = useMemo<AroundAScreen>(() => ({ ...aroundOver, guide: { isOpen, toggle, dialog: true } }), [aroundOver, isOpen, toggle])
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

  const beside = (canToggle && hidden) || isAlone ? 0 : chosen ?? usual
  return (
    <PaneLayout openLayout={openLayout} beside={beside} tabs={tabs} names={tabNames} alone={isSettingUp}>
    <SendWithContext value={sendWith === 'usual' ? undefined : sendWith}>
    <LeadPanel value={lead.controls}>
    <WordCountChoice value={wordCount}>
    <LinksProvider openLink={openLink} issue={issue} agent={agent} onGo={go.to}>
      <Around value={around}><ActionHost>
        <div className="window">
          <div className="unseen skip">
            <Button look="primary" onPress={() => main.current?.focus()}>Skip to the screen</Button>
          </div>
          <CopyBar
            copy={copy}
            teams={typeof copy === 'object' && 'practice' in copy ? basics.teams.map(({ name }) => name) : undefined}
            actions={typeof copy === 'object' ? ('backup' in copy ? <BackupActions /> : <PracticeActions />) : undefined}
          />
          <AwayBar standing={standing} onTryNow={store.tryNow} />
          {linkedTeam && standing.is === 'here' && !shownPath.endsWith('/settings/github') && (
            <GitHubBar href={addressOf('/team/:team/settings/:page?', { team: linkedTeam.prefix, page: 'github' })} />
          )}
          <span className="unseen" role="status">{said}</span>
          <div className="window-body" data-sidebar-hidden={((canToggle && hidden) || isAlone) || undefined}>
            {!isSettingUp && <div className="window-bar">
              {tools}
              <WindowTabs tabs={tabs} beside={beside} names={tabNames} screens={lasting} onNew={newTab} onClose={closeTab} />
            </div>}
            {canToggle && hidden && <span className="side-reveal" aria-hidden="true" />}
            {!isAlone &&
              (isSettings ? (
                <LiveSettingsSide
                  shiftFold={shiftFold}
                  offered={offered}
                  team={team}
                  current={shownPath === '/preferences/permissions' && new URLSearchParams(below.choices).get('group') === 'ai'
                    ? shownPath + '?group=ai' : shownPath}
                  onBack={leaveSettings}
                  onChoose={chooseSetting}
                  width={chosen ?? usual}
                  isUsual={chosen === undefined}
                  onWidth={onWidth}
                />
              ) : (
                <Sidebar
                  built={offered}
                  teams={basics.teams}
                  team={team}
                  onTeam={onTeam}
                  onNew={() => { press('new') }}
                  projects={teamProjects}
                  own={own}
                  projectFold={projectFold}
                  ProjectActions={LiveProjectActions}
                  rows={rows}
                  waiting={waitingByTeam}
                  onShift={<LiveOnShift compact={hasFavorites} offered={offered} team={team} shiftFold={shiftFold} isSmall={isSmall} returnTo={() => main.current} />}
                  here={shown.to === 'screen' ? { line: shown.screen, project: shown.at.project?.id } : undefined}
                  width={chosen ?? usual}
                  isUsual={chosen === undefined}
                  onWidth={onWidth}
                />
              ))}
            <ScreenPanes>
              {(one, active, split) => {
                const place = active ? below : { ...splitAddress(addressOfTab(one)), entry: entryOfTab(one) }
                const screen = active ? shown : whereTo(built, basics, place.path, home, start)
                // A press picks its pane first. If a button got another name then, the press would no longer count.
                const label = split ? tabNames[tabs.row.tabs.indexOf(one)]?.name ?? name : name
                return (
                  <InTab tab={one} act={tabs.act}>
                    <PaneActive value={active}>
                      <TabScreen active={active} tab={one} around={around} frame={main} mounted={setMounted}
                        name={label} panel={active && !isOver && (panel || lead.panel)}
                        leads={screen} path={place.path} choices={place.choices} entry={place.entry} home={homeNamed}
                        close={place.path === '/quick' ? () => { closeTab(one.id) } : close}
                        onGone={active ? setGone : ignoreGone} onTurned={active ? onTurned : undefined} isUnder={active && isOver} />
                    </PaneActive>
                  </InTab>
                )
              }}
            </ScreenPanes>
          </div>
        </div>
      </ActionHost></Around>
      <Around value={over}>
        {isOver && <Shown key={`${String(tab.id)}-${overName}`} leads={here} path={address.path} choices={address.choices} home={homeNamed} close={close} onGone={setGone} isOver />}
        {isOver && panel && createPortal(panel, document.body)}
      </Around>
      <Around value={aroundOver}>
        {always.map(({ name: piece, always: Piece }) => {
          const onClose = () => {
            setOpen((now) => (now === piece ? undefined : now))
          }
          return (
            <Broke key={piece} as="piece" name={piece} onBroke={onClose}>
              <Piece
                isOpen={open === piece}
                onClose={onClose}
                press={press}
                sidebarAction={canToggle ? sideAction : undefined}
                onTeam={onTeam}
                reach={reach}
                offered={offered}
                lately={lately}
                chooseSetting={(hit) => { chooseSetting(hit, false) }}
                openGuide={(id) => { openGuide(id, { takes: true, returnTo: beforeAlways.current }) }}
              />
            </Broke>
          )
        })}
      </Around>
      <FilesFromBefore />
      <NameChanged />
      <FromTheMac isStarting={start !== undefined} />
      <Toasts>
        <NotSaved />
      </Toasts>
    </LinksProvider>
    </WordCountChoice>
    </LeadPanel>
    </SendWithContext>
    </PaneLayout>
  )
}

/** Says which files were on their way when this page was loaded again, wherever that was. */
function FilesFromBefore() {
  const files = onTheirWay(useStore())
  const go = useGo()
  const undoing = useUndoing()
  useLayoutEffect(() => { files.tells(undoing) }, [files, undoing])
  useEffect(() => { files.saysWhatWasLost(go.to) }, [files, go])
  return null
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

const ignoreGone = () => undefined
const noKeys = () => () => undefined

function TabScreen({ active, tab, around, frame: frameRef, mounted, name, panel, entry, ...screen }: ShownProps & {
  active: boolean
  tab: Tab
  around: AroundAScreen
  frame: RefObject<HTMLElement | null>
  mounted: (at: HTMLElement | null) => void
  name: string | undefined
  panel: ReactNode
  entry: string
}) {
  const local = useRef<HTMLElement>(null)
  const key = useNameOf(screen.leads, screen.path)
  const alone = screen.leads.to === 'screen' && screen.leads.screen.alone
  const href = addressOfTab(tab)
  const pin = !active && around.favoriteFor?.(href)
  const behind = {
    ...around, entry, instead: false, takeKeys: noKeys,
    favorite: pin && pin.show && <FavoriteStar isOn={pin.isOn} off={pin.off} onChange={pin.toggle} />,
    guide: around.guide && { ...around.guide, isOpen: false },
  }
  useLayoutEffect(() => {
    if (active) {
      frameRef.current = local.current
      mounted(local.current)
      return () => { frameRef.current = null }
    }
    const box = local.current
    if (box) return bringBack(box, entry, false)
    return
  }, [active, entry, frameRef, mounted])
  return (
    <Around value={{
      ...(active ? around : behind), choices: screen.choices, pane: tab.id,
      pageActions: name ? { name, href } : undefined,
    }}>
      <ScreenFrame id={active ? 'content' : `pane-${String(tab.id)}`} role={active ? undefined : 'region'} data-background={!active || undefined}
        frame={local} path={screen.path} panel={panel} className={alone ? 'main main-alone' : 'main'} tabIndex={-1}
        aria-label={name}
        onScrollCapture={({ target }) => {
          if (!(target instanceof HTMLElement) || target.dataset['place'] === undefined) return
          const place = placeOf(entry)
          const { scrollTop: top, scrollLeft: left } = target
          if (place.isBroughtBack !== true) place.scrolled.set(target.dataset['place'], { top, left, rest: target.scrollHeight - target.clientHeight - top })
        }}
        onFocusCapture={({ target, currentTarget }) => {
          if (target !== currentTarget) placeOf(entry).focus = nameOfFocus(target, currentTarget)
        }}>
        <ChoicesBelow value={screen.isUnder ? screen.choices : undefined}>
          <Shown key={key} {...screen} />
        </ChoicesBelow>
      </ScreenFrame>
    </Around>
  )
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
      gone={(says, current) => <GoneIssue id={at.issue ?? ''} current={current} says={says} home={home} />}
    >
      {drawn}
    </ForAnIssue>
  )
}

/** The right address for the same thing: the window goes there, and the wrong one isn't kept. */
function Elsewhere({ address }: { address: string }) {
  const go = useGo()
  const { entry } = useAddress()
  const entryNow = useEntryNow()
  useEffect(() => {
    // Whoever has gone on meanwhile stays where they went.
    if (entryNow() === entry) go.to(address, { instead: true })
  }, [go, address, entry, entryNow])
  return null
}

interface ForAnIssueProps {
  id: string
  /** The address of the same screen for another ID. Without it the window goes nowhere now. */
  now: ((id: string) => string) | undefined
  /** What stands there if there is no such issue, by what the server says of it. */
  gone: (says: string, current: string) => ReactNode
  onGone: (id: string | undefined) => void
  children: ReactNode
}

/** A screen about one issue. An issue that was moved to another team has a new ID, and its old
    one leads there, while the screen goes on. One that is in the trash, or never was, has no
    screen. */
function ForAnIssue({ id, now, gone, onGone, children }: ForAnIssueProps) {
  const { issue, isGone, goneIssue, problem = '' } = useIssue(id)
  const called = useCalledNow(id)
  useEffect(() => {
    // One can come back from the trash.
    onGone(isGone ? id : undefined)
  }, [isGone, id, onGone])
  if (isGone) return gone(problem, goneIssue ?? called)
  return (
    <>
      {children}
      {now && called !== id && issue?.id === called && <Elsewhere address={now(called)} />}
    </>
  )
}

// A dialog can have its own Back button. Readers that don't recognize inert
// mustn't find the window's navigation behind it.
function windowTools(tools: HTMLDivElement | null) {
  const frame = tools?.closest<HTMLElement>('.window')
  if (!tools || !frame) return
  const sync = () => {
    if (frame.inert) tools.setAttribute('aria-hidden', 'true')
    else tools.removeAttribute('aria-hidden')
  }
  sync()
  const observer = new MutationObserver(sync)
  observer.observe(frame, { attributeFilter: ['inert'] })
  return () => { observer.disconnect() }
}

function Arrow({ back = false, available, onPress }: { back?: boolean; available: boolean; onPress: () => void }) {
  const label = back ? 'Back' : 'Forward'
  const hint = back ? 'Back (⌘[)' : 'Forward (⌘])'
  return (
    <TooltipTrigger delay={250} closeDelay={0} isDisabled={!available}>
      <IconButton icon="chevron" label={label} size={26} again off={available ? undefined : hint} onPress={onPress} />
      <Tooltip className="off-why" placement="bottom" offset={7}>{hint}</Tooltip>
    </TooltipTrigger>
  )
}

function SideButton({ button, action, hidden, onPress, useCount = () => undefined }: {
  button: React.RefObject<HTMLButtonElement | null>
  action: string
  hidden: boolean
  onPress: () => void
  useCount: Built['useCount']
}) {
  const waiting = useCount() ?? 0
  const dot = hidden && waiting > 0
  const label = dot ? `${action}, ${String(waiting)} waiting on you` : action
  return (
    <TooltipTrigger delay={250} closeDelay={0}>
      <IconButton ref={button} icon="sidepanel" size={26} label={label} again data-waiting={dot || undefined}
        aria-controls="sidebar" aria-expanded={!hidden} aria-keyshortcuts="Control+Meta+S" onPress={onPress} />
      <Tooltip className="off-why" placement="bottom" offset={7}>{label} ({capsFor('main-sidebar').join('')})</Tooltip>
    </TooltipTrigger>
  )
}

interface LiveSettingsSideProps {
  shiftFold: SideFold
  offered: readonly Built[]
  team: string | undefined
  current: string
  onBack: () => void
  onChoose: (hit: SettingHit, fromLink: boolean) => void
  width: number
  isUsual: boolean
  onWidth: (width: number | undefined, isDone: boolean) => void
}

function useOnShift(offered: readonly Built[], team: string | undefined) {
  const { answer: crew } = useAnswer(CREW, byWork)
  const crewLine = offered.find(({ address }) => address === '/crew/:page?')
  const crewHref = crewLine && entryOf(crewLine, team)
  const stop = useStop()
  return useMemo(() => {
    const agents = crew && crewHref !== undefined ? onShiftFrom(crew, crewHref) : []
    if (!stop) return agents
    // Who hasn't heard it yet still works, and says so.
    const heard = new Set(stop.asked.filter(({ heard_at }) => heard_at !== null).map((one) => one.crew))
    return agents.map((agent) => (heard.has(agent.id) ? { ...agent, state: 'Told to stop', color: 'mut' as const, loud: false } : agent))
  }, [crew, crewHref, stop])
}

function LiveOnShift({ compact, offered, team, shiftFold, isSmall, returnTo }: Pick<LiveSettingsSideProps, 'offered' | 'team' | 'shiftFold'> & { compact: boolean; isSmall: boolean; returnTo: () => HTMLElement | null }) {
  const agents = useOnShift(offered, team)
  const stopped = useStopped()
  if (compact) return <>{stopped && <StoppedLink returnTo={returnTo} />}<OnShiftLine agents={agents} /></>
  return (
    <section className={agents.length || stopped ? 'side-group' : undefined} hidden={agents.length === 0 && !stopped}>
      <ShiftGroup agents={agents} fold={shiftFold} isRow={isSmall} returnTo={returnTo} stopped={stopped} />
    </section>
  )
}

/** Connects SettingsSide to the store's live crew and "Waiting on you" count while in settings. */
function LiveSettingsSide({ offered, team, shiftFold, current, onBack, onChoose, width, isUsual, onWidth }: LiveSettingsSideProps) {
  const agents = useOnShift(offered, team)
  const stopped = useStopped()
  const { showByAI } = useAIs()
  const groups = useMemo(() => buildSettingsGroups(offered).map((group) => ({
    ...group, pages: group.pages.flatMap((page) => page.id === 'permissions' && showByAI
      ? [page, { id: 'by-ai', name: 'By AI', href: page.href + '?group=ai' }] : [page]),
  })), [offered, showByAI])
  const waitingLine = offered.find(({ address }) => address === '/waiting')
  const waitingHref = waitingLine && entryOf(waitingLine, team)
  return (
    <SettingsSide
      groups={groups}
      current={current}
      onBack={onBack}
      onChoose={onChoose}
      waiting={waitingHref !== undefined ? { href: waitingHref, useCount: waitingLine?.useCount } : undefined}
      onShift={{ agents, fold: shiftFold, stopped }}
      width={width}
      isUsual={isUsual}
      onWidth={onWidth}
    />
  )
}
