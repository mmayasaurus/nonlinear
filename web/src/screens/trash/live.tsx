import { useLayoutEffect, useState } from 'react'
import { Empty } from '../../parts/empty.tsx'
import { listed } from '../../parts/listed.ts'
import { Words } from '../../parts/long-words.tsx'
import { toast } from '../../parts/toast.tsx'
import { useAnswer, useNotNow, useSend, useStore, useUnsaved } from '../../store/hooks.tsx'
import type { Unsaved } from '../../store/store.ts'
import type { CrewName } from '../../wire/CrewName.ts'
import type { TrashId } from '../../wire/TrashId.ts'
import type { TrashItem } from '../../wire/TrashItem.ts'
import { counted } from '../said/said.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { useUntilShown } from '../shell/until-shown.ts'
import { calledInTrash, keyOf } from './thrown.ts'
import { Trash, TrashEmpty } from './trash.tsx'

// The trash, with what the store has.

/** What a call puts back. Nothing if it does something else. */
function putBackBy({ op, before }: Unsaved): readonly TrashId[] | undefined {
  if (before !== undefined || typeof op !== 'object' || !('owner' in op) || typeof op.owner !== 'object') return undefined
  return 'put_back' in op.owner ? op.owner.put_back : undefined
}
const wasRefused = (one: Unsaved) => one.needsYou && putBackBy(one) !== undefined
const isOnItsWay = (one: Unsaved) => !one.needsYou && putBackBy(one) !== undefined
/** Their account was removed meanwhile, so the owner has to choose one. */
const needsAccount = (who: readonly CrewName[]) =>
  who.length === 0 ? undefined : `${listed(who.map(({ name }) => name))} ${who.length === 1 ? 'has' : 'have'} no AI account. Choose one under Crew and accounts.`
const isSame = (one: TrashId, other: TrashId) => one.kind === other.kind && one.id === other.id

/** In milliseconds: long enough to read why something wasn't put back. */
const READ = 2_000

export function TrashScreen() {
  const store = useStore()
  const off = useNotNow()
  const undoing = useUndoing()
  const { answer: trash, at, problem } = useAnswer({ window: 'trash' }, { parts: ['trash'] })
  const unsaved = useUnsaved()
  const [isOpen, setIsOpen] = useState(false)
  const removing = useSend()
  const isBack = useUntilShown<TrashItem>(at)
  // The page says these, whoever sent them and whenever the answer comes. One that stood here long
  // enough to be read is over when somebody goes on. The others the window says then.
  useLayoutEffect(() => {
    const since = new Map<number, number>()
    const see = () => {
      for (const { key } of store.unsaved().filter(wasRefused)) if (!since.has(key)) since.set(key, performance.now())
    }
    see()
    const ends = [store.subscribe(see), store.showsItself(wasRefused)]
    return () => {
      const isRead = ({ key }: Unsaved) => performance.now() - (since.get(key) ?? Infinity) >= READ
      for (const one of store.unsaved().filter(wasRefused)) if (isRead(one) && one.canDrop) one.drop()
      for (const end of ends) end()
    }
  }, [store])

  if (!trash) {
    return problem === undefined ? null : (
      <Empty icon="trash" title="The trash can’t be shown">
        <Words>{problem}</Words>
      </Empty>
    )
  }

  const refused = unsaved.filter(wasRefused)
  const onPutBack = (item: TrashItem) => {
    const isIt = (one: TrashId) => isSame(one, item)
    if (store.unsaved().some((one) => isOnItsWay(one) && putBackBy(one)?.some(isIt)) || isBack.has((one) => keyOf(one) === keyOf(item))) return
    for (const one of refused) if (putBackBy(one)?.some(isIt)) one.drop()
    const { kind, id } = item
    store.send({ owner: { put_back: [{ kind, id }] } }, (back) => {
      const events = back?.events ?? []
      isBack.note(item, events[0])
      undoing.changed(`${calledInTrash(item)} is back.`, events, needsAccount(back?.needs_account ?? []))
    }).answer.catch(() => {
      // It is in the store, and said from there.
    })
  }
  const going = unsaved.filter(isOnItsWay).flatMap((one) => putBackBy(one) ?? [])
  return (
    <>
      <Trash
        trash={trash}
        onPutBack={onPutBack}
        puttingBack={[...trash.items.filter((item) => going.some((one) => isSame(one, item))), ...isBack.done]}
        onEmpty={() => {
          setIsOpen(true)
        }}
        refused={refused.map((one) => {
          const item = trash.items.find((other) => putBackBy(one)?.some((it) => isSame(it, other)))
          return {
            key: one.key,
            ...(item && { what: calledInTrash(item) }),
            says: one.says,
            onDrop: one.canDrop ? () => { one.drop() } : undefined,
          }
        })}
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
