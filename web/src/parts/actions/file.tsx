import { Refused } from '../../store/carrier.ts'
import type { Store } from '../../store/store.ts'
import { useAnswer, useNotNow, useStore } from '../../store/hooks.tsx'
import type { AnswerTo } from '../../store/calls.ts'
import type { Op } from '../../wire/Op.ts'
import type { Drawn } from '../../wire/Drawn.ts'
import type { FileView } from '../../wire/FileView.ts'
import type { VersionView } from '../../wire/VersionView.ts'
import { canvasHref } from '../../screens/canvas/called.ts'
import { asPicture } from '../../screens/canvas/picture/kind.ts'
import { copyLater } from '../../screens/copying.ts'
import { splitAddress } from '../../screens/command/lately.ts'
import { isDamaged } from '../../screens/files/content.ts'
import { endingOf, opensOnMac } from '../../screens/files/kinds.ts'
import { entryNow, useGo } from '../../screens/shell/router.tsx'
import { useUndoing } from '../../screens/shell/undoing.tsx'
import { MenuItem, MenuRule } from './offer.tsx'
import { toast } from '../toast.tsx'
import { Destinations, WithDestinations } from './actions.tsx'

const wrong = (text: string) => (why: unknown) => {
  toast({ text, note: why instanceof Error ? why.message : String(why), wrong: true })
}

// A menu can close and reopen before the first answer comes.
const pending = new WeakMap<Store, Set<string>>()
function requests(store: Store) {
  const all = pending.get(store) ?? new Set<string>()
  pending.set(store, all)
  return all
}

/** Something that only the Mac can do. While it is at it, another press asks for nothing: a second
    dialog would open. What becomes of it is said at the edge, also when the page has gone. */
function useAskMac(onDamage: (message: string) => void) {
  const store = useStore()
  const asked = requests(store)
  return <O extends Op>(name: string, op: O, failed: string, then: (answer: AnswerTo<O>) => void = () => undefined) => {
    const key = name + JSON.stringify(op)
    if (asked.has(key)) return
    asked.add(key)
    store.call(op).then(then, (why: unknown) => {
      // Files without a preview are first checked when the Mac is asked for a copy.
      if (isDamaged(why)) onDamage(why.message)
      wrong(failed)(why)
    }).finally(() => { asked.delete(key) }).catch(() => undefined)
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
  file: Pick<FileView, 'id' | 'name'>
  shown: Pick<VersionView, 'version' | 'sha'>
  href: string
  changes: readonly string[]
  actions?: ReturnType<typeof useFileActions>
  damaged?: boolean
}

/** A search result names a version. Look up its file only while offering its actions. */
export function FoundFileLines({ id, version, href }: { id: number; version: number; href: string }) {
  const { answer } = useAnswer({ file: { id, version } }, { parts: ['pages', 'trash'] })
  if (!answer) return <Destinations href={href} />
  return <FileLines file={{ id, name: answer.name }} shown={answer} href={href} changes={answer.issue ? [answer.issue] : []} />
}

/** Ask only for the version whose name was on the menu. */
export function FileLines(props: Props) {
  return props.actions ? <Lines {...props} page actions={props.actions} /> : <FromList {...props} />
}

function FromList(props: Props) {
  const actions = useFileActions(props.file.name, props.file.id, props.shown.version, props.damaged)
  return <Lines {...props} page={false} actions={actions} />
}

function Lines({ file: { name, id }, shown: { version, sha }, href, changes, damaged, actions, page }: Props & { page: boolean; actions: ReturnType<typeof useFileActions> }) {
  const { onOpen, onSave, onShowInFinder } = actions
  const off = useNotNow()
  const store = useStore()
  const go = useGo()
  const undoing = useUndoing()
  const [issue] = changes
  const add = async () => {
    if (!issue) return
    const from = entryNow()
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
    const created = (drawn: Drawn | undefined) => {
      if (!drawn?.created || data !== store.whichData()) return
      const [canvas, event] = drawn.created
      undoing.noted([event], [store.calledNow(issue)])
      if (entryNow() === from) go.to(canvasHref(canvas))
    }
    const { answer } = store.send({ canvas_picture: {
      canvas: { issue: store.calledNow(issue) }, name, sha,
      size: [image.naturalWidth || 300, image.naturalHeight || 200], seen: null, note: null, say: '',
    } }, created)
    undoing.sent(answer)
    await answer.catch((why: unknown) => {
      if (!(why instanceof Refused)) throw why // NotSaved reports refusals.
    })
  }
  const onCanvas = () => {
    const asked = requests(store)
    const key = `canvas ${String(id)} ${String(version)}`
    if (asked.has(key)) return
    asked.add(key)
    add().catch(wrong('The picture wasn’t added.')).finally(() => { asked.delete(key) })
  }
  const allowed = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(endingOf(name))
  const useFile = damaged ? 'This file is damaged' : off
  return <WithDestinations page={page} href={href}>
    <MenuItem icon="file" {...(opensOnMac(name) ? { off: useFile, onAction: onOpen } : { href })}>Open</MenuItem>
    <MenuItem icon="away" off={off} onAction={onSave}>{damaged ? 'Save as it is…' : 'Save as…'}</MenuItem>
    <MenuItem icon="folder" off={off} onAction={onShowInFinder}>Show in Finder</MenuItem>
    {issue && <MenuItem icon="shape" off={useFile ?? (allowed ? undefined : 'Choose a PNG, JPEG, GIF, WebP, or SVG file')} onAction={onCanvas}>Create canvas from image</MenuItem>}
    <MenuItem icon="link" onAction={() => { copyLater('the link to this version', Promise.resolve(`${splitAddress(href).path}?version=${String(version)}`)) }}>Copy link to this version</MenuItem>
    <MenuRule />
    <MenuItem icon="trash" off={off} onAction={() => {
      undoing.sent(store.send({ owner: { trash: [{ kind: 'file', id: String(id) }] } }, (events) => {
        undoing.changed(`“${name}” is in Trash.`, events ?? [], [...changes])
      }).answer)
    }}>Move to Trash</MenuItem>
  </WithDestinations>
}
