import { useState } from 'react'
import { useNotNow, useStore } from '../../store/hooks.tsx'
import type { AnswerTo } from '../../store/calls.ts'
import type { Op } from '../../wire/Op.ts'
import type { FileView } from '../../wire/FileView.ts'
import type { VersionView } from '../../wire/VersionView.ts'
import { canvasHref } from '../../screens/canvas/called.ts'
import { asPicture } from '../../screens/canvas/picture/kind.ts'
import { copyLater } from '../../screens/copying.ts'
import { isDamaged } from '../../screens/files/content.ts'
import { fileKind, opensOnMac } from '../../screens/files/kinds.ts'
import { useGo } from '../../screens/shell/router.tsx'
import { useUndoing } from '../../screens/shell/undoing.tsx'
import { MenuItem, MenuRule } from '../menu.tsx'
import { toast } from '../toast.tsx'
import { Destinations } from './actions.tsx'

const wrong = (text: string) => (why: unknown) => {
  toast({ text, note: why instanceof Error ? why.message : String(why), wrong: true })
}

/** Something that only the Mac can do. While it is at it, another press asks for nothing: a second
    dialog would open. What becomes of it is said at the edge, also when the page has gone. */
function useAskMac(onDamage: (message: string) => void) {
  const store = useStore()
  const [asked] = useState(() => new Set<string>())
  return <O extends Op>(name: string, op: O, failed: string, then: (answer: AnswerTo<O>) => void = () => undefined) => {
    if (asked.has(name)) return
    asked.add(name)
    store.call(op).then(then, (why: unknown) => {
      // Files without a preview are first checked when the Mac is asked for a copy.
      if (isDamaged(why)) onDamage(why.message)
      wrong(failed)(why)
    }).finally(() => { asked.delete(name) }).catch(() => undefined)
  }
}

export function useFileActions(name: string, id: number, version: number, damaged = false, onDamage: (message: string) => void = () => undefined) {
  const ask = useAskMac(onDamage)
  const copy = { id, version, ...(damaged && { as_it_is: true }) }
  return {
    onSave: () => {
      ask('save', { window: { save_as: copy } }, `“${name}” wasn’t saved.`, (at) => {
        // Nothing, if the dialog was closed.
        if (at !== null) toast({ text: `“${name}” is saved.`, note: at })
      })
    },
    onOpen: () => { ask('open', { window: { open_file: { id, version } } }, `“${name}” wasn’t opened.`) },
    onShowInFinder: () => { ask('show', { window: { show_in_finder: copy } }, `“${name}” can’t be shown in Finder.`) },
  }
}

interface Props {
  file: FileView
  shown: VersionView
  href: string
  changes: readonly string[]
  damaged?: boolean
}

/** Ask only for the version whose name was on the menu. */
export function FileLines({ file: { name, id }, shown: { version, sha }, href, changes, damaged }: Props) {
  const { onOpen, onSave, onShowInFinder } = useFileActions(name, id, version, damaged)
  const off = useNotNow()
  const store = useStore()
  const go = useGo()
  const undoing = useUndoing()
  const [issue] = changes
  const add = async () => {
    if (!issue) return
    const data = store.whichData()
    const picture = await asPicture((await store.fetchFile(sha)).blob)
    if (!picture.type) throw new Error('Choose a picture file.')
    const image = new Image()
    const url = URL.createObjectURL(picture)
    try {
      image.src = url
      await image.decode()
    } finally {
      URL.revokeObjectURL(url)
    }
    if (data !== store.whichData()) return
    // A picture with the same name replaces one on an existing canvas.
    const canvas = await store.send({ canvas_new: { of: { issue }, title: name } }).answer
    if (data !== store.whichData()) return
    const { answer } = store.send({ canvas_picture: { canvas, name, sha, size: [image.naturalWidth || 300, image.naturalHeight || 200], seen: null, note: null, say: '' } }, (drawn) => {
      if (drawn) undoing.noted([drawn.event], [store.calledNow(issue)])
    })
    undoing.sent(answer)
    await answer
    if (data === store.whichData()) go.to(canvasHref(canvas))
  }
  const useFile = damaged ? 'This file is damaged' : off
  return <>
    <Destinations href={href} />
    <MenuRule />
    <MenuItem icon="file" off={useFile} {...(opensOnMac(name) ? { onAction: onOpen } : { href })}>Open</MenuItem>
    <MenuItem icon="away" off={off} onAction={onSave}>{damaged ? 'Save as it is…' : 'Save as…'}</MenuItem>
    <MenuItem icon="folder" off={off} onAction={onShowInFinder}>Show in Finder</MenuItem>
    {issue && <MenuItem icon="shape" off={useFile ?? (fileKind(name) === 'picture' ? undefined : 'Choose a picture')} onAction={() => { add().catch(wrong('The picture wasn’t added.')) }}>Put on a new canvas</MenuItem>}
    <MenuItem icon="link" onAction={() => { copyLater('the link to this version', Promise.resolve(`${href}?version=${String(version)}`)) }}>Copy link to this version</MenuItem>
    <MenuRule />
    <MenuItem icon="trash" off={off} onAction={() => {
      undoing.sent(store.send({ owner: { trash: [{ kind: 'file', id: String(id) }] } }, (events) => {
        undoing.changed(`“${name}” is in Trash.`, events ?? [], [...changes])
      }).answer)
    }}>Move to Trash</MenuItem>
  </>
}
