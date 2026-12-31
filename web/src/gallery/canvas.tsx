import { useEffect, useState, useSyncExternalStore } from 'react'
import { LinksProvider } from '../parts/link.tsx'
import { toast, Toasts } from '../parts/toast.tsx'
import { AllCanvases, CanvasesOfIssue } from '../screens/canvas/all.tsx'
import { Canvas } from '../screens/canvas/canvas.tsx'
import { Sync } from '../screens/canvas/sync.ts'
import { useLook } from '../theme/look.ts'
import type { Overtaken } from '../wire/Overtaken.ts'
import type { CanvasRow } from '../wire/CanvasRow.ts'
import { asked, howMany } from './asked.ts'
import { CanvasServer, fill } from './canvas-server.ts'
import { madeUp } from './made-up-store.ts'

const store = madeUp()
const crew = [
  { name: 'agent-a', portrait: null, says: 'On shift. Reads it at its next step.' },
  { name: 'agent-b', portrait: null, says: 'Not on shift. Reads it when it starts again.' },
]
const people = { owner: 'You', crew }

/** What the tests read here, and what they let an agent do: `window.canvased`. */
interface Tests {
  server: CanvasServer
  sync: Sync
}

/** A canvas as big as the window: `gallery.html?only=canvas`. `has=empty` has nothing on it, `things=2000`
    has so many things, `off` is while the server is away, and `has=backup` can't be changed. `has=all` is
    the list of all canvases of a project, `has=none` that list with nothing in it, and `has=issue` what
    the page of an issue shows of them. */
export function CanvasPage() {
  const from = new URLSearchParams(window.location.search)
  useLook(asked())
  const has = from.get('has')
  return (
    <LinksProvider openLink={(address) => { toast({ text: `This would open ${address}`, icon: 'link' }) }} issue={() => undefined}>
      <main tabIndex={-1} style={{ height: '100vh', overflow: 'auto', background: 'var(--panel)' }}>
        {has === 'all' || has === 'none' || has === 'issue' ? <Lists has={has} /> : <OneCanvas has={has} count={howMany(from.get('things'))} isOff={from.has('off')} />}
      </main>
      <Toasts />
    </LinksProvider>
  )
}

const rows: readonly CanvasRow[] = [
  { id: 7, of: { issue: 'TST-14' }, title: 'Answer from the lock screen', change: 41 },
  { id: 5, of: { project: 1 }, title: 'How an answer travels', change: 6 },
  { id: 2, of: { project: 1 }, title: 'Icons for the watch', change: 0 },
]
function Lists({ has }: { has: string }) {
  const all = has === 'none' ? [] : rows
  const common = { openNotes: new Map([[7, 2]]), href: (id: number) => `/canvas/${String(id)}`, off: undefined, onAdd: (title: string) => { toast({ text: `“${title}” was added.` }); return Promise.resolve() } }
  if (has === 'issue') return <div style={{ maxWidth: 800, padding: 24 }}><CanvasesOfIssue {...common} canvases={all.slice(0, 2)} /></div>
  return <AllCanvases {...common} canvases={all} titleOf={(id) => (id === 'TST-14' ? 'Answer a question from the lock screen' : undefined)} />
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
  } else if (has !== 'empty') fill(server)
  const first = server.view()
  let overtaken: { things: readonly Overtaken[]; event: number } | null = null
  const sync = new Sync(7, server, {
    drawn: () => undefined,
    overtook: (things, event) => { overtaken = { things, event }; tell() },
  })
  return { server, sync, first, listen: (hear: () => void) => { listeners.add(hear); return () => { listeners.delete(hear) } }, heard: () => heard, overtaken: () => overtaken, seen: () => { overtaken = null; tell() } }
}

function OneCanvas({ has, count, isOff }: { has: string | null; count: number; isOff: boolean }) {
  const [its] = useState(() => begin(has, count))
  const { server, sync, first } = its
  const heard = useSyncExternalStore(its.listen, its.heard)
  const [news, setNews] = useState<{ heard: number; view: ReturnType<CanvasServer['view']> }>()
  if (heard > 0 && news?.heard !== heard) setNews({ heard, view: server.view(first.canvas.change) })
  const [off, setOff] = useState(isOff ? 'Not while Nonlinear doesn’t answer' : undefined)
  useEffect(() => {
    server.hold(off !== undefined)
  }, [server, off])
  useEffect(() => {
    Object.assign(window, { canvased: { server, sync, setOff } satisfies Tests & { setOff: unknown } })
  }, [server, sync])
  return (
    <Canvas
      canvas={server.row}
      first={first}
      news={news?.view}
      notes={server.notes}
      sync={sync}
      parent={{ name: 'TST-14', href: '/issue/TST-14' }}
      people={people}
      askable={crew}
      useDrafts={store.useDrafts}
      getPicture={(sha) => { const file = server.files.get(sha); return file ? Promise.resolve(file) : Promise.reject(new Error('It is not there.')) }}
      keepPicture={(file) => server.addFile(file)}
      onNote={(note) => server.note(note)}
      onAnswer={(note, text) => server.reply(note, 'owner', text)}
      onSettle={(note, settled) => server.settle(note, settled)}
      onTrashNote={(note) => { server.changeNote(note, () => null); return Promise.resolve() }}
      onTakeBack={(event) => { const change = server.changes.find((one) => one.event === event); if (change) server.takeBack(change.n) }}
      onTrash={() => { toast({ text: 'The canvas was moved to Trash.' }) }}
      overtaken={its.overtaken()}
      onSeenOvertaken={its.seen}
      off={off}
      readOnly={has === 'backup' ? 'This is a backup. Nothing can be changed in it.' : undefined}
    />
  )
}
