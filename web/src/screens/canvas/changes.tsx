import { Ago } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Face, type People } from '../../parts/notes/notes.tsx'
import { whoIs } from '../../parts/notes/said.ts'
import type { CanvasChange } from '../../wire/CanvasChange.ts'
import { counted } from '../said/said.ts'

function describe(change: CanvasChange, all: readonly CanvasChange[]) {
  let original = change
  let undone = false
  while (original.undoes !== null) {
    undone = !undone
    const back = all.find(({ n }) => n === original.undoes)
    if (!back || back.n >= original.n) return { said: 'Undid an earlier change', undone }
    original = back
  }
  const what = original.say.trim() === '' ? `Changed ${counted(original.things.length, 'thing')}` : original.say
  return { said: undone ? `Undid: ${what}` : original === change ? what : `Redid: ${what}`, undone }
}

/** What a change was, in the words of whoever made it. */
export function changeSaid(change: CanvasChange, all: readonly CanvasChange[]): string {
  return describe(change, all).said
}

/** Everything that was done on the canvas, the newest first. Each can be taken back, unless agents went on from it. */
export function Changes({ changes, people, onTakeBack, onShow, onCompare, off }: {
  changes: readonly CanvasChange[]
  people: People
  onTakeBack: (change: CanvasChange) => void
  onShow: (change: CanvasChange) => void
  /** Before and after it, side by side. From there an earlier canvas can come back. */
  onCompare: (change: CanvasChange) => void
  off: string | undefined
}) {
  const gone = new Set(changes.flatMap(({ undoes }) => (undoes === null ? [] : [undoes])))
  if (changes.length === 0) return <Empty title="No changes yet">Changes you and your agents make appear here.</Empty>
  return (
    <ul className="canvas-changes" aria-label="Changes">
      {changes.toReversed().map((change) => {
        const { said, undone } = describe(change, changes)
        const action = undone ? 'Redo' : 'Undo'
        return (
          <li key={change.n} data-key={change.n}>
            <Face who={change.by} people={people} />
            <div>
              <p className="canvas-change-by"><strong><Words>{whoIs(change.by)}</Words></strong> <span><Ago at={change.at} short /></span></p>
              <p><Words>{said}</Words>{change.note !== null && `, for note ${String(change.note)}`}</p>
              {gone.has(change.n) ? <p className="canvas-change-gone">Undone</p> : (
                <p className="canvas-change-does">
                  {!change.stays && <Button look="text" size="small" label={`${action}: ${said}`} off={off} onPress={() => { onTakeBack(change) }}>{action}</Button>}
                  <Button look="text" size="small" label={`Show: ${said}`} onPress={() => { onShow(change) }}>Show</Button>
                  <Button look="text" size="small" label={`Compare before and after: ${said}`} onPress={() => { onCompare(change) }}>Compare</Button>
                </p>
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
