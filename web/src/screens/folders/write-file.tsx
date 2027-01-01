import { useCallback, useRef, useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Words } from '../../parts/long-words.tsx'
import { useThrowAway } from '../../parts/thrown-away.ts'
import { Refused as CallRefused } from '../../store/carrier.ts'
import { useAnswer, useDrafts, useNotNow, useSend } from '../../store/hooks.tsx'
import type { DocsChange } from '../../wire/DocsChange.ts'
import { useDocsParts } from '../docs/use-docs-parts.ts'
import type { DocsPlace } from '../../wire/DocsPlace.ts'
import type { DocsRead } from '../../wire/DocsRead.ts'
import type { DocsRecovery } from '../../wire/DocsRecovery.ts'
import { About } from '../said/about.tsx'
import { useEditing } from '../docs/editing.ts'
import { PageFoot } from '../docs/page-foot.tsx'
import { Strip } from '../docs/panel.tsx'
import { CompareFile } from '../files/compare-file.tsx'
import { TextView } from '../files/views.tsx'
import { useSaidHere } from '../panes/said-here.ts'
import { useSending } from '../panes/sending.tsx'
import { AsNamed } from '../said/folder-name.tsx'
import { Refused } from '../said/refused.tsx'
import { useUndoing } from '../shell/undoing.tsx'
import { EditText } from './edit-text.tsx'
import { FileActions } from './file-actions.tsx'
import { FileFrame } from './file-frame.tsx'
import type { OutsideChange } from './made-of.ts'
import { WayBack } from './way-back.tsx'

interface Props {
  place: DocsPlace
  path: string
  name: string
  file: string
  edited?: ReactNode
  recovery: DocsRecovery | undefined
  changesHref: string
  links: [string, string][]
  hrefOf: (path: string) => string
  onOpenIn: () => void
  onSaved: () => void
}

const plainText = (text: string) => text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')

export function WriteFile({ place, path, name, file, edited, links, recovery, changesHref, hrefOf, onOpenIn, onSaved }: Props) {
  const { id, revision } = place
  const writing = useDrafts(`folder-${String(id)}`)
  const key = `file ${path}`
  const draft = writing.drafts[key]
  const state = writing.states[key]
  const discard = useThrowAway(writing)
  const off = useNotNow()
  const [plain, setPlain] = useState(false)
  const [compare, setCompare] = useState<string>()
  const [dismissed, dismiss] = useState<number>()
  const { send, isSaving, refused, changed } = useSend(useUndoing().sent)
  const original = draft?.from ?? file
  const base = plainText(original)
  const text = draft?.text ?? base
  const different = base !== plainText(file)
  const here = useRef<HTMLDivElement>(null)
  const note = edited !== undefined
  const edit = useEditing(here, text, text !== base || isSaving)
  const field = () => here.current?.querySelector<HTMLElement>('textarea, [contenteditable=true], input')
  const save = (from = base) => {
    send({ window: { write_docs_text: { id, revision, edit: { text: { path, base: from, text } } } } }, (saved) => {
      if (saved === undefined) return
      setCompare(undefined)
      writing.putAway(key, text)
      if (here.current) onSaved()
    })
  }
  const problem = refused ?? (state && 'says' in state ? state.says : undefined)
  const help = different ? 'This file has changed since you started editing. Compare both versions before saving.' : 'Save updates the file on your Mac. To restore an earlier version, open Changes by Nonlinear.'
  const draftState = state?.state === 'saving' ? 'Saving draft…' : state?.state === 'saved' ? 'Draft saved' : undefined
  const targets = new Map(links)
  return (
    <FileFrame name={name} edited={edited} isUnsaved={text !== base} isSaving={isSaving} onSave={save} onOpenIn={onOpenIn}
      off={off} toField={field} canUndo={!!draft && !isSaving} onUndo={() => { discard(key); changed() }}
      editing={note && edit.session ? (
        <PageFoot edit={edit}>
          {different ? <span>{help}</span> : <About what="Saving this note">{help}</About>}
          {problem ? <Refused what="Not saved yet.">{problem}</Refused> : isSaving ? 'Saving…' : text !== base ? 'Not saved yet' : 'Saved'}
          {draftState}
        </PageFoot>
      ) : undefined}
      actions={<>
        {different && <Button size="snug" onPress={() => { setCompare(plainText(file)) }}>Compare versions</Button>}
        {/\.(md|markdown|csv|tsv)$/i.test(name) && <Button size="snug" onPress={() => { setPlain(!plain) }}>{plain ? 'Show formatted' : 'Show as text'}</Button>}
        <FileActions {...{ place, path, file }} off={off ?? (draft || isSaving ? 'Save or undo your edits first' : undefined)} />
      </>}
      foot={help}
      footRight={draftState}
    >
      {problem && !edit.session && <div className="file-refused"><Refused>{problem}</Refused></div>}
      {recovery && recovery.change !== dismissed && !draft && (
        <Strip lead={<Icon name="same" size={20} />} acts={<>
          {recovery.draft !== null && <Button look="text" off={off} onPress={() => {
            if (recovery.draft !== null) writing.write(key, plainText(recovery.draft), original)
          }}>Restore as draft</Button>}
          <Button look="text" href={changesHref}>View changes</Button>
          <Button look="quiet" onPress={() => { dismiss(recovery.change) }}>Dismiss</Button>
        </>}>
          {recovery.through_old_file ? 'The previous copy of this file has changed since Nonlinear saved it.' : 'Some lines recently saved in Nonlinear are missing from this file.'}
        </Strip>
      )}
      <div className="file-view" ref={here}>
        <div className="file-edit" onFocus={(event) => {
          if (note && event.target.matches('textarea, [contenteditable=true]')) edit.begin()
        }}>
          <EditText {...{ name, text, plain }} file={base} pages={(title) => {
            const target = targets.get(title)
            return target && hrefOf(target)
          }} onText={(value, held) => {
            if (note) edit.typed(value, held)
            changed()
            writing.write(key, value, held === undefined || held === base ? original : held)
          }} />
        </div>
        {compare !== undefined && draft && <CompareFile draft={text} current={compare} label="File on disk"
          off={off} isSaving={isSaving} problem={refused} onClose={() => { setCompare(undefined) }} onSave={() => { save(compare) }} />}
      </div>
    </FileFrame>
  )
}

