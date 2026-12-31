import { Ago } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Face, type People } from '../../parts/notes/notes.tsx'
import { whoIs } from '../../parts/notes/said.ts'
import type { CanvasChange } from '../../wire/CanvasChange.ts'
import { counted } from '../said/said.ts'

/** What a change was, in the words of whoever made it. */
export function changeSaid({ say, undoes, things }: CanvasChange, all: readonly CanvasChange[]): string {
  const back = undoes === null ? undefined : all.find(({ n }) => n === undoes)
  if (undoes !== null) return back ? `Undid: ${changeSaid(back, all)}` : 'Undid an earlier change'
  return say.trim() === '' ? `Changed ${counted(things.length, 'thing')}` : say
}

/** Everything that was done on the canvas, the newest first. Each can be taken back, unless agents went on from it. */
export function Changes({ changes, people, onTakeBack, onShow, off }: {
  changes: readonly CanvasChange[]
  people: People
  onTakeBack: (change: CanvasChange) => void
  onShow: (change: CanvasChange) => void
  off: string | undefined
}) {
  const gone = new Set(changes.flatMap(({ undoes }) => (undoes === null ? [] : [undoes])))
  if (changes.length === 0) return <Empty title="No changes yet">Whatever you and your agents draw is listed here.</Empty>
  return (
    <ul className="canvas-changes" aria-label="Changes">
      {changes.toReversed().map((change) => {
        const said = changeSaid(change, changes)
        return (
          <li key={change.n} data-key={change.n}>
            <Face who={change.by} people={people} />
            <div>
              <p className="canvas-change-by"><strong><Words>{whoIs(change.by)}</Words></strong> <span><Ago at={change.at} short /></span></p>
              <p><Words>{said}</Words>{change.note !== null && `, for note ${String(change.note)}`}</p>
              {gone.has(change.n) ? <p className="canvas-change-gone">Undone</p> : (
                <p className="canvas-change-does">
                  {!change.stays && <Button look="text" size="small" label={`Undo: ${said}`} off={off} onPress={() => { onTakeBack(change) }}>Undo</Button>}
                  <Button look="text" size="small" label={`Show: ${said}`} onPress={() => { onShow(change) }}>Show</Button>
                </p>
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
