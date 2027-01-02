import { useTrashCanvas } from '../../parts/actions/canvas.tsx'
import { Around } from '../shell/around.ts'
import { use, useCallback, useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import type { People } from '../../parts/notes/notes.tsx'
import { isOnCanvas } from '../../parts/notes/said.ts'
import { useAnswer, useBasics, useDrafts, useNotNow, useRows, useStanding, useStore, useWhichData } from '../../store/hooks.tsx'
import { Refused } from '../../store/carrier.ts'
import type { Beside, Store } from '../../store/store.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { CanvasRow } from '../../wire/CanvasRow.ts'
import type { CanvasOf } from '../../wire/CanvasOf.ts'
import type { CanvasView } from '../../wire/CanvasView.ts'
import type { OwnerOp } from '../../wire/OwnerOp.ts'
import type { Overtaken } from '../../wire/Overtaken.ts'
import type { NewIssue } from '../../wire/NewIssue.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import type { ScreenSaved } from '../../wire/ScreenSaved.ts'
import { useSettled } from '../find/look.ts'
import { useSaidHere } from '../panes/said-here.ts'
import { useNotedField, useSaidEdit } from '../shell/noted.ts'
import { entryNow, useAddress, useChoice, useGo, useWords } from '../shell/router.tsx'
import { addressOf, type ScreenProps } from '../shell/screen.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { AllCanvases, CanvasesOfIssue, NewCanvas, type Built } from './all.tsx'
import { Canvas, type CanvasPosition } from './canvas.tsx'
import { canvasHref as hrefOf } from './called.ts'
import { FREE, LooksFiled, type IssueChoices, type Wanted } from './into-issues.tsx'
import { NO_PROJECT, ownerChoices, projectChoices } from '../new/choices.tsx'
import { useAlike } from '../new/live.tsx'
import { StatusMark } from '../../icons/marks.tsx'
import { asPicture } from './picture/kind.ts'
import { useIssuesFound } from '../issues/found.ts'
import { useDestinations } from './places.tsx'
import { pointsIn } from './pointing.ts'
import { Sync } from './sync.ts'

// Canvases, with what the store has. Excalidraw isn't in here: canvas.tsx loads it once one is open.

/** Also when somebody gets another name, or something goes into the trash or comes back. */
const drawingBy = ['canvases', 'names', 'trash'] as const
/** Other styles of the project can change a design that was picked. */
const canvasBy = [...drawingBy, 'projects'] as const
const notesBy = ['notes', ...drawingBy] as const

/** What was drawn belongs to the window and not to the page: whoever goes somewhere else before it is
    saved loses nothing, and finds it when coming back. */
interface Kept {
  position: () => CanvasPosition | undefined
  remember: (view: CanvasPosition) => void
  sync: Sync
  /** Where agents changed the same things a moment ago, until somebody has seen it. */
  overtaken: () => { things: readonly Overtaken[]; event: number } | null
  subscribe: (tell: () => void) => () => void
  hasSeen: () => void
  key: number
}
const all = new WeakMap<Store, Map<string, Kept>>()

function keptFor(store: Store, id: number, data: number, pane: number, undoing: ReturnType<typeof useUndoing>, issue: string | undefined): Kept {
  const its = all.get(store) ?? new Map<string, Kept>()
  all.set(store, its)
  // Two panes can mount before either board has loaded. Reserve a separate
  // queue for each tab, including while it is folded or waiting for a save.
  const name = `${String(data)} ${String(id)} ${String(pane)}`
  const there = its.get(name)
  if (there) return there
  const beside = store.keepsBeside()
  let overtaken: ReturnType<Kept['overtaken']> = null
  const listeners = new Set<() => void>()
  const overtook = (now: typeof overtaken) => {
    overtaken = now
    for (const tell of listeners) tell()
  }
  let position: CanvasPosition | undefined
  const kept: Kept = {
    position: () => position,
    remember: (view) => { position = view },
    overtaken: () => overtaken,
    subscribe: (tell) => { listeners.add(tell); return () => { listeners.delete(tell) } },
    hasSeen: () => { overtook(null) },
    key: beside.key,
    sync: new Sync(id, {
      draw: async (draw) => {
        // After going back to a backup the same number can be another canvas.
        if (store.whichData() !== data) throw new Error('A backup was restored. You can’t save this drawing in the restored copy.')
        const { key, answer } = store.send({ canvas_draw: draw })
        undoing.sent(answer)
        const end = store.showsItself((one) => one.key === key && one.needsYou)
        try {
          return await answer
        } catch (why) {
          // It is kept here, and sent again with what is drawn next. The window would send it by itself.
          for (const one of store.unsaved()) if (one.key === key) one.drop()
          throw why
        } finally {
          end()
        }
      },
    }, {
      drawn: (drawn, said) => {
        if (store.whichData() === data) undoing.noted([drawn.event], issue === undefined ? [] : [store.calledNow(issue)], said === '' ? undefined : `${said}.`)
      },
      overtook: (things, event) => { overtook({ things, event }) },
    }),
  }
  let stop: (() => void) | undefined
  kept.sync.subscribe(() => {
    const { unsaved, refused } = kept.sync.state()
    const op = { canvas_draw: { canvas: id, seen: 0, say: '', note: null, steps: [] } }
    if (unsaved === 0 || store.whichData() !== data) {
      stop?.()
      stop = undefined
      beside.is(undefined)
      return
    }
    stop ??= store.subscribe(() => {
      if (store.whichData() === data) return
      stop?.()
      stop = undefined
      beside.is(undefined)
      its.delete(name)
    })
    // The steps still live here. A refusal with no typed fields would be dismissed as a toast.
    const now: Beside = {
      op, says: refused ?? '', canDrop: refused !== null, mayBeDone: false, again: kept.sync.again, drop: kept.sync.drop,
      state: refused === null ? 'saving' : 'only_here', needsYou: refused !== null,
    }
    beside.is(now)
  })
  its.set(name, kept)
  return kept
}

/** What a new issue doesn't say. */
const plain: Omit<NewIssue, 'team' | 'title' | 'description' | 'project' | 'files' | 'outside'> = {
  kind: null, area: null, priority: 0, parent: null, labels: [], done_means: [], touches: [], status: null, owners: [], due_on: null,
}

const NONE_PICKED = 'No design is picked on this canvas.'

export function CanvasScreen({ words }: ScreenProps) {
  const data = useWhichData()
  const id = Number(words['canvas'])
  return <OneCanvas key={`${String(data)} ${String(id)}`} id={id} data={data} />
}

function OneCanvas({ id, data }: { id: number; data: number }) {
  const store = useStore()
  const [first, setFirst] = useState<CanvasView | string>()
  const [tries, setTries] = useState(0)
  useEffect(() => {
    let isOver = false
    store.call({ canvas: { id, at: null } }).then(
      (view) => { if (!isOver) setFirst(view) },
      (why: unknown) => { if (!isOver) setFirst(why instanceof Error ? why.message : String(why)) },
    )
    return () => { isOver = true }
  }, [store, id, tries])
  if (first === undefined) return <div className="screen" aria-busy="true"><h1 className="unseen">Canvas</h1></div>
  if (typeof first === 'string') {
    return (
      <div className="screen">
        <h1 className="unseen">Canvas</h1>
        <Empty icon="shape" title="This canvas can’t be opened" actions={<Button onPress={() => { setTries(tries + 1) }}>Try again</Button>}>{first}</Empty>
      </div>
    )
  }
  return <There id={id} data={data} first={first} />
}

function There({ id, data, first }: { id: number; data: number; first: CanvasView }) {
  const store = useStore()
  const go = useGo()
  const undoing = useUndoing()
  const say = useSaidHere(true)
  const { owner_name: owner, crew, projects, teams, copy } = useBasics()
  const standing = useStanding()
  const notNow = useNotNow()
  const [note, setNote] = useWords('note')
  const [screen, setScreen] = useWords('screen')
  const [through, setThrough] = useState<CanvasRow | null>(first.canvas)
  // After Trash the editor starts again. A delta would leave out everything drawn before it closed.
  const { answer: news, problem: drawingProblem, isGone: drawingGone } = useAnswer(through
    ? { window: { canvas_since: { canvas: id, since: through.change } } }
    : { canvas: { id, at: null } }, { parts: canvasBy })
  const { answer: here, problem: notesProblem, isGone: notesGone } = useAnswer({ notes: { canvas: id } }, { parts: notesBy })
  const notes = useMemo(() => here?.filter(isOnCanvas), [here])
  const isGone = drawingGone || notesGone || (through === null && !news)
  if (isGone && through) setThrough(null)
  const canvas = news?.canvas ?? through ?? first.canvas
  const { of } = canvas
  const issue = typeof of === 'object' && 'issue' in of ? of.issue : undefined
  const pane = use(Around)?.pane ?? 0
  const kept = useMemo(() => keptFor(store, id, data, pane, undoing, issue), [store, id, data, pane, undoing, issue])
  const overtaken = useSyncExternalStore(kept.subscribe, kept.overtaken)
  useLayoutEffect(() => store.showsItself(({ key }) => key === kept.key), [store, kept])
  const project = typeof of === 'object' && 'project' in of ? projects.find((one) => one.id === of.project) : undefined
  const team = project?.team ?? issue?.split('-')[0]
  const parent = issue !== undefined
    ? { name: issue, href: addressOf('/issue/:issue', { issue }) }
    : project && { name: project.name, href: addressOf('/project/:project/:page?', { project: project.id, page: 'canvases' }) }
  const { answer: waiting } = useAnswer({ window: { who_waits: { canvas: id } } }, { parts: ['notes', 'names'] })
  // A project can include issues from more than one team.
  const inProject = canvas.project
  const ofProject = projects.find((one) => one.id === inProject)
  /** ⌘Z takes it back, as it does with what is drawn. */
  const changeScreen = (op: OwnerOp, words: string) => {
    const answer = say({ owner: op }, (saved: unknown) => {
      if (saved !== undefined) undoing.noted([(saved as Pick<ScreenSaved, 'event'>).event], issue === undefined ? [] : [issue], words)
    })
    undoing.sent(answer)
    return answer
  }
  const [beginsWith, setBeginsWith] = useState('')
  // Its own issue comes first, and then those of its project.
  const near = useCallback((row: IssueRow) => (row.id === issue ? 0 : inProject !== null && row.project === inProject ? 1 : 2), [issue, inProject])
  const issues = useIssuesFound(beginsWith, near)
  const edit = useSaidEdit()
  const [typed, setTyped] = useState<string>()
  const { places, nothing, foot, links, takeOff } = useDestinations(canvas, useSettled(typed ?? ''), typed !== undefined)
  const title = useNotedField({ canvas: id }, 'title', canvas.title)
  const statuses = teams.find(({ prefix }) => prefix === team)?.statuses.filter(({ hidden }) => !hidden) ?? []
  const choices: IssueChoices = {
    who: [{ id: FREE, name: 'Whoever is free', icon: 'person' }, ...ownerChoices(crew, team ?? '')],
    projects: [{ id: NO_PROJECT, name: 'No project' }, ...projectChoices(projects, team ?? '')],
    project: inProject ?? NO_PROJECT,
    statuses: statuses.map(({ id, name, kind }) => ({ id, name, icon: <StatusMark kind={kind} size={15} silent /> })),
    status: statuses.find(({ kind }) => kind === 'todo')?.id ?? null,
    useAlike: (typed) => useAlike(team ?? '', typed, null),
  }
  const onIssue = ({ note, design, title: called, description, anyway, picture, build, project: into, owner: who, status }: Wanted) => {
    const made: NewIssue = {
      ...plain, outside: note?.outside === true || canvas.outside === true, team: team ?? null, title: called, description, status,
      project: into === NO_PROJECT ? null : into, owners: who === null ? [] : [who],
      done_means: [...(build?.doneMeans ?? [])],
      files: build ? [...build.files] : picture === null ? [] : [{ name: note ? `note-${String(note.id)}.png` : 'design.png', sha: picture }],
    }
    const tell = (filed: { id: string; events: number[] } | undefined) => { if (filed) undoing.changed(`${filed.id} was created.`, filed.events, [filed.id]) }
    const answer = note ? say({ owner: { note_to_issue: { note: note.id, issue: made, anyway } } }, tell)
      // What the window showed, not what is picked by now. The server refuses it if that isn’t the same.
      : design ? say({ owner: { pick_to_issue: { canvas: id, thing: design.thing, ...(design.kept && { kept: design.kept }), notes: [...(build?.notes ?? [])], issue: made, anyway } } }, tell)
      : Promise.reject(new Error(NONE_PICKED))
    undoing.sent(answer)
    return answer.catch((why: unknown) => {
      const alike = why instanceof Refused && typeof why.detail === 'object' && why.detail !== null && 'issues' in why.detail ? (why.detail as unknown as { issues: { id: string }[] }).issues : []
      throw alike.length === 0 ? why : new LooksFiled(`This looks like ${alike.slice(0, 3).map(({ id: one }) => one).join(', ')}. To create a separate issue, press Create again.`)
    })
  }
  const onAddToIssue = ({ note, design, description, build }: Wanted, there: string) => {
    if (!note && !design) return Promise.reject(new Error(NONE_PICKED))
    const what = note ? { note: note.id } : { design: { canvas: id, thing: design?.thing ?? 0, kept: design?.kept ?? null } }
    const answer = say({ owner: { add_to_issue: { what, issue: there, words: description, notes: build?.notes.map((one) => one.note) ?? [] } } }, (events) => {
      if (events) undoing.changed(`Added to ${there}.`, events, [there])
    })
    undoing.sent(answer)
    return answer
  }
  const { entry } = useAddress()
  const trash = useTrashCanvas(canvas, () => {
    if (entryNow() === entry && window.location.pathname === hrefOf(id)) go.to(parent?.href ?? '/', { instead: true })
  })
  const [panel, clear] = useWords('panel')
  useEffect(() => { if (panel) clear('') }, [panel, clear])
  const askable = crew
    .filter(({ teams, teams_in_trash }) => teams.length + teams_in_trash.length === 0 || (team !== undefined && teams.includes(team)) || project?.partner_teams?.some((other) => teams.includes(other)) === true)
    .map(({ name, portrait, family, on_shift: isHere }) => {
      const status = waiting?.includes(name) ? 'Waiting for notes.' : isHere ? 'On shift. Will read your note at the next step.' : 'Off shift. Will read your note on the next shift.'
      return { name, portrait, says: family ? `${family} · ${status}` : status }
    })
  return (
    <Canvas showScreen={Number(screen)} onShowScreen={() => { setScreen('') }} resumeNote={Number(note)} onResumed={() => { setNote('') }}
      {...{ canvas, news, notes, useDrafts, askable, overtaken, parent, drawingProblem, notesProblem, title, issues, onIssue, onAddToIssue, choices }}
      waiting={waiting ?? none}
      issueHref={(name) => addressOf('/issue/:issue', { issue: name })}
      onPick={(to) => {
        const answer = say({ edit: [{ what: { canvas: id }, changes: [{ field: 'picked', from: canvas.picked, to }] }] }, (events) => {
          undoing.noted(events ?? [], [], `The design picked for “${canvas.title}” changed.`)
        })
        undoing.sent(answer)
        return answer
      }}
      isGone={isGone}
      first={through === null && news ? news : first}
      onApplied={setThrough}
      sync={kept.sync} position={kept.position()} onLeave={kept.remember}
      people={{ owner: owner ?? 'You', crew }}
      onPoint={useMemo(() => pointsIn(store, id), [store, id])}
      getScreen={(thing, { version, toSave = false, beside } = {}) => store.call({ canvas_html: { canvas: id, thing: `#${String(thing)}`, version: version ?? null, part: null, to_save: toSave, ...(beside && { beside: [beside[0], beside[1]] }) } })}
      getCanvas={(at) => store.call({ canvas: { id, at } })}
      look={ofProject?.look ?? null}
      project={ofProject?.name}
      readStyles={(css, html, look) => store.call({ window: { read_styles: { css, html, look: look ?? null } } })}
      onHTML={(name, html) => {
        if (store.whichData() !== data) throw new Error('A backup was restored. Reopen the canvas and try again.')
        const answer = say({ canvas_screen: { canvas: id, name, html, as_new: true, part: null, size: null, seen: null, say: '', note: null } }, (saved) => {
          if (saved) undoing.noted([saved.event], issue === undefined ? [] : [issue], 'Added a screen from HTML.')
        })
        undoing.sent(answer)
        return answer
      }}
      onLook={(to, from) => (ofProject ? edit([{ what: { project: ofProject.id }, changes: [{ field: 'look', from, to }] }]) : Promise.resolve())}
      onAskOpinions={(ask) => say({ owner: { ask_opinions: { canvas: id, ...ask } } })}
      onAskScreens={({ text, who, size, of: what }) => {
        if (store.whichData() !== data) throw new Error('A backup was restored. Reopen the canvas and try again.')
        return say({ owner: { ask_screens: { canvas: id, text, who, size: [size[0], size[1]], of: what } } })
      }}
      onPart={(change, request, saved) => {
        if (store.whichData() !== data) throw new Error('A backup was restored. Reopen the canvas and try again.')
        const kept = (done: ScreenSaved | null | undefined) => {
          if (store.whichData() !== data) return
          if (done) undoing.noted([done.event], issue === undefined ? [] : [issue], 'Changed a screen by hand.')
          saved(done)
        }
        const { answer } = store.send({ owner: { change_part: { canvas: id, ...change } } }, kept, { request, isRepeat: false })
        undoing.sent(answer)
        return answer
      }}
      onScreenBack={async (thing, version, seen) => await changeScreen({ screen_back: { canvas: id, thing, version, seen } }, 'Restored an earlier version.') as ScreenSaved}
      onCanvasBack={(to, seen) => changeScreen({ canvas_back: { canvas: id, to, seen } }, 'Restored an earlier canvas.')}
      getPicture={async (sha) => asPicture((await store.fetchFile(sha)).blob)}
      keepPicture={async (picture, name) => (await store.sendFile(new File([picture], name, { type: picture.type }))).sha}
      onCutOut={(sha) => store.call({ window: { cut_out: { sha } } })}
      onSaveFile={(sha, name) => store.call({ window: { save_made: { sha, name } } })}
      {...{ places, links }}
      noPlace={nothing}
      placesFoot={foot}
      onFindIssue={setBeginsWith}
      onFindPlace={(words, open) => { setTyped(open ? words : undefined) }}
      onTakeOff={takeOff}
      onAskInstead={(thing, request, who) => say({ owner: { ask_instead: { canvas: id, thing, request, who } } })}
      onStopWaiting={(thing, request, why) => {
        const answer = say({ canvas_release: { canvas: id, thing: `#${String(thing)}`, why, ...(request !== undefined && { request }) } }, (done) => {
          if (done) undoing.noted([done.event], issue === undefined ? [] : [issue], 'Stopped waiting for a screen.')
        })
        undoing.sent(answer)
        return answer
      }}
      onPin={(note, from, spot) => say({ owner: { place_note: { note, at: { canvas: id, from, spot } } } })}
      onNote={(note, saved) => store.whichData() === data ? say({ add_note: note }, saved)
        : Promise.reject(new Error('A backup was restored. Reopen the canvas and try again.'))}
      onAnswer={(note, text) => say({ answer_note: { note, text, did: false, change_ref: null } })}
      onGiveNote={(note, who) => say({ owner: { give_note: { note, who } } })}
      onSettle={(note, settled) => say({ owner: { settle_note: { note, settled } } })}
      onTrashNote={(note) => {
        const answer = say({ owner: { trash: [{ kind: 'note', id: String(note) }] } }, (events) => {
          if (events) undoing.changed(`Note ${String(note)} was moved to Trash.`, events, [])
        })
        undoing.sent(answer)
        return answer
      }}
      onTakeBack={(event) => { undoing.undo(event, 0, undefined, data) }}
      onTrash={trash}
      panel={panel}
      onSeenOvertaken={kept.hasSeen}
      off={standing.is === 'here' ? undefined : notNow}
      readOnly={typeof copy === 'object' && 'backup' in copy ? 'You can only view this backup.' : undefined}
    />
  )
}

const none: readonly string[] = []
/** By their canvas. An issue also shows canvases that are linked there, and their notes belong elsewhere. */
function useOpenNotes(): ReadonlyMap<number, number> {
  const { answer } = useAnswer({ notes: 'all' }, { parts: notesBy })
  return useMemo(() => {
    const open = new Map<number, number>()
    for (const { pin: { canvas: { canvas } }, state } of (answer ?? []).filter(isOnCanvas)) if (state !== 'settled') open.set(canvas, (open.get(canvas) ?? 0) + 1)
    return open
  }, [answer])
}
/** Makes a canvas, and opens it. */
function useAdd(of: CanvasOf) {
  const say = useSaidHere(true)
  const go = useGo()
  return async (title: string) => {
    const entry = entryNow()
    const id = await say({ canvas_new: { of, title } })
    if (entryNow() === entry) go.to(hrefOf(id))
  }
}

/** What the small pictures and the faces of a list need. */
function useCards(canvases: readonly CanvasRow[] | undefined) {
  const store = useStore()
  const { owner_name: owner, crew } = useBasics()
  const people: People = { owner: owner ?? 'You', crew }
  return {
    people, useThings,
    getPicture: async (sha: string) => asPicture((await store.fetchFile(sha)).blob),
    getScreen: async (canvas: number, thing: number, wanted?: number) => {
      // An earlier version never changes, whatever the canvas shows by now.
      if (wanted !== undefined) return store.call({ canvas_html: { canvas, thing: `#${String(thing)}`, version: wanted, part: null } })
      // Read the same snapshot as useThings, even if another version is live by now.
      const at = canvases?.find(({ id }) => id === canvas)?.change
      const drawing = at === undefined ? undefined : store.answered({ canvas: { id: canvas, at } }).answer as CanvasView | undefined
      const version = drawing?.things.find(({ n }) => n === thing)?.screen?.version
      if (!version) throw new Error('The preview isn’t available. Reopen the canvas.')
      const view = await store.call({ canvas_html: { canvas, thing: `#${String(thing)}`, version, part: null } })
      if (view.version !== version || view.thing !== thing) throw new Error('The screen changed. Reopen the canvas.')
      return view
    },
  }
}
/** A change never changes afterward, so this is asked once for each. The list says when there is a new one. */
const useThings = (id: number, change: number) => useAnswer({ canvas: { id, at: change } }, { issues: [] }).answer?.things

/** "New canvas" at the head of the project, while its canvases are open. */
export function NewProjectCanvas({ project }: { project: ProjectView }) {
  const off = useNotNow()
  return <NewCanvas onAdd={useAdd({ project: project.id })} off={off} button={(open) => <Button look="primary" icon="plus" off={off} onPress={open}>New canvas</Button>} />
}

/** The page "Canvases" of a project. */
export function ProjectCanvases({ project }: { project: ProjectView }) {
  const { answer, problem } = useAnswer({ canvas_list: { project: project.id } }, { parts: drawingBy, anyIssue: true })
  const rows = useRows()
  const [shows, onShows] = useChoice('show', 'all', ['all', 'notes', 'picked'])
  const issues = new Map(rows.flatMap((row) => (row.project === project.id ? [[row.id, row.title] as const] : [])))
  return (
    <AllCanvases
      canvases={answer}
      problem={problem}
      openNotes={useOpenNotes()}
      href={hrefOf}
      onAdd={useAdd({ project: project.id })}
      off={useNotNow()}
      titleOf={(id) => issues.get(id)}
      look={project.look ?? null}
      {...{ shows, onShows, ...useCards(answer) }}
    />
  )
}

/** What the page of an issue shows of its canvases. */
export function IssueCanvases({ issue, built }: { issue: string; built?: readonly Built[] }) {
  const { answer, problem } = useAnswer({ canvas_list: { issue } }, { parts: notesBy, issues: [issue] })
  const { projects } = useBasics()
  return <CanvasesOfIssue {...{ issue, ...(built && { built }) }} look={(canvas) => projects.find(({ id }) => id === canvas.project)?.look ?? null} canvases={answer} problem={problem} openNotes={useOpenNotes()} href={hrefOf} onAdd={useAdd({ issue })} off={useNotNow()} {...useCards(answer)} />
}
