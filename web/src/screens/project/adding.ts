import { useSyncExternalStore } from 'react'
import type { Store } from '../../store/store.ts'
import type { NewProject } from '../../wire/NewProject.ts'
import { nameKey } from './several.ts'

// The list that this window is adding. It goes on whichever screen is there, so what is known of it
// belongs to the window and not to a small window that can go: whoever comes back sees how far it is.

export interface Adding {
  team: string
  done: number
  of: number
}

let now: Adding | null = null
const listeners = new Set<() => void>()
function set(next: Adding | null) {
  now = next
  for (const tell of listeners) tell()
}
const listen = (tell: () => void) => {
  listeners.add(tell)
  return () => {
    listeners.delete(tell)
  }
}

export const useAdding = () => useSyncExternalStore(listen, () => now)

/** Adds one after the other, and gives back how many. It breaks at the first no, with the server's
    sentence: what was added until then stays. Only one list at a time. */
export async function addEach(store: Store, team: string, projects: readonly NewProject[]): Promise<number> {
  if (now !== null) throw new Error('Another list is being added. Wait until it is done, then press again.')
  let added = 0
  set({ team, done: 0, of: projects.length })
  // Between two of them nothing is on its way that the store knows of. It has to, or the window could
  // close in the middle of the list.
  const beside = store.keepsBeside()
  const ends = store.showsItself(({ key }) => key === beside.key)
  try {
    for (const [at, project] of projects.entries()) {
      beside.is({ op: { owner: { add_project: project } }, state: 'saving', says: '', needsYou: false, canDrop: false, mayBeDone: false, again: nothing, drop: () => nothing })
      // Not what this window has: another one, or an answer that got lost, can have added it by now.
      const { projects: there } = await store.call({ window: 'basics' })
      if (!there.some((one) => one.team === team && nameKey(one.name) === nameKey(project.name))) {
        await addOne(store, project)
        added += 1
      }
      set({ team, done: at + 1, of: projects.length })
    }
  } finally {
    beside.is(undefined)
    ends()
    set(null)
  }
  return added
}
const nothing = () => undefined

async function addOne(store: Store, project: NewProject) {
  const { key, answer } = store.send({ owner: { add_project: project } })
  const ends = store.showsItself((one) => one.key === key && one.needsYou)
  try {
    await answer
  } catch (why) {
    // The small window says it, and the whole list is still there. So it needn't wait among what
    // isn't saved too, once for each try.
    const its = store.unsaved().find((one) => one.key === key)
    if (its?.canDrop) its.drop()
    throw why
  } finally {
    ends()
  }
}