export interface LastText {
  revision: number
  raw: string
  since?: number
}

/** Never turn a failed read into permission to replace a file. Even if
    the old name comes back while this view is open, creation must fail. */
export function MissingText({ place: { id, revision }, path, name, last, onSaved }: Pick<Props, 'place' | 'path' | 'name' | 'onSaved'> & { last: LastText | undefined }) {
  const writing = useDrafts(`folder-${String(id)}`)
  const key = `file ${path}`
  const draft = writing.drafts[key]
  const off = useNotNow()
  const { send, refused, isSaving } = useSend(useUndoing().sent)
  const recent = last?.revision === revision ? last : undefined
  const base = draft?.from ?? recent?.raw
  if (base === undefined) return null
  const text = draft?.text ?? plainText(base)
  return <>
    <h2><Words>{name}</Words></h2>
    <p>{draft ? 'Your draft is still here.' : 'This is the last version you viewed.'} {recent?.since && <>Unavailable since <When at={recent.since} form="at" />. </>}You can recreate the file if nothing else uses that name.</p>
    <Button off={off} isPending={isSaving} onPress={() => {
      send({ window: { write_docs_text: { id, revision, edit: { recreate: { path, base, text } } } } }, (saved) => {
        if (saved === undefined) return
        if (draft) writing.putAway(key, text)
        onSaved()
      })
    }}>Recreate missing file</Button>
    {refused && <Refused>{refused}</Refused>}
    <TextView text={text} name={draft ? 'Your draft' : 'Last version viewed'} />
  </>
}

interface ChangeProps {
  preview?: number | null
  place: DocsPlace
  hrefOf: (path: string) => string
  readFile: (path: string) => Promise<DocsRead>
}

