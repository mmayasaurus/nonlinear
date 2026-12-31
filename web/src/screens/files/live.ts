import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { useSameIssue, useStore } from '../../store/hooks.tsx'
import type { FileView } from '../../wire/FileView.ts'
import type { Going } from '../usage-and-files.ts'
import { addressOf } from '../shell/screen.ts'
import { fileKey } from './kinds.ts'
import { onTheirWay, placeOfPage, type Goes } from './on-their-way.ts'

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

/** Which version each of those that wait becomes, if its name is there already. */
export function withVersions(going: readonly Going[], files: readonly FileView[]): readonly Going[] {
  if (going.every(({ state }) => state !== 'next')) return going
  /** The newest version of each file, by its number. Of one that is on its way, by its name. */
  const newest = new Map<number | string, number>(files.map(({ id, versions }) => [id, versions[0]?.version ?? 0]))
  return going.map((one) => {
    if (one.state !== 'next' && one.state !== 'going') return one
    const whose = fileKey(files, one.name, one.file)
    const has = newest.get(whose)
    newest.set(whose, (has ?? 0) + 1)
    return one.state === 'next' && has !== undefined ? { ...one, version: has + 1 } : one
  })
}

const none: readonly FileView[] = []
const everyOne = () => true

/** The files on their way to some place, which goes on when the page is left. `goes` says what is
    asked of the server once it has the bytes of one, and which page shows them. `takes` is called
    when the page may be gone already, so it only uses what it is given and the store. `files`:
    those that are there. `shows`: which ones the page shows, if not all.

    ```tsx
    // New issue: into its draft, which then goes with the issue.
    const files = useSending({ place: `draft-${id}`, address: '/new', takes: ({ name, sha }) => { addToDraft(id, { name, sha }); return undefined } })
    ``` */
export function useSending(goes: Goes, files: readonly FileView[] = none, shows: (one: Going) => boolean = everyOne): Sending {
  const { place } = goes
  const store = useStore()
  const its = onTheirWay(store)
  const going = useSyncExternalStore(its.subscribe, () => its.of(place))
  // Which ones those are can change with each new version, and nobody has left the page then.
  const latest = useRef(shows)
  useLayoutEffect(() => { latest.current = shows })
  // An issue that goes to another team is the same place, and nobody has left its page.
  const name = useSameIssue(place)
  const at = useRef(place)
  useLayoutEffect(() => { at.current = place })
  useEffect(() => its.shows(at.current, (one) => latest.current(one)), [its, name])
  const does = useMemo(() => ({ onStop: its.stop, onStopAll: () => { its.stopAll(place) }, onAgain: its.again, onTakeAway: its.takeAway }), [its, place])
  return {
    ...does,
    going: useMemo(() => withVersions(going, files).filter(shows), [going, files, shows]),
    onAttach: (chosen) => { its.add(chosen, goes, files) },
  }
}

/** Where a file goes that is put on an issue. */
export const toIssue = (issue: string): Goes => ({
  place: issue,
  address: addressOf('/issue/:issue', { issue }),
  takes: ({ name, sha, place }) => ({ attach: { issue: place, name, sha } }),
})

/** The files on their way to an issue. `files` are those that it has.

    ```tsx
    const sending = useIssueFiles(issue.id, issue.attachments)
    <DropFiles issue={issue.id} onAttach={sending.onAttach} off={off}>
      <Files {...sending} files={issue.attachments} fileHref={fileHref} off={off} />
    </DropFiles>
    ``` */
export function useIssueFiles(issue: string, files: readonly FileView[]): Sending {
  return useSending(toIssue(issue), files)
}

/** The same for one file of a page. */
export function usePageFileVersions(page: number, file: FileView): Sending {
  const files = useMemo(() => [file], [file])
  return useSending({
    place: placeOfPage(page),
    address: addressOf('/file/:file', { file: String(file.id) }),
    file: file.id,
    takes: ({ name, sha }) => ({ attach_to_page: { page, name, sha, file: file.id } }),
  }, files, useCallback((one: Going) => one.file === file.id, [file.id]))
}

/** The next versions of one file of an issue, by its number: another one there can have the same
    name. Also those that go to it by its name, from the page of the issue. */
export function useFileVersions(issue: string, file: number, files: readonly FileView[]): Sending {
  const shows = useCallback((one: Going) => fileKey(files, one.name, one.file) === file, [file, files])
  return useSending({
    place: issue,
    address: addressOf('/issue/:issue/file/:file', { issue, file: String(file) }),
    file,
    takes: ({ name: called, sha, place }) => ({ attach: { issue: place, name: called, sha, file } }),
  }, files, shows)
}
