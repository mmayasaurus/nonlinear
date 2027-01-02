import { SETTINGS, settingsHref } from '../settings/table.ts'
import { useAskOpinions } from '../opinions/asking.ts'
import { use, useEffect, useMemo, useState } from 'react'
import { focusedOffer } from '../../parts/actions/keys.ts'
import { useFocusedCommands } from '../../parts/actions/offer.tsx'
import type { IconName } from '../../icons/icons.ts'
import { capsFor, issueViews, mineViews } from '../../keys.ts'
import { ProjectMark, StatusMark } from '../../icons/marks.tsx'
import { toast } from '../../parts/toast.tsx'
import { offToWrite } from '../../parts/away.ts'
import { hasWords, plain } from '../../parts/plain.ts'
import { useBasics, useNotNow, useRows, useStore } from '../../store/hooks.tsx'
import type { Edit } from '../../wire/Edit.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { chatCommandsNow } from '../chats/live.tsx'
import { useIssueCopies } from '../issues/live-actions.tsx'
import { useFind, useLook, useSettled, stillReading, WhileReading } from '../find/look.ts'
import { FactInFull } from '../find/fact.tsx'
import { aboutFile, alreadyShown, keyOf, kindOf, hitIcons, reasons, titleOf, withPlace, type SearchHit } from '../find/hits.ts'
import { isFact, leadsTo, pageHref, searchFor } from '../find/leads.ts'
import { toFlagged } from '../issues/edits.ts'
import { scaleOf } from '../estimates/scale.ts'
import { lookNow } from '../issues/look.tsx'
import { quoteNow, type ActiveQuote } from '../issue/quote.ts'
import { useNewIssues } from '../new/live.tsx'
import { Around, useIsBuilt, useTeamShown } from '../shell/around.ts'
import { activeLead } from '../plan/lead-set.tsx'
import { LeadPanel } from '../plan/panel.tsx'
import { useSaidEdit } from '../shell/noted.ts'
import { find, useAddress, useGo, useTabs } from '../shell/router.tsx'
import { addressOf, lookUp, type AlwaysProps } from '../shell/screen.ts'
import { LivePause } from '../crew/live-pause.tsx'
import { useLastChange, useUndoing } from '../shell/undoing.tsx'
import { aboutNow, issueAt, type About } from './about.ts'
import { settingCommands } from './settings.ts'
import { CommandMenu } from './command-menu.tsx'
import { anywhereAmong, onIssue, onSeveral, type Command, type CommandGroup, type OnIssue, type OnSeveral, type Reached } from './commands.tsx'
import { Doing, type Do } from './doing.tsx'
import { latelyIds, pageFileNames, resolveLately, useLatelyFiles, useLatelyPageFiles, type LatelyIcon } from './lately.ts'

/** So many issues at most stand in the menu. For the others there is Search. */
const MOST = 30

/** For the screens that have no icon of their own, because nothing in the sidebar leads there. */
const icons: Record<string, IconName | undefined> = { '/history': 'away', '/trash': 'trash', '/drafts': 'text', '/teams/new': 'crew', '/projects/new': 'folder' }

function latelyIcon(icon: LatelyIcon): Command['icon'] {
  if (typeof icon === 'string') return icon
  if (icon.kind === 'status') return <StatusMark kind={icon.status} size={17} silent />
  return <ProjectMark color={icon.color} />
}

