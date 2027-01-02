import { useEffect, useState, useSyncExternalStore } from 'react'
import { LinksProvider } from '../parts/link.tsx'
import { toast, Toasts } from '../parts/toast.tsx'
import { AllCanvases, CanvasesOfIssue, type Shows } from '../screens/canvas/all.tsx'
import { Canvas } from '../screens/canvas/canvas.tsx'
import type { Destination } from '../screens/canvas/send-to.tsx'
import { asPicture } from '../screens/canvas/picture/kind.ts'
import type { CanvasNote } from '../parts/notes/said.ts'
import { FREE } from '../screens/canvas/into-issues.tsx'
import { beginning } from '../screens/canvas/palette.ts'
import { Sync } from '../screens/canvas/sync.ts'
import { useLook } from '../theme/look.ts'
import type { Overtaken } from '../wire/Overtaken.ts'
import type { CanvasRow } from '../wire/CanvasRow.ts'
import type { ProjectLook } from '../wire/ProjectLook.ts'
import { asked, howMany } from './asked.ts'
import { CanvasServer, fill, fillScreens } from './canvas-server.ts'
import { madeUp } from './made-up-store.ts'

const store = madeUp()
const crew = [
  { name: 'agent-a', portrait: null, says: 'On shift. Will read your note at the next step.' },
  { name: 'agent-b', portrait: null, says: 'Not on shift. Will read your note when back on shift.' },
]
const people = { owner: 'You', crew }

/** Where something can be sent here. What was sent only shows in a message. */
/** As the core says it: whoever a note is for, or else the last agent that wrote, or else its author. */
const hearsOf = ({ for_who: who, author, replies }: CanvasNote) =>
  [who, ...replies.map((one) => one.author).reverse(), author].find((one): one is string => one !== null && one !== 'owner')

const made: readonly Destination[] = ['TST-14 Answer a question from the lock screen', 'TST-9 Drag a card between columns'].map((name) => ({
  id: `issue ${name}`, name, icon: 'mine', group: 'Issues', linked: 'A card on the issue. It always shows the newest version and opens the canvas.',
  send: () => Promise.resolve(),
}))

/** What the tests read here, and what they let an agent do: `window.canvased`. */
interface Tests {
  server: CanvasServer
  sync: Sync
}

/** A canvas as big as the window: `gallery.html?only=canvas`. `has=empty` has nothing on it, `things=2000`
    has so many things, `off` is while the server is away, and `has=backup` can't be changed. `has=all` is
    the list of all canvases of a project, `has=none` that list with nothing in it, and `has=issue` what
    the page of an issue shows of them. With `has=waiting` an agent waits for notes, and
    `has=screens` has screens that are HTML. */
export function CanvasPage() {
  const from = new URLSearchParams(window.location.search)
  useLook(asked())
  const has = from.get('has')
  return (
    <LinksProvider openLink={(address) => { toast({ text: `This would open ${address}`, icon: 'link' }) }} issue={() => undefined}>
      <main tabIndex={-1} style={{ height: '100vh', overflow: 'auto', background: 'var(--panel)' }}>
        {has === 'all' || has === 'none' || has === 'issue' ? <Lists has={has} /> : <OneCanvas has={has} count={howMany(from.get('things'))} isOff={from.has('off')} backup={has === 'backup' || from.has('backup')} />}
      </main>
      <Toasts />
    </LinksProvider>
  )
}

