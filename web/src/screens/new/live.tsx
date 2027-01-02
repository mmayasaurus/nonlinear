import { useCallback, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { toast } from '../../parts/toast.tsx'
import { MenuItem, MenuSection, SubMenu } from '../../parts/menu.tsx'
import { usePaneActive } from '../../parts/panes/active.ts'
import { useAllDrafts, useBasics, useCalledNow, useDrafts, useNotNow, useRow, useRows, useStore } from '../../store/hooks.tsx'
import type { DraftLine as Kept, DraftState } from '../../store/store.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import { GoingFiles } from '../files/files.tsx'
import { useSending } from '../files/live.ts'
import { useLook, useSettled } from '../find/look.ts'
import { typeName, typesOf } from '../said/said.ts'
import { useIsBuilt } from '../shell/around.ts'
import { keepInEntry, readEntry, useGo, useWords } from '../shell/router.tsx'
import { addressOf, type ScreenProps } from '../shell/screen.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { useFields } from '../yours/live-fields.tsx'
import { NewFields } from '../yours/new-fields.tsx'
import { useTemplates } from '../templates/live.tsx'
import type { IssueTemplate } from '../../wire/IssueTemplate.ts'
import { intoTeam, isEmpty, withTemplate, type DraftLine, type IssueDraft } from './draft.ts'
import { newIssuesOf, type NewIssues, type PagePlace, type ParentPlace } from './filing.ts'
import { aboutNew, draftIn, idOfNew, textsIn } from './kept.ts'
import { isIssue, isLeftOut, keptThings } from './kept-things.ts'
import { NewIssue, type ReadListAnswer } from './new-issue.tsx'

export function useNewIssues(): NewIssues {
  return newIssuesOf(useStore())
}

/** What is begun on this page belongs there, whichever button or key begins it. Nothing: it
    belongs to no place. With several panes the one in use says it. */
export function useNewBelongsTo(place: PagePlace | undefined) {
  const drafts = useNewIssues()
  const { team, project, cycle } = place ?? {}
  const active = usePaneActive()
  useLayoutEffect(() => (team === undefined || !active ? undefined : drafts.showsPage({ team, project, cycle })), [drafts, active, team, project, cycle])
}

/** What a button "New issue" on a page does, and the key too. */
export function useNewHere() {
  const drafts = useNewIssues()
  const go = useGo()
  return () => { go.to(drafts.opensHere()) }
}

export function useNewAt(teams: readonly TeamView[], team?: string, project: number | null = null, cycle?: number) {
  const drafts = useNewIssues()
  const go = useGo()
  if (!useIsBuilt()('/new')) return {}
  const preferred = () => teams.find(({ prefix }) => prefix === (team ?? drafts.now().begins.team)) ?? teams[0]
  return {
    newInStatus: (statuses: number[]) => {
      const own = (one: TeamView) => one.statuses.find(({ id, hidden }) => !hidden && statuses.includes(id))
      const first = preferred()
      const group = first && own(first) ? first : teams.find(own)
      const status = group && own(group)
      if (!group || !status) return undefined
      return () => {
        drafts.beginAt({ team: group.prefix, project, status: status.id, cycle })
        go.to(cycle ? `/new?cycle=${String(cycle)}` : '/new')
      }
    },
    onNewDay: (dueOn: string) => {
      const group = preferred()
      if (!group) return
      drafts.beginAt({ team: group.prefix, project, dueOn })
      go.to('/new')
    },
  }
}

const none: readonly IssueRow[] = []
const NO_CHOICE = ' none'
/** Maximum IDs accepted per `rows.these` request (`AT_ONCE` in `crates/core/src/sizes.rs`). */
const ROWS_AT_ONCE = 1_000
/** Name under which a sub-issue parent's team and project are kept on the history entry across a reload. */
const PARENT_PLACE = 'parentPlace'

function readParentPlace(raw: unknown, parent: string): ParentPlace | undefined {
  if (parent === '' || typeof raw !== 'object' || raw === null) return undefined
  const { id, team, project } = raw as { id?: unknown; team?: unknown; project?: unknown }
  if (id !== parent || typeof team !== 'string' || (project !== null && typeof project !== 'number')) return undefined
  return { team, project }
}

/** "New issue", over another screen, with the drafts that the store keeps. */
export function LiveNewIssue({ close }: ScreenProps) {
  const store = useStore()
  const its = useNewIssues()
  const now = useSyncExternalStore(its.subscribe, its.now)
  const basics = useBasics()
  const notNow = useNotNow()
  const go = useGo()
  const isBuilt = useIsBuilt()

  /** From the page of an issue: what is written belongs to it. */
  const [template] = useWords('template')
  const [cycle] = useWords('cycle')
  const [parent, setParent] = useWords('parent')
  const parentNow = useCalledNow(parent)
  const parentRow = useRow(parentNow)
  const parentView = useSyncExternalStore(
    store.subscribe,
    () => (parent === '' ? undefined : ((store.answered({ view: { id: parentNow } }).answer ?? store.answered({ view: { id: parent } }).answer) as IssueView | undefined)),
  )
  // On reload without the issue page below, ask the server for a parent that isn't among current
  // rows. `rows.these` returns `gone` instead of 404 when the parent is in the trash.
  const askedParent = useLook(
    parent !== '' && parentRow === undefined && parentView === undefined ? { window: { rows: { these: [parent] } } } : undefined,
    { issues: parent !== '' ? [parent] : [] },
  )?.answer
  const knownParent = parentRow ?? parentView ?? askedParent?.rows[0]
  const keptParent = parent === '' ? undefined : readParentPlace(readEntry(PARENT_PLACE), parent)
  const parentTeam = knownParent?.team ?? keptParent?.team
  const parentProject = knownParent ? knownParent.project : keptParent?.project

  // It closes once: whoever presses Esc just when the answer comes isn't led back two steps.
  const [isOpen, setIsOpen] = useState(true)
  const shut = () => {
    if (!isOpen) return
    setIsOpen(false)
    close()
  }
  const onFiled = useEffectEvent(shut)
  const openedCycle = useRef<string>(undefined)
  useLayoutEffect(() => {
    // Strict Mode repeats this effect for the same opening, including its starting choices.
    if (parent === '' && openedCycle.current === cycle) return
    openedCycle.current = parent === '' ? cycle : undefined
    const place = parentTeam !== undefined ? { team: parentTeam, project: parentProject ?? null } : undefined
    its.opens(parent === '' ? null : parent, place, Number(cycle))
    if (parent !== '') {
      const saved = place ?? its.placeOf(parent)
      if (saved) keepInEntry(PARENT_PLACE, { id: parent, ...saved })
    }
  }, [its, parent, parentTeam, parentProject, cycle])
  useLayoutEffect(() => {
    const end = its.shows(() => { onFiled() })
    // Until it is saved it stands here, and in no list of what isn't saved.
    const show = store.showsItself(its.isShownHere)
    return () => {
      end()
      show()
    }
  }, [its, store])

  const { open: id, creating, unsure, unclear } = now
  const { drafts, states } = useDrafts(aboutNew(id))
  const [lines, setLines] = useState<{ id: string; its: ReturnType<typeof draftIn>['doneMeans'] }>({ id, its: [] })
  const saved = draftIn(id, textsIn(drafts), now.begins, lines.id === id ? lines.its : [])
  if (lines.id !== id || lines.its !== saved.doneMeans) setLines({ id, its: saved.doneMeans })

  // At first launch, opens() fills in the team after this render. Both lookups wait for it.
  const templates = useTemplates(saved.team).answer
  const applied = useRef<ReturnType<typeof withTemplate>>(undefined)
  const [switched, setSwitched] = useState<string>()
  const [blank, setBlank] = useState<string>()
  // Show the default without writing a draft. Only an edit or filing accepts it.
  const untouched = saved.template === undefined && !saved.list && isEmpty(saved)
    && Object.keys(drafts).every((key) => key === 'picks' && switched === id)
  const first = untouched && blank !== id && template !== 'choose' && creating !== id
    ? templates?.find(({ shape }) => shape.default_for === 'owner' || shape.default_for === 'both')
    : undefined
  const preview = first && withTemplate(saved, first, basics)
  const draft = preview?.after ?? saved
  const accept = () => {
    if (preview) {
      applied.current = preview
      setLines({ id, its: draft.doneMeans })
      its.change(draft, saved)
    }
  }
  const apply = (one: IssueTemplate) => {
    const next = withTemplate(saved, one, basics, applied.current)
    applied.current = next
    setLines({ id, its: next.after.doneMeans })
    its.change(next.after, saved)
  }

  const change = (next: IssueDraft, had: IssueDraft) => {
    if (untouched && next.team !== had.team) {
      setSwitched(id)
      its.change(intoTeam(saved, next.team, basics), saved)
      return
    }
    setSwitched(undefined)
    if (preview) applied.current = preview
    setLines({ id: next.id, its: next.doneMeans })
    its.change(next, preview ? saved : had)
  }
  const teamRows = useRows({ team: draft.team })
  const parents = draft.github?.parents
  const githubParents = useLook(parents?.length ? { window: { rows: { these: parents } } } : undefined, { issues: parents ?? [] })
  const teamView = basics.teams.find(({ prefix }) => prefix === draft.team)
  const types = useMemo(() => typesOf(teamView ? [teamView] : [], [...teamRows, { type: draft.kind ?? null }]), [teamView, teamRows, draft.kind])
  const areas = useMemo(
    () => [...new Set([...teamRows.map(({ area }) => area), draft.area ?? null])].filter((one): one is string => one !== null).sort(),
    [teamRows, draft.area],
  )
  const more = (newArea: () => void) => (
    <>
      <SubMenu
        icon="shape"
        label="Type"
        right={draft.kind != null ? typeName(draft.kind) : undefined}
        {...(types.length > 8 && { search: 'Find a type' })}
      >
        <MenuSection
          label="Type"
          value={draft.kind ?? NO_CHOICE}
          onChange={(next) => {
            change({ ...draft, kind: next === NO_CHOICE ? null : next }, draft)
          }}
        >
          <MenuItem id={NO_CHOICE}>None</MenuItem>
          {types.map((one) => (
            <MenuItem key={one} id={one}>
              {typeName(one)}
            </MenuItem>
          ))}
        </MenuSection>
      </SubMenu>
      <SubMenu
        icon="folder"
        label="Area"
        right={draft.area ?? undefined}
        {...(areas.length > 8 && { search: 'Find an area' })}
      >
        <MenuSection
          label="Area"
          value={draft.area ?? NO_CHOICE}
          onChange={(next) => {
            change({ ...draft, area: next === NO_CHOICE ? null : next }, draft)
          }}
        >
          <MenuItem id={NO_CHOICE}>None</MenuItem>
          {areas.map((one) => (
            <MenuItem key={one} id={one}>
              {one}
            </MenuItem>
          ))}
        </MenuSection>
        <MenuItem icon="plus" onAction={newArea}>New area…</MenuItem>
      </SubMenu>
    </>
  )

  const { fields } = useFields(draft.team)
  const { found, isFor } = useAlike(draft.team, draft.title.trim(), draft.parent)
  const all = useAllDrafts()
  const things = keptThings(all)
  const canOpen = isBuilt('/issue/:issue')
  const kept = things.flatMap(({ id: one, about, drafts: its, at }): DraftLine[] => {
    if (idOfNew(about) === undefined) {
      const [text] = its
      // A text for an issue that is there. The issue shows it beside what stands there now.
      const isOfIssue = isIssue(about) && (text?.name === 'title' || text?.name === 'description')
      return isOfIssue && canOpen ? [{ id: one, savedAt: at, title: '', lost: { issue: about } }] : []
    }
    // What is on its way to the server is no draft to open meanwhile.
    if (one !== id && (one === creating || one in unsure)) return []
    const of = draftIn(one, textsIn(Object.fromEntries(its.map((part) => [part.name, part]))), now.begins)
    if (isEmpty(of)) return []
    return [{
      id: one, savedAt: at, title: of.title || (of.list !== undefined ? 'A list of new issues' : ''), begins: of.description.trim().slice(0, 60), refused: now.refused[one], isUnclear: one in unclear,
      project: basics.projects.find((project) => project.id === of.project)?.name,
    }]
  })
  const shownIds = new Set(kept.map(({ id: one }) => one))
  const otherDrafts = things.filter((one) => !shownIds.has(one.id) && !isLeftOut(one, creating, unsure)).length
  const thing = (one: string) => things.find((other) => other.id === one)

  const { going, onStop, onAgain, onTakeAway } = useSending(its.intoDraft(id))
  // What is there already stands among the files of the draft.
  const coming = going.filter(({ state }) => state !== 'attached')

  const waits = Object.keys(unsure).length > 0
  const off = notNow
    ?? (basics.teams.length === 0 ? 'Add a team first' : undefined)
    ?? (coming.some(({ state }) => state === 'going' || state === 'next') ? 'Wait for the file to arrive' : undefined)
    ?? (waits ? 'Not before Nonlinear has answered about the one that you sent' : undefined)
  const readList = useCallback(async (team: string, text: string): Promise<ReadListAnswer> => {
    const lines = await store.call({ window: { read_list: { team, text } } })
    const titles: Record<string, string> = {}
    if (lines.length < 2) return { lines, titles }
    const missing: string[] = []
    for (const id of new Set(lines.flatMap(({ duplicates }) => duplicates))) {
      const title = store.row(id)?.title
      if (title !== undefined) titles[id] = title
      else missing.push(id)
    }
    for (let i = 0; i < missing.length; i += ROWS_AT_ONCE) {
      try {
        const { rows } = await store.call({ window: { rows: { these: missing.slice(i, i + ROWS_AT_ONCE) } } })
        for (const row of rows) titles[row.id] = row.title
      } catch {
        // Keep titles from batches that succeeded; missing ones fall back to their ID.
      }
    }
    return { lines, titles }
  }, [store])

  return (
    <NewIssue
      isOpen={isOpen}
      onClose={() => {
        if (saved.feedback && creating !== id && !(id in unsure) && !(id in unclear)) {
          toast({ text: 'No issue was created. Your feedback is still on the page.' })
        }
        shut()
      }}
      own={<NewFields fields={fields} draft={draft} change={(next) => { change({ ...draft, fields: next }, draft) }} />}
      beginWithTemplate={template === 'choose'}
      previewingTemplate={preview !== undefined}
      onBlank={() => { setBlank(id) }}
      templates={templates}
      onTemplate={apply}
      draft={draft}
      githubParents={githubParents?.answer?.rows}
      onChange={change}
      basics={basics}
      kept={stateOf(Object.values(states))}
      drafts={kept}
      onOpenDraft={(one) => {
        const about = thing(one)?.about
        if (about !== undefined && idOfNew(about) === undefined) go.to(addressOf('/issue/:issue', { issue: about }))
        else {
          its.openDraft(one)
          // The address goes along, or it would begin a sub-issue again when the page is loaded anew.
          if (parent !== '') setParent('')
        }
      }}
      {...throwing(its, all)}
      allDraftsHref={isBuilt('/drafts') ? '/drafts' : undefined}
      addTeamHref={isBuilt('/teams/new') ? '/teams/new' : undefined}
      otherDrafts={otherDrafts}
      alike={found}
      onOpenIssue={canOpen ? (issue) => { go.to(addressOf('/issue/:issue', { issue })) } : undefined}
      filed={now.filed}
      another={now.another}
      onAnother={its.setAnother}
      onCreate={() => { accept(); its.create(isFor && found.length > 0) }}
      onReadList={readList}
      onConvertToList={its.convertToList}
      onWriteOne={() => {
        its.writeOne(id).catch(() => {
          // The store says what isn't saved.
        })
      }}
      onCreateMany={(_draft, { issues, under, anyway, anew }) => { its.createMany(issues, under, anyway, anew) }}
      added={now.added[id]}
      creating={creating}
      refused={now.refused[id]}
      unsure={unsure[id] === undefined ? unclear[id] : `${unsure[id]} You can write on, and nothing is filed twice.`}
      onAttach={(files) => { accept(); its.attach(id, files) }}
      coming={<GoingFiles going={coming} {...{ onStop, onAgain, onTakeAway }} off={notNow} />}
      more={more}
      off={off}
    />
  )
}

/** The issues that may be the same one. While somebody types, the last answer stays. `isFor`: it
    is the answer for this very title, so whoever sits here has seen them before they press. */
export function useAlike(team: string, title: string, parent: string | null): { found: readonly IssueRow[]; isFor: boolean } {
  const settled = useSettled(title)
  // A longer one is refused, and says so when it is sent.
  const isAsked = settled !== '' && settled.length <= 500 && team !== ''
  const answer = useLook(isAsked ? { window: { alike: { team, title: settled, parent } } } : undefined, { anyIssue: true })?.answer
  const [last, setLast] = useState(none)
  const next = isAsked ? (answer ?? last) : none
  if (next !== last) setLast(next)
  return { found: title === '' ? none : next, isFor: answer !== undefined && settled === title }
}

/** What takes things that are kept away, and brings them back as a whole. */
export const throwing = (its: NewIssues, all: readonly Kept[]) => ({
  onThrowAway: (id: string) => { its.throwAway(id, keptThings(all).find((one) => one.id === id)?.drafts ?? []) },
  onPutBack: its.putBack,
  onForget: its.forget,
})

/** How the parts of a draft stand together: what is worst counts. */
function stateOf(states: readonly DraftState[]): DraftState {
  for (const which of ['refused', 'only_here', 'saving'] as const) {
    const found = states.find(({ state }) => state === which)
    if (found) return found
  }
  return { state: 'saved' }
}

/** Always there, and shows nothing: says that an issue is filed, with its Undo, wherever
    somebody is by then. And of a draft that isn't saved only the words are named, each once. */
export function SaysFiled() {
  const store = useStore()
  const its = useNewIssues()
  useLayoutEffect(() => store.showsItself(its.isBeside), [its, store])
  const undoing = useUndoing()
  const go = useGo()
  useLayoutEffect(() => its.onFiled({
    ...undoing, openIssue: (issue) => { go.to(addressOf('/issue/:issue', { issue })) },
  }), [its, undoing, go])
  return null
}