/** The command menu, with what the screen that is open is about, and all that can be reached. */
export function LiveCommandMenu({ isOpen, onClose, press, reach, offered, lately, openGuide, chooseSetting, sidebarAction, onTeam }: AlwaysProps) {
  const store = useStore()
  const basics = useBasics()
  const { crew } = basics
  const off = useNotNow()
  const go = useGo()
  const tabs = useTabs()
  const ask = useAskOpinions()
  const pin = use(Around)?.favoriteFor
  const { path } = useAddress()
  const isBuilt = useIsBuilt()
  const team = useTeamShown()
  const undoing = useUndoing()
  const newIssues = useNewIssues()

  // What it is about is decided when it opens, by what has the focus then.
  const [opened, setOpened] = useState<{ isOpen: boolean; at?: Element | undefined; about: About; quote: ActiveQuote | undefined; chat: CommandGroup | undefined }>({ isOpen: false, about: undefined, quote: undefined, chat: undefined })
  if (opened.isOpen !== isOpen) setOpened({ isOpen, at: isOpen ? focusedOffer() : undefined, about: isOpen ? aboutNow(path) : opened.about, quote: isOpen ? quoteNow() : opened.quote, chat: isOpen ? chatCommandsNow() : opened.chat })
  const { about, quote, chat } = opened
  const { collect, group } = useFocusedCommands(opened.at)
  const [pausing, setPausing] = useState(false)
  const [doing, setDoing] = useState<Do>()
  const doNext = (next: Omit<Do, 'nth'>) => {
    setDoing((before) => ({ ...next, nth: (before?.nth ?? 0) + 1 }))
  }

  const all = useRows()
  const ids = about === undefined ? [] : 'selected' in about ? about.selected.ids : [about.issue]
  // An old issue may be missing from the window's rows. Its own page needs it right away.
  const here = issueAt(path)
  const at = offered && find(offered, path)
  const place = at && lookUp(at.screen, at.parts, basics, path)
  const isMine = place?.to === 'screen' && place.screen.address === '/mine'
  const canSwitch = place?.to === 'screen' && (isMine || place.screen.address === '/team/:team/issues' || place.screen.address === '/view/:view' ||
    (place.screen.address === '/project/:project/:page?' && place.at.page === 'issues'))
  /** Nothing in here leads away from the first start, or it would stay unfinished. */
  const isSettingUp = place?.to === 'screen' && place.screen.is === 'first-start'
  // Wait for ⌘K before looking up names. A recent file may be on its way to the trash.
  const { issues: recentIssues, files: latelyFiles, pageFiles } = useMemo(
    () => isOpen && lately ? latelyIds(lately.addresses, store.calledNow) : { issues: [], files: [], pageFiles: [] },
    [isOpen, lately, store],
  )
  const fileAnswers = useLatelyFiles(latelyFiles)
  const pageAnswers = useLatelyPageFiles(pageFiles)
  const recentFolders = isOpen && isBuilt('/docs') && typeof basics.copy !== 'object' && lately?.addresses.some((address) => /[?&]folder=/.test(address))
  const folders = useLook(recentFolders ? 'folders' : undefined, { parts: ['pages', 'trash', 'projects'] })
  const [typed, setTyped] = useState('')
  const [fact, setFact] = useState<SearchHit>()
  const words = typed.trim()
  const recentDocs = isOpen && isBuilt('/docs') && lately?.addresses.some((address) => /[?&]doc=/.test(address))
  const documents = useLook(recentDocs ? { pages: { project: null, words: '' } } : undefined, { parts: ['pages'] })
  const docs = documents?.answer
  const settled = useSettled(words)
  const results = useFind(isOpen && !isSettingUp && settled === words && reach.length > 0 ? words : '', MOST)?.answer
  const needed = isOpen ? [...new Set([...ids, ...recentIssues])] : here === undefined ? [] : [here]
  const older = needed.filter((id) => store.row(id) === undefined)
  const asked = useLook(older.length === 0 ? undefined : { window: { rows: { these: older } } }, { issues: older })?.answer
  const rowOf = (id: string) => store.row(id) ?? asked?.rows.find((row) => row.id === id)
  const rows = ids.flatMap((id) => rowOf(id) ?? [])
  const lead = use(LeadPanel)
  const current = here ? rowOf(here)?.project : place?.to === 'screen' ? place.at.project?.id : undefined
  const conversations: CommandGroup[] = []
  if (isOpen && lead && !isSettingUp && reach.length && isBuilt('/chats')) {
    const led = basics.projects.filter((one) => activeLead(one, crew)).sort((a, b) => Number(b.id === current) - Number(a.id === current))
    if (led.length) conversations.push({
      title: 'Orchestrators',
      commands: led.map(({ id, name }) => ({
        id: 'orchestrator ' + String(id),
        icon: 'comment',
        words: `Ask the orchestrator of ${name}`,
        note: id === current ? here ?? 'This project' : undefined,
        onDo: () => { lead.open(id, id === current ? here ?? null : null) },
      })),
    })
  }

  // Its lines stay as they were when it opened, and none comes in under somebody's hands. So it
  // waits for them. Not for long: the rest of the menu is there without them.
  const filesWaiting = [...fileAnswers.values(), ...pageAnswers.values()].some(({ answer, problem }) => answer === undefined && problem === undefined)
  const isMissing =
    isOpen &&
    off === undefined &&
    ((older.length > 0 && asked === undefined) ||
      filesWaiting ||
      (recentFolders === true && !folders?.answer && !folders?.problem) ||
      (recentDocs === true && !docs && !documents?.problem) ||
      (lately?.isWaiting === true && lately.addresses.length === 0))
  const [isLate, setIsLate] = useState(false)
  if (isLate && !isOpen) setIsLate(false)
  useEffect(() => {
    if (!isMissing) return
    const timer = setTimeout(() => { setIsLate(true) }, 1_000)
    return () => { clearTimeout(timer) }
  }, [isMissing])

  const { last, none } = useLastChange()

  const save = useSaidEdit()
  // The window says what isn't saved, and why.
  const edit = (edits: Edit[]) => { save(edits).catch(() => undefined) }
  const { onCopy: copy, onCopyBranch } = useIssueCopies()
  const withOne = (row: IssueRow) => (does: OnIssue) => {
    switch (does.what) {
      case 'look':
        lookNow()?.(row.id)
        return
      case 'history':
        go.to(addressOf('/issue/:issue/history', { issue: row.id }))
        return
      case 'copy':
        copy([row.id])
        return
      case 'branch':
        onCopyBranch(row.id)
        return
      case 'flag':
        edit(toFlagged([row], does.on))
        return
      case 'label':
      case 'owner':
        doNext({ what: `${does.what}s`, rows: [row] })
        return
      default:
        doNext({ what: does.what, rows: [row] })
    }
  }
  const withSeveral = (what: OnSeveral) => {
    if (what === 'none') {
      if (about && 'selected' in about) about.selected.onNone()
    } else if (what === 'copy') copy(ids)
    else if (what === 'flag-on' || what === 'flag-off') edit(toFlagged(rows, what === 'flag-on'))
    else doNext({ what, rows })
  }
  const baseIts = rows.length === 0 ? [] : [
    about && 'selected' in about
      ? onSeveral(rows, withSeveral, off, { canMove: basics.teams.length > 1 })
      : onIssue(rows[0] as IssueRow, crew, withOne(rows[0] as IssueRow), off, { tabs, inList: about?.inList === true, href: about?.href, pin: rows[0] && pin?.(addressOf('/issue/:issue', { issue: rows[0].id })), hasHistory: isBuilt('/issue/:issue/history'), canMove: basics.teams.length > 1, hasEstimate: scaleOf(basics, rows[0]?.team) !== undefined, canLook: about !== undefined && 'issue' in about && about.inList === true && lookNow() !== undefined }),
  ]
  const quoteCommand: Command | undefined =
    quote && offToWrite(off) === undefined
      ? { id: 'quote-in-comment', words: 'Quote in a comment', icon: 'comment', onDo: quote.quote }
      : undefined
  const its: CommandGroup[] =
    quoteCommand === undefined
      ? baseIts
      : baseIts[0]
        ? [{ ...baseIts[0], commands: [quoteCommand, ...baseIts[0].commands] }, ...baseIts.slice(1)]
        : [{ title: here ?? 'This issue', commands: [quoteCommand] }]

  const places = reach.map(({ name, address, line }): Reached & { makes: boolean; isSearch: boolean } => ({
    name, address, icon: line.icon ?? icons[line.address] ?? 'point', key: line.key, makes: line.makes === true, isSearch: line.key === 'search',
  }))
  // From a screen that stands alone, such as a chat in its own window, only the screen leads on.
  const teams: Command[] = []
  if (isOpen && !isSettingUp && reach.length > 0 && team) {
    const settings = offered?.find(({ is }) => is === 'team-settings')
    if (settings) teams.push({
      id: `team settings ${team}`, words: 'Team settings', icon: 'display',
      onDo: () => { go.to(addressOf(settings.address, { team })) },
    })
    for (const { prefix, name } of basics.teams) {
      if (prefix !== team) teams.push({ id: `switch team ${prefix}`, words: `Switch to ${name}`, icon: 'crew', note: prefix, onDo: () => { onTeam(prefix) } })
    }
  }
  if (isOpen && !isSettingUp && reach.length > 0 && isBuilt('/project/:project/:page?')) {
    for (const { id, name, color, team } of basics.projects) {
      places.push({
        name, address: addressOf('/project/:project/:page?', { project: id }), icon: <ProjectMark color={color} />,
        note: basics.teams.find(({ prefix }) => prefix === team)?.name ?? team, onlyTyped: true, makes: false, isSearch: false,
      })
    }
  }
  if (reach.length > 0 && isBuilt(SETTINGS, 'practice') && (typeof basics.copy !== 'object' || 'practice' in basics.copy)) {
    places.push({
      name: typeof basics.copy === 'object' ? 'Compare 20 in Practice' : 'Practice from Linear',
      address: settingsHref('practice'),
      icon: 'cloud', key: undefined, makes: false, isSearch: false,
    })
  }
  if (!isSettingUp && isBuilt('/quick') && typeof basics.copy !== 'object') {
    places.push({ name: 'Quick Add', address: '/quick', icon: 'write', key: undefined, makes: true, isSearch: false })
  }
  const search = places.find(({ isSearch }) => isSearch)
  const makes = places.find(({ key }) => key === 'new')

  const latelyGroup: CommandGroup[] = useMemo(() => {
    if (isSettingUp || !isOpen || !lately || !offered || lately.addresses.length === 0) return []
    const named = pageFileNames(pageAnswers)
    for (const { name, address, line } of reach) {
      if (line.address === '/view/:view') named.set(address, { words: name, icon: line.icon ?? 'list' })
    }
    for (const page of docs ?? []) {
      named.set(pageHref(page), { words: page.name, icon: 'docs', note: basics.projects.find(({ id }) => id === page.project)?.name ?? 'Docs' })
    }
    const items = resolveLately(lately.addresses, lately.current, {
      named,
      folders: folders?.answer ?? [],
      built: offered,
      basics,
      rowOf: (id) => store.row(id) ?? asked?.rows.find((row) => row.id === id),
      calledNow: store.calledNow,
      icons,
      fileOf: (id) => {
        const got = fileAnswers.get(id)
        if (got?.answer) return got.answer
        if (got?.problem !== undefined && off === undefined) return 'gone'
        return undefined
      },
    })
    if (items.length === 0) return []
    return [
      {
        title: 'Recent',
        onlyEmpty: true,
        commands: items.map(({ address, words, note, icon, caps, replaces }): Command => ({
          id: `lately ${address}`,
          words,
          note,
          icon: latelyIcon(icon),
          ...(caps && { caps }),
          replaces,
          onDo: () => {
            go.to(address)
          },
        })),
      },
    ]
  }, [isSettingUp, isOpen, lately, offered, basics, store, asked, fileAnswers, pageAnswers, folders, off, go, reach, docs])

  const isChosen = about !== undefined && ('selected' in about || about.inList === true)
  const canOpen = !isSettingUp && isBuilt('/issue/:issue')
  const issues = useMemo(() => (isOpen && canOpen ? findIn(all, typed) : []), [isOpen, canOpen, all, typed])
  const instant = new Set(issues.map(({ id }) => id))
  const matches = results?.hits.flatMap((match): Command[] => {
    const hit = withPlace(match)
    if (alreadyShown(hit, instant)) return []
    const href = leadsTo(hit, isBuilt, words)
    if (!href && !isFact(hit)) return []
    const row = hit.kind === 'issue' ? rowOf(hit.id) : undefined
    const why = [kindOf(hit.kind), !row && hit.outside && 'From outside', reasons[match.why]].filter(Boolean).join(' · ')
    return [{
      id: `result ${keyOf(match)}`,
      words: titleOf(hit),
      row,
      icon: row ? <StatusMark kind={row.status_kind} size={17} /> : hitIcons[hit.kind] ?? 'brain',
      note: hit.kind === 'file' && match.heading.length === 0 ? aboutFile(hit) : hit.snippet && !['title', 'id'].includes(hit.place) ? `“${hit.snippet}”` : undefined,
      right: why,
      onDo: () => {
        if (href) go.to(href)
        else setFact(hit)
      },
    }]
  })
  return (
    <>
      {stillReading(results) && <WhileReading words={words} limit={MOST} expand={false} answer={results} />}
      {fact && <FactInFull hit={fact} onClose={() => { setFact(undefined) }} />}
      {pausing && <LivePause onClose={() => { setPausing(false) }} />}
      {collect}
      <CommandMenu
        isOpen={isOpen}
        onClose={onClose}
        isWaiting={(isMissing && !isLate) || group?.commands.length === 0}
        groups={[
          ...(group ? [group] : []),
          // Whoever has chosen an issue in a list means that one. Elsewhere Enter goes back.
          ...(isChosen ? [...its, ...latelyGroup] : [...latelyGroup, ...its]),
          ...(canSwitch ? [{
            title: 'Switch view',
            commands: (isMine ? mineViews : issueViews).map(({ name, icon, key }) => ({
              id: key, words: `Show ${name} view`, icon, caps: capsFor(key), onDo: () => { press(key) },
            })),
          }] : []),
          ...(chat ? [chat] : []),
          ...conversations,
          ...(ask && !isSettingUp ? [{ title: 'Opinions', commands: [{
            id: 'ask-opinions', words: 'Ask for opinions on an idea…', icon: 'comment' as const, off,
            onDo: () => { ask({ idea: '', project: current }) },
          }] }] : []),
          ...anywhereAmong({
            makes: places.filter(({ makes }) => makes), search, places: places.filter((one) => !one.makes && !one.isSearch), teams,
            sidebar: sidebarAction === undefined ? undefined : {
              id: sidebarAction, words: sidebarAction, icon: 'sidepanel', caps: capsFor('main-sidebar'), onDo: () => { press('main-sidebar') },
            },
          }, (does) => {
            if (does.what === 'go' && does.address === '/quick') {
              store.call({ window: { quick: 'show' } }).catch((why: unknown) => {
                toast({ text: 'Quick Add didn’t open.', note: why instanceof Error ? why.message : 'Try again.', wrong: true })
              })
            } else if (does.what === 'go' && does.address === '/new') press('new')
            else if (does.what === 'go') go.to(does.address)
            else if (does.what === 'pause') setPausing(true)
            else if (does.what === 'guide') openGuide()
            // The line goes as soon as another change is the last one. It says which one it is.
            else if (does.what === 'undo') undoing.undoLast(here, true)
          }, last, off, none),
        ]}
        onSearch={setTyped}
        found={{
          words: results ? settled : '', issues, matches,
          total: results && (results.more > 0 || results.more_from.length > 0) ? results.total : undefined, byWordsOnly: results?.by_words_only,
          settings: isOpen && !isSettingUp && reach.length > 0 && offered && chooseSetting ? settingCommands(offered, typed, chooseSetting, basics.teams.find(({ prefix }) => prefix === team)) : [],
        }}
        crew={crew}
        onOpenIssue={(issue) => { go.to(addressOf('/issue/:issue', { issue })) }}
        onSearchEverything={search ? (words) => { go.to(searchFor(words)) } : undefined}
        onNewIssue={makes ? (title) => {
          // Not by its key, which has no title.
          go.to(newIssues.opensHere(title))
        } : undefined}
        onShortcuts={() => { press('shortcuts') }}
        onGuide={openGuide}
      />
      {doing && (
        <Doing
          key={doing.nth}
          what={doing.what}
          rows={doing.rows}
          onEdit={edit}
          onEnd={() => {
            setDoing((now) => (now === doing ? undefined : now))
          }}
        />
      )}
    </>
  )
}

/** The issues that have all the words in their ID or title: the one with this very ID first, then
    those that are open, and in each the one that was changed last. */
export function findIn(rows: readonly IssueRow[], typed: string): IssueRow[] {
  const words = plain(typed.trim())
  if (words === '') return []
  const rank = (row: IssueRow) => (plain(row.id) === words ? 0 : row.finished_at === null ? 1 : 2)
  return rows
    .filter(({ id, title }) => hasWords(`${id} ${title}`, words))
    .sort((one, other) => rank(one) - rank(other) || other.updated_at - one.updated_at)
    .slice(0, MOST)
}
