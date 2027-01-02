import { useEffect, useMemo, useRef } from 'react'
import type { FilesHere, Landed } from '../../parts/page/files.tsx'
import { toast } from '../../parts/toast.tsx'
import { useNotNow, useStore } from '../../store/hooks.tsx'
import type { Store } from '../../store/store.ts'
import type { FileView } from '../../wire/FileView.ts'
import type { PageLine } from '../../wire/PageLine.ts'
import { mayAttach, pastedFiles, taken } from '../files/drop.tsx'
import { GoingFiles } from '../files/files.tsx'
import { fileKind, plainName, plainSize, typed } from '../files/kinds.ts'
import { useSending } from '../files/live.ts'
import { onTheirWay, placeOfPage, type Goes } from '../files/on-their-way.ts'
import { MOST_THUMB } from '../files/pictures.ts'
import { fileIcon } from '../files/said.tsx'
import { pageHref } from '../find/leads.ts'
import type { Going } from '../usage-and-files.ts'

/** Puts a file that has come into the text of its page. */
type Tell = (key: string, file: Landed) => boolean
/** Which pages are open for writing in this window. */
const open = new WeakMap<Store, Map<number, Tell>>()
const openIn = (store: Store) => {
  const there = open.get(store) ?? new Map<number, Tell>()
  open.set(store, there)
  return there
}

const landed = (id: number, name: string): Landed => ({ id, name: plainName(name), isPicture: fileKind(name) === 'picture' })

/** The page was left before the file came. So its line goes to the end of the text, and is there for
    whoever comes back. Says whether it is. */
async function atTheEnd(store: Store, page: number, { id, name, isPicture }: Landed) {
  const words = name.replace(/[\\[\]]/g, '\\$&')
  const text = `${isPicture ? '!' : ''}[${isPicture ? '' : words}](/file/${String(id)})\n`
  try {
    const { sha: from } = await store.call({ page: { page, version: null, section: null } })
    await store.send({ write_page: { page, text, from, start: null, section: null, append: true, take_out: false, beside: false, cuts: false } }).answer
    return true
  } catch {
    // What was refused is said by the window. The file is on the page either way.
    toast({ text: `“${name}” is attached but doesn’t appear on the page yet.`, note: `To show it, write ${isPicture ? '!' : ''}[${words}](/file/${String(id)}) on the page.`, wrong: true, stays: true })
    return false
  }
}

/** Not a new version of a file, which goes to the same page from the screen of that file. */
const isNew = ({ file }: Going) => file === undefined

const refuse = () => {
  toast({ text: 'The file wasn’t added', note: 'Files can’t be part of a suggestion yet. Switch to Editing to add one.', wrong: true })
}

/** The files of a page: what is there, and those on their way to it. `isSuggesting`: what is written
    is no part of the page, and a file would be. So none can be added then. */
export function usePageFiles(line: Pick<PageLine, 'id' | 'project'>, files: readonly FileView[], isSuggesting = false): FilesHere {
  const store = useStore()
  const off = useNotNow()
  const { id: page, project } = line
  const goes = useMemo((): Goes => ({
    place: placeOfPage(page),
    address: pageHref({ id: page, project }),
    takes: ({ name, sha }) => ({ attach_to_page: { page, name, sha } }),
    lands: ({ id, name }, key) => {
      const file = landed(id, name)
      if (openIn(store).get(page)?.(key, file) !== true) atTheEnd(store, page, file).catch(() => undefined)
    },
  }), [store, page, project])
  useEffect(() => {
    if (!isSuggesting) return
    // Somebody added it before they switched. So it is an edit of the page, as they meant it.
    const tell: Tell = (_, file) => {
      atTheEnd(store, page, file).then((isThere) => {
        if (isThere) toast({ text: `Added “${file.name}” to the page`, note: 'The upload began before you switched to Suggesting, so it isn’t part of your suggestion.', icon: 'check' })
      }, () => undefined)
      return true
    }
    const here = openIn(store)
    here.set(page, tell)
    return () => { if (here.get(page) === tell) here.delete(page) }
  }, [store, page, isSuggesting])
  const sending = useSending(goes, undefined, isNew)
  const isAway = off !== undefined
  /** What was loaded stays as long as the page is open: a new picture makes no other one flicker. */
  const loaded = useRef(new Map<string, Promise<string>>())
  useEffect(() => {
    const { current: all } = loaded
    return () => {
      for (const one of all.values()) one.then((address) => { URL.revokeObjectURL(address) }, () => undefined)
      all.clear()
    }
  }, [])
  const known = useMemo(() => new Map(files.map((file) => [file.id, file])), [files])
  // With another `load`, what couldn't be loaded while Nonlinear was away is asked for once more.
  const its = useMemo((): Pick<FilesHere, 'one' | 'load' | 'loadFar' | 'onLanded'> => ({
    one: (id) => {
      const file = known.get(id)
      const [newest] = file?.versions ?? []
      return file && newest && { name: file.name, sha: newest.sha, size: plainSize(newest.size), icon: fileIcon(file.name), isPicture: fileKind(file.name) === 'picture' && newest.size <= MOST_THUMB }
    },
    load: (id) => {
      const file = known.get(id)
      const [newest] = file?.versions ?? []
      if (!file || !newest || isAway) return Promise.reject(new Error('This picture is unavailable.'))
      const there = loaded.current.get(newest.sha)
      if (there) return there
      const address = store.fetchFile(newest.sha).then(({ blob }) => URL.createObjectURL(typed(blob, file.name)))
      loaded.current.set(newest.sha, address)
      address.catch(() => { loaded.current.delete(newest.sha) })
      return address
    },
    loadFar: (url) => store.call({ window: { far_picture: { url } } }),
    onLanded: (tell) => {
      openIn(store).set(page, tell)
      return () => { if (openIn(store).get(page) === tell) openIn(store).delete(page) }
    },
  }), [known, store, page, isAway])
  const { going } = sending
  if (isSuggesting) {
    const { one, load, loadFar } = its
    return {
      one, load, loadFar, refuse,
      attach: (from) => {
        if (from instanceof DataTransfer) {
          const { files: those, folders } = taken(from)
          if (those.length + folders === 0) return undefined
        }
        refuse()
        return []
      },
    }
  }
  return {
    ...its,
    attach: (from, isPasted = false) => {
      const { files: those, folders } = from instanceof DataTransfer ? taken(from) : { files: [...from], folders: 0 }
      if (those.length + folders === 0) return undefined
      if (!mayAttach(those, folders, off)) return []
      return onTheirWay(store).add(isPasted ? pastedFiles(those) : those, goes)
    },
    going: going.filter(({ state }) => state !== 'attached').map(({ key }) => key),
    show: (key) => <GoingFiles {...sending} going={going.filter((one) => one.key === key)} off={off} />,
  }
}
