import { useLayoutEffect, useState } from 'react'
import { restKeys } from '../../parts/hanging.ts'
import { toast } from '../../parts/toast.tsx'
import { useAnswer, useNotNow, useSend, useStore, useUnsaved, useWhichData } from '../../store/hooks.tsx'
import type { Unsaved } from '../../store/store.ts'
import type { ShownInTrash } from '../../wire/ShownInTrash.ts'
import type { TrashId } from '../../wire/TrashId.ts'
import type { TrashItem } from '../../wire/TrashItem.ts'
import { counted } from '../said/said.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { useUntilShown } from '../shell/until-shown.ts'
import { calledInTrash, keyOf, withoutAccount, type DraftQuestion } from './thrown.ts'
import { Trash, TrashEmpty, TrashNotHere } from './trash.tsx'

// The trash, with what the store has.

/** What a call puts back. Nothing if it does something else. */
function putBackBy({ op, before }: Unsaved): readonly TrashId[] | undefined {
  if (before !== undefined || typeof op !== 'object' || !('owner' in op) || typeof op.owner !== 'object') return undefined
  if ('restore_shown' in op.owner) return op.owner.restore_shown
  return 'put_back' in op.owner ? op.owner.put_back : undefined
}
const wasRefused = (one: Unsaved) => one.needsYou && putBackBy(one) !== undefined
const isOnItsWay = (one: Unsaved) => !one.needsYou && putBackBy(one) !== undefined
const isSame = (one: TrashId, other: TrashId) => one.kind === other.kind && one.id === other.id

/** In milliseconds: long enough to read why something wasn't put back. */
const READ = 2_000

export function TrashScreen() {
  const store = useStore()
  const off = useNotNow()
  const undoing = useUndoing()
  const { answer: trash, at, problem } = useAnswer({ window: 'trash' }, { parts: ['trash', 'backups'] })
  const unsaved = useUnsaved()
  const data = useWhichData()
  const [asking, setAsking] = useState<{ data: number; key: symbol; sent?: { these: ShownInTrash[]; drafts?: DraftQuestion } }>()
  const begin = () => { setAsking({ data, key: Symbol() }) }
  // Going back to a backup ends the question, even if the same things are in its trash.
  const open = asking?.data === data
  const [closed, setClosed] = useState<number>()
  if (asking && !open) {
    setAsking(undefined)
    setClosed(data)
  }
  useLayoutEffect(() => {
    if (closed !== undefined) restKeys()
  }, [closed])
  const sent = open ? asking.sent : undefined
  const removing = useSend()
  // Keep the question while its answer travels, also if that same call has to be tried again.
  const drafts = sent && removing.shown !== undefined && removing.refused !== undefined
    ? { these: sent.these, message: removing.refused, shown: removing.shown, changed: sent.drafts !== undefined }
    : sent?.drafts
  const isBack = useUntilShown<TrashItem[]>(at, data)
  // The page says these, whoever sent them and whenever the answer comes. One that stood here long
  // enough to be read is over when somebody goes on. The others the window says then, and all of
  // them as long as the page has nothing to show.
  const isThere = trash !== undefined
  useLayoutEffect(() => {
    if (!isThere) return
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
  }, [store, isThere])

  if (!trash) return <TrashNotHere problem={problem} />

  const refused = unsaved.filter(wasRefused)
  const onPutBack = (items: TrashItem[]) => {
    const first = items[0]
    if (!first || data !== store.whichData()) return
    const keys = new Set(items.map(keyOf))
    const isIt = (one: TrashId) => items.some((item) => isSame(one, item))
    if (store.unsaved().some((one) => isOnItsWay(one) && putBackBy(one)?.some(isIt)) || isBack.has((batch) => batch.some((one) => keys.has(keyOf(one))))) return
    for (const one of refused) if (putBackBy(one)?.some(isIt)) one.drop()
    const owner = items.some((item) => item.restore_with && isIt(item.restore_with))
      ? { restore_shown: items.map(({ kind, id, event }) => ({ kind, id, event })) }
      : { put_back: items.map(({ kind, id }) => ({ kind, id })) }
    const issues = items.flatMap((item) => item.kind === 'issue' ? item.id : item.on ?? [])
    const what = items.length === 1 ? calledInTrash(first) : counted(items.length, 'item')
    // A no is in the store, and said from there.
    undoing.sent(store.send({ owner }, (back) => {
      const events = back?.events ?? []
      isBack.note(items, events[0])
      undoing.changed(`Restored ${what}.`, events, [...new Set(issues)], withoutAccount(back?.needs_account ?? []))
    }).answer)
  }
  const going = unsaved.filter(isOnItsWay).flatMap((one) => putBackBy(one) ?? [])
  return (
    <>
      <Trash
        key={data}
        trash={trash}
        onPutBack={onPutBack}
        puttingBack={[...trash.items.filter((item) => going.some((one) => isSame(one, item))), ...isBack.done.flat()]}
        onEmpty={() => {
          removing.forget()
          // A disk may have been unplugged since the list was opened, without an event.
          store.askAgain({ window: 'trash' }).catch(() => { /* The watch shows the error. */ })
          begin()
        }}
        refused={refused.map((one) => {
          const sent = putBackBy(one) ?? []
          const item = trash.items.find((other) => sent.some((it) => isSame(it, other)))
          return {
            key: one.key,
            ...(sent.length > 1 ? { what: counted(sent.length, 'item') } : item && { what: calledInTrash(item) }),
            says: one.says,
            onDrop: one.canDrop ? () => { one.drop() } : undefined,
          }
        })}
        problem={problem}
        off={off}
      />
      <TrashEmpty
        isOpen={open}
        trash={trash}
        onClose={() => {
          removing.forget()
          setAsking(undefined)
        }}
        drafts={drafts}
        onRemove={(these, question) => {
          // A press can have begun before another window went back to a backup.
          if (!open || data !== store.whichData()) return
          setAsking({ ...asking, sent: { these, drafts: question } })
          const empty_trash = question ? { these, anyway: question.shown } : these
          removing.send({ owner: { empty_trash } }, (done) => {
            // A retry belongs to this question, even if another has opened since.
            setAsking((now) => (now?.key === asking.key ? undefined : now))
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
        error={removing.shown === undefined ? removing.refused : undefined}
        onChange={() => {
          begin()
          removing.changed()
        }}
        off={off}
      />
    </>
  )
}