export function FolderChanges({ place, hrefOf, readFile, preview: first = null }: ChangeProps) {
  const { id, revision } = place
  const [show, choose] = useState<'before' | 'after' | 'outside'>('before')
  const [preview, setPreview] = useState<number | null>(first)
  const off = useNotNow() ?? (place.write ? undefined : 'Choose Read and write in Folder settings first.')
  const tell = useSaidHere()
  const [count, request] = useState(100)
  const list = useDocsParts<DocsChange>(String(id), count,
    (before, limit) => ({ window: { docs_changes: { id, ...(before !== null && { before }), limit, change: null } } }),
    { parts: ['pages', 'trash'] })
  const load = useCallback(() => { request(list.lines.length + 100) }, [list.lines.length])
  const { answer, problem: previewProblem } = useAnswer(preview === null ? undefined : { window: { docs_changes: { id, change: preview } } }, { parts: ['pages', 'trash'] })
  const problem = preview === null ? list.problem : previewProblem
  const changes = list.total === undefined ? undefined : list.lines.map<OutsideChange>(({ id, path, at, restored, confirmed, action, by }) => ({
    id, name: typeof action === 'object' ? action.rename.to : path, path, at, by,
    kind: /\.(md|markdown)$/i.test(path) ? 'note' : /\.(csv|tsv)$/i.test(path) ? 'table' : 'text',
    did: !confirmed ? 'unconfirmed' : action === 'create' ? 'made' : action === 'trash' ? 'trashed'
      : typeof action === 'object' ? { named: path } : restored ? 'put_back' : 'edited',
  }))
  const old = answer?.find((one) => one.id === preview)
  const side = old?.action === 'create' ? 'after' : show
  const version = old?.[side]
  const label = side === 'outside' ? 'Other program’s version' : side === 'after' ? 'Edited version' : 'Previous version'
  const current = old && typeof old.action === 'object' ? old.action.rename.to : old?.path
  return (
    <>
      {problem && <Refused what="Couldn’t load changes.">{problem}</Refused>}
      {preview !== null ? (
        <section className="file-frame">
          <div className="file-frame-head">
            <Button size="snug" onPress={() => { setPreview(null) }}>Back to changes</Button>
            {old && <>
              <h2><Words>{old.path}</Words></h2>
              {old.action === 'edit' && <>
                {side !== 'before' && <Button size="snug" onPress={() => { choose('before') }}>Show previous version</Button>}
                {side !== 'after' && <Button size="snug" onPress={() => { choose('after') }}>Show edited version</Button>}
                {old.outside !== null && side !== 'outside' && <Button size="snug" onPress={() => { choose('outside') }}>Show other program’s version</Button>}
              </>}
              {current && old.action !== 'trash' && <Button size="snug" href={hrefOf(current)}>Open current file</Button>}
            </>}
          </div>
          {old?.oversized_copy && <p>This copy is over 1 MB, so Nonlinear can’t preview it. In Finder, press ⇧⌘. to show hidden files. Look for this copy beside the original file.<br /><AsNamed>{old.oversized_copy}</AsNamed></p>}
          {old?.action === 'edit' && version != null && (
            <Review key={String(old.id) + side} {...{ place, readFile, off, side, label, version }} path={old.path} change={old.id} back={() => { setPreview(null) }} />
          )}
          {version != null ? <div className="file-view"><TextView text={version} name={label} /></div>
            : answer && <p className="docs-waits">This version isn’t available. Check the folder settings.</p>}
        </section>
      ) : (
        <WayBack single changes={changes} total={list.total} load={load} off={off} onLookAt={(id) => { choose('before'); setPreview(id) }} onPutBack={([change]) => {
          if (change === undefined) return Promise.reject(new Error('Select one version to restore.'))
          return tell({ window: { write_docs_text: { id, revision, edit: { restore: { change } } } } }).then(() => undefined)
        }} />
      )}
    </>
  )
}

/** Quick restore refuses to overwrite subsequent work. Here the owner sees
    both texts. An edit after that comparison requires a fresh look. */
function Review({ place: { id, revision }, change, side, label, version, path, readFile, off, back }: Omit<ChangeProps, 'hrefOf'> & {
  change: number
  side: 'before' | 'after' | 'outside'
  label: string
  version: string
  path: string
  off: string | undefined
  back: () => void
}) {
  const [current, compare] = useState<string | null>()
  const load = useSending()
  const { problem, isSending } = load.stateOf('current')
  const { send, refused, isSaving, changed } = useSend(useUndoing().sent)
  const restore = () => {
    if (current === undefined) return
    send({ window: { write_docs_text: { id, revision, edit: { restore_over: { change, current, version: side === 'outside' ? { outside: version } : side } } } } }, (saved) => {
      if (saved !== undefined) back()
    })
  }
  return <>
    <div className="file-frame-head">
      <Button size="snug" isPending={isSending} onPress={() => {
        load.send('current', () => readFile(path).then((answer) => {
          if (typeof answer !== 'object' || !('file' in answer) || answer.file.text === null) {
            throw new Error('Couldn’t compare this file. Check it in Finder and try again.')
          }
          changed()
          compare(answer.file.text)
        }, (error: unknown) => {
          if (!(error instanceof CallRefused) || error.status !== 400) throw error
          compare(null)
        }))
      }}>Compare with current file</Button>
      {problem && <Refused>{problem}</Refused>}
      {current === null && <>
        <span>Couldn’t open the file. If it’s missing, you can recreate it from this version.</span>
        <Button size="snug" off={off} isPending={isSaving} onPress={restore}>Recreate missing file</Button>
        {refused && <Refused>{refused}</Refused>}
      </>}
    </div>
    {current != null && (
      <CompareFile restore={label} draft={version} current={current} label="File on disk" {...{ off, isSaving }} problem={refused}
        onClose={() => { compare(undefined) }} onSave={restore} />
    )}
  </>
}