const NOW = Date.now()
const drawn = new CanvasServer('Answer from the lock screen', () => undefined)
fill(drawn)
const inIt = drawn.view().things
/** Screens, one more that waits, and a drawing beside them. */
const designed = new CanvasServer('Screens', () => undefined)
fillScreens(designed)
designed.save('owner', designed.row.change, 'Drew', [{ add: { type: 'rectangle', id: 'idea', x: 940, y: 60, width: 390, height: 700, roundness: { type: 3 }, label: 'my idea' } }])
designed.askScreens({ who: ['agent-a'], size: [390, 700] }).catch(() => undefined) // Nothing holds it.
let preview = designed.view()
function thingsOf(id: number) {
  if (id !== 9) return inIt
  if (preview.canvas.change !== designed.row.change) preview = designed.view()
  return preview.things
}
const rows: readonly CanvasRow[] = [
  { id: 7, of: { issue: 'TST-14' }, title: 'Answer from the lock screen', change: 41, at: NOW - 60_000, who: ['agent-a', 'owner'], things: 16, picked: { thing: 11, name: 'Two big buttons', why: 'It’s hard to get wrong, even half asleep.' }, picked_issue: null, project: 1, links: [], designs: [{ thing: 11, name: 'Two big buttons', version: null, kept: { change: 4, size: [220, 440], dark: false }, now: null, gone: false, notes: 2 }] },
  { id: 9, of: { project: 1 }, title: 'What the phone shows first', change: 4, at: NOW - 3 * 3_600_000, who: ['agent-a', 'agent-b'], things: 4, picked: null, picked_issue: null, project: 1, links: [] },
  { id: 5, of: { project: 1 }, title: 'How an answer travels', change: 6, at: NOW - 30 * 3_600_000, who: ['owner'], things: 9, picked: null, picked_issue: null, project: 1, links: [{ to: { issue: 'TST-14' }, thing: 11 }] },
  { id: 2, of: { project: 1 }, title: 'Icons for the watch', change: 0, at: NOW - 9 * 86_400_000, who: ['agent-b', 'owner'], things: 0, picked: null, picked_issue: null, project: 1, links: [] },
]
function Lists({ has }: { has: string }) {
  const [shows, onShows] = useState<Shows>('all')
  const all = has === 'none' ? [] : rows
  const common = { openNotes: new Map([[7, 2]]), href: (id: number) => `/canvas/${String(id)}`, off: undefined, onAdd: (title: string) => { toast({ text: `“${title}” was added.` }); return Promise.resolve() }, people, useThings: thingsOf, getPicture: () => Promise.reject(new Error('There is no picture.')), getScreen: (_: number, thing: number) => designed.screen(thing), look: beginning }
  if (has === 'issue') return <div style={{ maxWidth: 800, padding: 24 }}><CanvasesOfIssue issue="TST-14" {...common} canvases={all} built={[{ sha: 'built', name: 'On a phone.png', line: 'It looks like the screen that was picked' }]} /></div>
  return <AllCanvases {...common} {...{ shows, onShows }} canvases={all} titleOf={(id) => (id === 'TST-14' ? 'Answer a question from the lock screen' : undefined)} />
}

function begin(has: string | null, count: number) {
  let heard = 0
  const listeners = new Set<() => void>()
  const tell = () => {
    heard++
    for (const one of listeners) one()
  }
  const server = new CanvasServer('Answer from the lock screen', tell)
  if (count > 0) {
    server.save('agent-a', 0, 'Added a lot', Array.from({ length: count }, (_, i) => ({ add: { type: ['rectangle', 'ellipse', 'diamond', 'text'][i % 4] ?? 'text', id: `x${String(i)}`, x: (i % 50) * 160, y: Math.floor(i / 50) * 120, width: 110, height: 60, ...(i % 4 === 3 && { text: `Thing ${String(i)}` }) } })))
  } else if (has === 'screens') fillScreens(server)
  else if (has !== 'empty') fill(server)
  const first = server.view()
  let overtaken: { things: readonly Overtaken[]; event: number } | null = null
  const sync = new Sync(7, server, {
    drawn: () => undefined,
    overtook: (things, event) => { overtaken = { things, event }; tell() },
  })
  return { server, sync, first, listen: (hear: () => void) => { listeners.add(hear); return () => { listeners.delete(hear) } }, heard: () => heard, overtaken: () => overtaken, seen: () => { overtaken = null; tell() } }
}

