import type { CodeChange } from '../../wire/CodeChange.ts'

// The changed files, as the Code tab lists them.

const slash = (path: string) => path.lastIndexOf('/')
export const nameOf = (path: string) => path.slice(slash(path) + 1)
export const placeOf = (path: string) => path.slice(0, Math.max(0, slash(path)))
/** It may hold passwords, so the server says only its name. */
export const isHidden = (file: CodeChange) => file.how === null

/** Folder by folder, those at the top first and those that may hold passwords last. */
export function inOrder(files: readonly CodeChange[]): CodeChange[] {
  const places = new Map<string, CodeChange[]>([['', []]])
  const hidden = files.filter(isHidden)
  for (const file of files) {
    if (isHidden(file)) continue
    const place = placeOf(file.path)
    const there = places.get(place)
    if (there) there.push(file)
    else places.set(place, [file])
  }
  return [...[...places.values()].flat(), ...hidden]
}

/** The one that was written last. A file that is gone has no time. */
export function newest(files: readonly CodeChange[]): CodeChange | undefined {
  return files.reduce<CodeChange | undefined>((last, file) => (file.at !== null && file.at > (last?.at ?? 0) ? file : last), undefined) ?? first(files)
}

/** What opens before somebody chose a file: the first one that can be read. */
export const first = (files: readonly CodeChange[]) => files.find((file) => !isHidden(file)) ?? files[0]
