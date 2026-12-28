import { useLayoutEffect, useRef, useState } from 'react'
import { Empty } from '../../parts/empty.tsx'
import { Words } from '../../parts/long-words.tsx'
import { toast } from '../../parts/toast.tsx'
import { useAnswer, useNotNow, useSend, useStore, useUnsaved } from '../../store/hooks.tsx'
import type { Unsaved } from '../../store/store.ts'
import type { TrashId } from '../../wire/TrashId.ts'
import type { TrashItem } from '../../wire/TrashItem.ts'
import { counted } from '../said/said.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { calledInTrash } from './thrown.ts'
import { Trash, TrashEmpty } from './trash.tsx'

// The trash, with what the store has.

/** What a call puts back. Nothing if it does something else. */
function putBackBy({ op, before }: Unsaved): readonly TrashId[] | undefined {
  if (before !== undefined || typeof op !== 'object' || !('owner' in op) || typeof op.owner !== 'object') return undefined
  return 'put_back' in op.owner ? op.owner.put_back : undefined
}
const wasRefused = (one: Unsaved) => one.needsYou && putBackBy(one) !== undefined
const isOnItsWay = (one: Unsaved) => !one.needsYou && putBackBy(one) !== undefined
const isSame = (one: TrashId, other: TrashId) => one.kind === other.kind && one.id === other.id

export function TrashScreen() {
  const store = useStore()
  const off = useNotNow()
  const undoing = useUndoing()
  const { answer: trash, problem } = useAnswer({ window: 'trash' }, { parts: ['trash'] })
  const unsaved = useUnsaved()
  const [isOpen, setIsOpen] = useState(false)
  const removing = useSend()
  /** Why the last one wasn't put back. */
  const [error, setError] = useState<string | null>(null)

  // As long as the page is there it says that, and not the window.
  const isHere = useRef(false)
  useLayoutEffect(() => {
    isHere.current = true
    const ends = store.showsItself(wasRefused)
    return () => {
      isHere.current = false
      ends()
    }
  }, [store])

  if (!trash) {
    return problem === undefined ? null : (
      <Empty icon="trash" title="The trash can’t be shown">
        <Words>{problem}</Words>
      </Empty>
    )
  }

  const onPutBack = ({ kind, id, ...item }: TrashItem) => {
    if (store.unsaved().some((one) => isOnItsWay(one) && putBackBy(one)?.some((other) => isSame(other, { kind, id })))) return
    setError(null)
    const { key, answer } = store.send({ owner: { put_back: [{ kind, id }] } })
    answer.then(
      (events) => {
        undoing.changed(`${calledInTrash({ kind, id, ...item })} is back.`, events)
      },
      (why: unknown) => {
        // Once the page was left, the window says it.
        if (!isHere.current) return
        // Nothing was written that could be lost with it, so nobody has to let it go by hand.
        store.unsaved().find((one) => one.key === key && one.needsYou)?.drop()
        setError(why instanceof Error ? why.message : String(why))
      },
    )
  }
  const going = unsaved.filter(isOnItsWay).flatMap((one) => putBackBy(one) ?? [])
  return (
    <>
      <Trash
        trash={trash}
        onPutBack={onPutBack}
        puttingBack={trash.items.filter((item) => going.some((one) => isSame(one, item)))}
        onEmpty={() => {
          setIsOpen(true)
        }}
        error={error}
        off={off}
      />
      <TrashEmpty
        isOpen={isOpen}
        trash={trash}
        onClose={() => {
          removing.forget()
          setIsOpen(false)
        }}
        onRemove={(these) => {
          removing.send({ owner: { empty_trash: these } }, (done) => {
            setIsOpen(false)
            const removed = done?.removed ?? these.length
            const kept = done?.changed_copies ?? 0
            toast({
              text: `${counted(removed, 'thing')} ${removed === 1 ? 'was' : 'were'} removed for good.`,
              ...(kept > 0 && {
                note: `${counted(kept, 'copy', 'copies')} that somebody changed ${kept === 1 ? 'stays' : 'stay'} in the folder “copies” in Nonlinear’s data folder.`,
              }),
            })
          })
        }}
        isRemoving={removing.isSaving}
        error={removing.refused ?? null}
        onChange={() => {
          if (removing.refused !== undefined) removing.forget()
        }}
        off={off}
      />
    </>
  )
}