function OneCanvas({ has, count, isOff, backup }: { has: string | null; count: number; isOff: boolean; backup: boolean }) {
  const [its] = useState(() => begin(has, count))
  const { server, sync, first } = its
  const heard = useSyncExternalStore(its.listen, its.heard)
  const [news, setNews] = useState<{ heard: number; view: ReturnType<CanvasServer['view']> }>()
  if (heard > 0 && news?.heard !== heard) setNews({ heard, view: server.view(first.canvas.change) })
  const [off, setOff] = useState(isOff ? 'Not while Nonlinear doesn’t answer' : undefined)
  const [look, setLook] = useState<ProjectLook | null>(beginning)
  useEffect(() => {
    server.hold(off !== undefined)
  }, [server, off])
  useEffect(() => {
    Object.assign(window, { canvased: { server, sync, setOff, setLook } satisfies Tests & { setOff: unknown; setLook: unknown } })
  }, [server, sync])
  const [typed, setTyped] = useState('')
  const title = store.useField({ canvas: 7 }, 'title', server.row.title)
  return (
    <Canvas
      canvas={{ ...server.row }}
      first={first}
      news={news?.view}
      notes={server.notes.map((note) => ({ ...note, hears: hearsOf(note) }))}
      sync={sync}
      parent={{ name: 'TST-14', href: '/issue/TST-14' }}
      people={people}
      askable={crew}
      waiting={has === 'waiting' ? ['agent-a'] : []}
      title={title}
      issues={{ found: [{ id: 'TST-14', title: 'Answer a question from the lock screen' }, { id: 'TST-9', title: 'Drag a card between columns' }] }}
      onFindIssue={() => undefined}
      issueHref={(id) => `/issue/${id}`}
      onPick={(pick) => { server.pick(pick); return Promise.resolve() }}
      choices={{
        who: [{ id: FREE, name: 'Whoever is free', icon: 'person' }, ...crew.map(({ name }) => ({ id: name, name }))],
        projects: [{ id: 0, name: 'No project' }, { id: 1, name: 'Phone app' }], project: 1, statuses: [{ id: 1, name: 'To do' }, { id: 2, name: 'Backlog' }], status: 1,
        // As if the answer for a title with “slow” never came.
        useAlike: (title) => ({ found: title.includes('lock screen') ? [{ id: 'TST-9', title: 'Drag a card between columns' }] : [], isFor: !title.includes('slow') }),
      }}
      onAddToIssue={({ note, build }, issue) => {
        for (const { note: id } of build?.notes ?? []) server.changeNote(id, () => ({ issue }))
        if (note) server.changeNote(note.id, () => ({ issue }))
        else server.pickBecomes(issue)
        toast({ text: `Added to ${issue}.` })
        return Promise.resolve()
      }}
      onIssue={(wanted) => {
        const { note, title: called, build } = wanted
        server.filed.push(wanted)
        for (const { note: id } of build?.notes ?? []) server.changeNote(id, () => ({ issue: 'TST-16' }))
        if (note) server.changeNote(note.id, () => ({ issue: 'TST-15' }))
        else server.pickBecomes('TST-16')
        toast({ text: `“${called}” was created.` })
        return Promise.resolve()
      }}
      onCutOut={() => Promise.reject(new Error('Removing a background works only in the Nonlinear app for Mac.'))}
      onSaveFile={(_sha, name) => Promise.resolve(`/Users/you/Desktop/${name}`)}
      places={made.filter(({ name }) => name.toLowerCase().includes(typed.toLowerCase()))}
      onFindPlace={setTyped}
      links={[{ link: { to: { issue: 'TST-9' }, thing: null }, name: 'TST-9 Drag a card between columns', href: '/issue/TST-9' }]}
      onTakeOff={() => Promise.resolve()}
      getScreen={(thing, { version, beside } = {}) => server.screen(thing, version, beside)}
      getCanvas={(at) => Promise.resolve().then(() => server.at(at))}
      look={look}
      project="Phone app"
      readStyles={() => Promise.reject(new Error('Open a project canvas to read CSS or HTML.'))}
      onHTML={() => Promise.reject(new Error('Open a project canvas to add an HTML screen.'))}
      onLook={(to, from) => {
        if (JSON.stringify(from) !== JSON.stringify(look)) return Promise.reject(new Error('Someone changed these styles since.'))
        setLook(to)
        return Promise.resolve()
      }}
      onAskOpinions={({ asks, ...of }) => server.askOpinions(asks, of)}
      onAskScreens={(ask) => server.askScreens(ask)}
      onAskInstead={(thing, request, who) => {
        if (who === null) return server.reply(request, 'owner', 'This screen is still empty. Please make it, or say why you can’t.')
        server.waitsFor(thing, who)
        return Promise.resolve()
      }}
      onStopWaiting={(thing, _, why) => { server.waitsFor(thing, null, why); return Promise.resolve() }}
      onPin={(id, _, spot) => {
        server.changeNote(id, () => ({ found: 'sure', pin: { canvas: { canvas: server.row.id, spot } } }))
        return Promise.resolve()
      }}
      onPart={(change, _, saved) => server.changePart(change).then(saved)}
      onScreenBack={(thing, version, seen) => server.screenBack(thing, version, seen)}
      onCanvasBack={(to) => server.bringBack(to)}
      useDrafts={store.useDrafts}
      getPicture={(sha) => { const file = server.files.get(sha); return file ? asPicture(new Blob([file])) : Promise.reject(new Error('It is not there.')) }}
      keepPicture={(file) => server.addFile(file)}
      onNote={(note, saved) => server.note(note).then((id) => { saved?.(); return id })}
      onAnswer={(note, text) => server.reply(note, 'owner', text)}
      onGiveNote={(note, who) => { server.changeNote(note, () => ({ for_who: who })); return Promise.resolve() }}
      onSettle={(note, settled) => server.settle(note, settled)}
      onTrashNote={(note) => { server.changeNote(note, () => null); return Promise.resolve() }}
      onTakeBack={(event) => { const change = server.changes.find((one) => one.event === event); if (change) server.takeBack(change.n) }}
      onTrash={() => { toast({ text: 'The canvas was moved to Trash.' }) }}
      overtaken={its.overtaken()}
      onSeenOvertaken={its.seen}
      off={off}
      readOnly={backup ? 'This is a backup. Nothing can be changed in it.' : undefined}
    />
  )
}
