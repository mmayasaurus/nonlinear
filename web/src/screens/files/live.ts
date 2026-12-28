import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react'
import { useStore } from '../../store/hooks.tsx'
import type { FileView } from '../../wire/FileView.ts'
import type { Going } from '../usage-and-files.ts'
import { onTheirWay, type Takes } from './on-their-way.ts'

// The parts for files, connected to what the window has: the same for every screen that takes
// some. What is given back goes into `Files` and `DropFiles` as it is.

export interface Sending {
  going: readonly Going[]
  onAttach: (files: File[]) => void
  onStop: (key: string) => void
  onStopAll: () => void
  onAgain: (key: string) => void
  onTakeAway: (key: string) => void
}

/** Two names that the server takes for the same: `name_key` in crates/wire/src/text.rs. */
const alike = (name: string) => name.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase()

/** Which version each of those that wait becomes, if its name is there already. */
function withVersions(going: readonly Going[], files: readonly FileView[]): readonly Going[] {
  if (going.every(({ state }) => state !== 'next')) return going
  const newest = new Map(files.map(({ name, versions }) => [alike(name), versions[0]?.version ?? 0]))
  return going.map((one) => {
    if (one.state !== 'next' && one.state !== 'going') return one
    const name = alike(one.name)
    const has = newest.get(name)
    newest.set(name, (has ?? 0) + 1)
    return one.state === 'next' && has !== undefined ? { ...one, version: has + 1 } : one
  })
}

const none: readonly FileView[] = []

/** The files on their way to some place, which goes on when the page is left. `takes` says what
    is asked of the server once it has the bytes of one. It is called when the page may be gone
    already, so it only uses what it is given and the store.

    ```tsx
    // New issue: into its draft, which then goes with the issue.
    const files = useSending(`draft-${id}`, ({ name, sha }) => { addToDraft(id, { name, sha }); return undefined })
    ``` */
export function useSending(place: string, takes: Takes, files: readonly FileView[] = none): Sending {
  const store = useStore()
  const all = onTheirWay(store)
  const going = useSyncExternalStore(all.subscribe, () => all.of(place))
  useEffect(() => all.shows(place), [all, place])
  const does = useMemo(() => ({ onStop: all.stop, onStopAll: () => { all.stopAll(place) }, onAgain: all.again, onTakeAway: all.takeAway }), [all, place])
  return {
    ...does,
    going: useMemo(() => withVersions(going, files), [going, files]),
    onAttach: (chosen) => { all.add(place, chosen, takes) },
  }
}

/** The files on their way to an issue. `files` are those that it has.

    ```tsx
    const sending = useIssueFiles(issue.id, issue.attachments)
    <DropFiles issue={issue.id} onAttach={sending.onAttach} off={off}>
      <Files {...sending} files={issue.attachments} fileHref={fileHref} off={off} />
    </DropFiles>
    ``` */
export function useIssueFiles(issue: string, files: readonly FileView[]): Sending {
  const takes = useCallback<Takes>(({ name, sha }) => ({ attach: { issue, name, sha } }), [issue])
  return useSending(issue, takes, files)
}
