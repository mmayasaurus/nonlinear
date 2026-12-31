import { useEffect, useMemo, useState } from 'react'
import type { IconName } from '../../icons/icons.ts'
import { capsFor, issueViews } from '../../keys.ts'
import { ProjectMark, StatusMark } from '../../icons/marks.tsx'
import { offToWrite } from '../../parts/away.ts'
import { hasWords, plain } from '../../parts/plain.ts'
import { useBasics, useNotNow, useRows, useStore } from '../../store/hooks.tsx'
import type { Edit } from '../../wire/Edit.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { copyLater } from '../copying.ts'
import { useLook } from '../find/look.ts'
import { pageHref, searchFor } from '../find/leads.ts'
import { toFlagged } from '../issues/edits.ts'
import { lookNow } from '../issues/look.tsx'
import { quoteNow, type ActiveQuote } from '../issue/quote.ts'
import { useNewIssues } from '../new/live.tsx'
import { counted } from '../said/said.ts'
import { useIsBuilt } from '../shell/around.ts'
import { useSaidEdit } from '../shell/noted.ts'
import { find, useAddress, useGo } from '../shell/router.tsx'
import { addressOf, lookUp, type AlwaysProps } from '../shell/screen.ts'
import { useLastChange, useUndoing } from '../shell/undoing.tsx'
import { aboutNow, issueAt, type About } from './about.ts'
import { CommandMenu } from './command-menu.tsx'
import { anywhereAmong, onIssue, onSeveral, type Command, type CommandGroup, type OnIssue, type OnSeveral, type Reached } from './commands.tsx'
import { Doing, type Do } from './doing.tsx'
import { latelyFileIds, latelyIssueIds, resolveLately, useLatelyFiles, type LatelyIcon } from './lately.ts'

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
export function LiveCommandMenu({ isOpen, onClose, press, reach, offered, lately, openGuide }: AlwaysProps) {
  const store = useStore()
  const basics = useBasics()
  const { crew } = basics
  const off = useNotNow()
  const go = useGo()
  const { path } = useAddress()
  const isBuilt = useIsBuilt()
  const undoing = useUndoing()
  const newIssues = useNewIssues()

  // What it is about is decided when it opens, by what has the focus then.
  const [opened, setOpened] = useState<{ isOpen: boolean; about: About; quote: ActiveQuote | undefined }>({ isOpen: false, about: undefined, quote: undefined })
  if (opened.isOpen !== isOpen) setOpened({ isOpen, about: isOpen ? aboutNow(path) : opened.about, quote: isOpen ? quoteNow() : opened.quote })
  const { about, quote } = opened
  const [doing, setDoing] = useState<Do>()
  const doNext = (next: Omit<Do, 'nth'>) => {
    setDoing((before) => ({ ...next, nth: (before?.nth ?? 0) + 1 }))
  }

  const all = useRows()
  const ids = about === undefined ? [] : 'selected' in about ? about.selected.ids : [about.issue]
  // One that was finished long ago isn't among those that the window has by itself. If its page is
  // open, or it is in "Lately", ask for it at once and not only from ⌘K on.
  const here = issueAt(path)
  const at = offered && find(offered, path)
  const place = at && lookUp(at.screen, at.parts, basics, path)
  const canSwitch = place?.to === 'screen' && (place.screen.address === '/team/:team/issues' ||
    (place.screen.address === '/project/:project/:page?' && place.at.page === 'issues'))
  const latelyIds = useMemo(
    () => (lately ? latelyIssueIds(lately.addresses, store.calledNow) : []),
    [lately, store],
  )
  // The names of files are asked for from the first ⌘K on. Before that nobody sees them, and one that
  // is just going into the trash would only answer that it can't be found.
  const [wasOpen, setWasOpen] = useState(isOpen)
  if (isOpen && !wasOpen) setWasOpen(true)
  const latelyFiles = useMemo(
    () => (lately && wasOpen ? latelyFileIds(lately.addresses, store.calledNow) : []),
    [lately, wasOpen, store],
  )
  const fileAnswers = useLatelyFiles(latelyFiles)
  const needed = [...new Set([...(isOpen || here === undefined ? ids : [here]), ...latelyIds])]
  const older = needed.filter((id) => store.row(id) === undefined)
  const asked = useLook(older.length === 0 ? undefined : { window: { rows: { these: older } } }, { issues: older })?.answer
  const rowOf = (id: string) => store.row(id) ?? asked?.rows.find((row) => row.id === id)
  const rows = ids.flatMap((id) => rowOf(id) ?? [])

  // Its lines stay as they were when it opened, and none comes in under somebody's hands. So it
  // waits for them. Not for long: the rest of the menu is there without them.
  const filesWaiting = latelyFiles.some(({ id }) => {
    const got = fileAnswers.get(id)
    return got?.answer === undefined && got?.problem === undefined
  })
  const isMissing =
    isOpen &&
    off === undefined &&
    ((older.length > 0 && asked === undefined) ||
      filesWaiting ||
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
  const copy = (these: readonly string[]) => {
    const text = Promise.all(these.map((id) => store.call({ window: { as_text: { id } } }))).then((each) => each.join('\n\n---\n\n'))
    copyLater(these.length === 1 ? (these[0] ?? '') : counted(these.length, 'issue'), text)
  }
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
        copyLater('Branch name', store.call({ view: { id: row.id } }).then(({ branch_name: name }) => name))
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
      : onIssue(rows[0] as IssueRow, crew, withOne(rows[0] as IssueRow), off, { hasHistory: isBuilt('/issue/:issue/history'), canMove: basics.teams.length > 1, canLook: about !== undefined && 'issue' in about && about.inList === true && lookNow() !== undefined }),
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
  if (isBuilt('/preferences/:page?', 'practice') && (typeof basics.copy !== 'object' || 'practice' in basics.copy)) {
    places.push({
      name: typeof basics.copy === 'object' ? 'Compare 20 in Practice' : 'Practice from Linear',
      address: addressOf('/preferences/:page?', { page: 'practice' }),
      icon: 'cloud', key: undefined, makes: false, isSearch: false,
    })
  }
  const search = places.find(({ isSearch }) => isSearch)
  const canMake = places.some(({ key }) => key === 'new')

  const latelyGroup: CommandGroup[] = useMemo(() => {
    if (!lately || !offered || lately.addresses.length === 0) return []
    const items = resolveLately(lately.addresses, lately.current, {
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
  }, [lately, offered, basics, store, asked, fileAnswers, off, go])

  const isChosen = about !== undefined && ('selected' in about || about.inList === true)
  const [typed, setTyped] = useState('')
  const words = typed.trim()
  const docs = useLook(isOpen && words !== '' && isBuilt('/docs') ? { pages: { project: null, words: '' } } : undefined, { parts: ['pages'] })?.answer
  const pages = docs?.filter(({ name }) => hasWords(name, words)).slice(0, MOST).map((page): Command => ({
    id: `page ${String(page.id)}`,
    icon: 'docs',
    words: page.name,
    note: basics.projects.find(({ id }) => id === page.project)?.name ?? 'Docs',
    onDo: () => { go.to(pageHref(page)) },
  }))
  const canOpen = isBuilt('/issue/:issue')
  const issues = useMemo(() => (isOpen && canOpen ? findIn(all, typed) : []), [isOpen, canOpen, all, typed])
  return (
    <>
      <CommandMenu
        isOpen={isOpen}
        onClose={onClose}
        isWaiting={isMissing && !isLate}
        groups={[
          // Whoever has chosen an issue in a list means that one. Elsewhere Enter goes back.
          ...(isChosen ? [...its, ...latelyGroup] : [...latelyGroup, ...its]),
          ...(canSwitch ? [{
            title: 'Switch view',
            commands: issueViews.map(({ name, icon, key }) => ({
              id: key, words: `Show ${name} view`, icon, caps: capsFor(key), onDo: () => { press(key) },
            })),
          }] : []),
          ...anywhereAmong({ makes: places.filter(({ makes }) => makes), search, places: places.filter((one) => !one.makes && !one.isSearch) }, (does) => {
            if (does.what === 'go') go.to(does.address)
            else if (does.what === 'guide') openGuide()
            // The line goes as soon as another change is the last one. It says which one it is.
            else if (does.what === 'undo') undoing.undoLast(here, true)
          }, last, off, none),
        ]}
        onSearch={setTyped}
        found={{ words: typed, issues, pages }}
        crew={crew}
        onOpenIssue={(issue) => { go.to(addressOf('/issue/:issue', { issue })) }}
        onSearchEverything={search ? (words) => { go.to(searchFor(words)) } : undefined}
        onNewIssue={canMake ? (title) => {
          newIssues.begin(title)
          press('new')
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
function findIn(rows: readonly IssueRow[], typed: string): IssueRow[] {
  const words = plain(typed.trim())
  if (words === '') return []
  const rank = (row: IssueRow) => (plain(row.id) === words ? 0 : row.finished_at === null ? 1 : 2)
  return rows
    .filter(({ id, title }) => hasWords(`${id} ${title}`, words))
    .sort((one, other) => rank(one) - rank(other) || other.updated_at - one.updated_at)
    .slice(0, MOST)
}
