import { useEffect, useEffectEvent, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react'
import { diffArrays } from 'diff'
import { useClock, When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { restKeys, useGoesAway } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { Ask } from '../../parts/popup.tsx'
import { toast } from '../../parts/toast.tsx'
import { useNotNow, useSend, useStore } from '../../store/hooks.tsx'
import type { Store } from '../../store/store.ts'
import type { CodeBuffer } from '../../wire/CodeBuffer.ts'
import type { CodeDraft } from '../../wire/CodeDraft.ts'
import type { CodeEdit } from '../../wire/CodeEdit.ts'
import type { CodeLook } from '../../wire/CodeLook.ts'
import { copyLater } from '../copying.ts'
import { noteCodeSave } from '../shell/undoing.tsx'
import { AsNamed, FolderPath } from '../said/folder-name.tsx'
import { asOneLine } from '../said/folders.ts'
import { Both, chosen, type Choices } from './Both.tsx'
import { Changes, type Side } from './changes.tsx'
import { linesOf } from './compare.ts'
import { interrupted, message, type Drafts, type useCodeDrafts } from './drafts.ts'
import { openText, type TextEditor } from './editor.ts'
import './editor.css'

export interface Writing {
  key: string
  folder: string
  path: string
  line?: number | undefined
  draft?: CodeDraft | undefined
}

function version(store: Store, sha: string) {
  return store.fetchFile(sha).then(({ blob, isWhole }) => {
    if (!isWhole) throw new Error('Couldn’t read the whole version. Try again.')
    return blob.arrayBuffer()
  }).then((bytes) => new TextDecoder('utf-8', { ignoreBOM: true, fatal: true }).decode(bytes))
}

// Count only lines introduced by the save which have since disappeared.
function gone(before: string, after: string, disk: string) {
  const added = diffArrays(linesOf(before), linesOf(after), { timeout: 150 })
  const later = diffArrays(linesOf(after), linesOf(disk), { timeout: 150 })
  if (!added || !later) return false
  const newLines = added.flatMap((part) => part.removed ? [] : part.value.map(() => part.added))
  let i = 0
  return later.some((part) => !part.added && part.value.some(() => newLines[i++] && part.removed))
}

interface Review {
  title: string
  before: string
  after: string
  use: string
  act: string
}

type Discard = ReturnType<typeof useCodeDrafts>['discard']

export function OpenIn({ id, folder, path = null }: { id: string; folder: string; path?: string | null }) {
  const off = useNotNow()
  const { send, isSaving, refused } = useSend()
  return (
    <>
      {refused !== undefined && <span role="alert">{refused}</span>}
      <Button size="snug" off={off} isPending={isSaving} onPress={() => { send({ window: { open_tool: { id, folder, path } } }) }}>{path ? 'Open in another app' : 'Open in…'}</Button>
    </>
  )
}

export function RecoveryActions({ draft, book, discard, close }: {
  draft: CodeDraft
  book: Drafts
  discard: Discard
  close: () => void
}) {
  const anchor = useRef<HTMLButtonElement>(null)
  const [asking, ask] = useState(false)
  const off = useNotNow()
  const cancel = () => { ask(false) }
  const copy = book.copyOf(draft)
  return <>
    <Button size="snug" look="quiet" onPress={() => { copyLater('the draft', Promise.resolve(draft.edit.to)) }}>Copy draft</Button>
    <Button size="snug" look="quiet" onPress={() => { copyLater('the version before', Promise.resolve(draft.edit.from)) }}>Copy the version before</Button>
    {copy && <div className="code-copy-path">Check the other file here.<FolderPath>{copy}</FolderPath></div>}
    {book.canDiscard(draft) && <>
      <Button size="snug" look="quiet" icon="trash" ref={anchor} off={off} onPress={() => { ask(true) }}>Discard draft…</Button>
      <Ask anchor={anchor} isOpen={asking} onClose={cancel} title="Discard this recovery draft?" about={asOneLine(draft.path)}
        answers={<>
          <Button look="primary" off={off} onPress={() => {
            cancel()
            discard({ id: draft.key, name: asOneLine(draft.path) })
            close()
          }}>Discard draft</Button>
          <Button onPress={cancel}>Keep draft</Button>
        </>}>
        When Undo disappears, this draft and the version before it will be gone for good. The file on disk won’t change. Copy anything you need first.
      </Ask>
    </>}
  </>
}

export function Editor({ id, writing, book, discard, look, merged, close, saveRef }: {
  id: string
  writing: Writing
  book: Drafts
  discard: Discard
  look: CodeLook | undefined
  merged: number | undefined
  close: () => void
  saveRef: Ref<() => void>
}) {
  const { key, folder, path, line, draft } = writing
  // Keep the recovered pair intact. Further edits belong to a new draft.
  const [recovering, recover] = useState(!!draft?.interrupted)
  const [open] = useState(() => draft?.interrupted ? book.open(key, null) : book.open(draft?.key ?? key, draft?.revision ?? null))
  const store = useStore()
  const off = useNotNow()
  const section = useGoesAway<HTMLElement>()
  const stay = () => { section.current?.focus({ preventScroll: true }) }
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<TextEditor | undefined>(undefined)
  const [edit, showEdit] = useState(draft?.edit)
  const current = useRef(edit)
  const restoreOnOpen = useRef<string | undefined>(undefined)
  const place = useRef(draft?.place ?? 0)
  const request = useRef(0)
  const readingVersion = useRef(0)
  const saving = useRef(false)
  const lookAfterSave = useRef(false)
  const [busy, setBusy] = useState(false)
  const [buffer, showBuffer] = useState<CodeBuffer>()
  const [problem, tell] = useState<string>()
  const [saved, saySaved] = useState(false)
  const [large, allow] = useState(false)
  const [conflict, compare] = useState<CodeBuffer>()
  const [choices, choose] = useState<Choices>({})
  const [joined, remember] = useState<Review>()
  const [review, inspect] = useState<Review>()
  const [versions, list] = useState<{ shown: CodeBuffer['versions']; count: number; first: number }>()
  const [loading, loadingMore] = useState(false)
  const olderRequest = useRef(0)
  const [side, setSide] = useState<Side>('two')
  const [missing, setMissing] = useState<{ edit: CodeEdit; disk: string; version: string }>()
  const [left, leave] = useState<string>()
  const [retry, again] = useState(0)
  const dirty = edit && edit.from !== edit.to
  const readOnly = !buffer || !!buffer.read_only
  const start = edit?.from
  const over = useMemo(() => start !== undefined && new Blob([start]).size > 1024 * 1024, [start])
  const enabled = !!edit && (large || !over)

  const keep = (next: CodeEdit, at: number) => {
    current.current = next
    place.current = at
    showEdit(next)
    book.write(open, next.to === next.from ? null : {
      key: open.key, revision: crypto.randomUUID(), folder, path, edit: next, place: at, interrupted: false,
    })
  }
  const typed = useEffectEvent((text: string, at: number) => {
    const was = current.current
    if (!was) return
    keep({ ...was, to: text }, at)
    saySaved(false)
    remember(undefined)
    compare(undefined)
  })
  const initiallyReadOnly = useEffectEvent(() => readOnly)
  useEffect(() => {
    const now = current.current
    if (!enabled || !host.current || !now) return
    const editor = openText(host.current, path, now.to, line, place.current, initiallyReadOnly(), typed, tell)
    view.current = editor
    if (restoreOnOpen.current !== undefined) {
      editor.show(restoreOnOpen.current, true)
      restoreOnOpen.current = undefined
    }
    return () => { editor.close(); view.current = undefined }
  }, [enabled, path, line])
  useEffect(() => { view.current?.readOnly(readOnly) }, [readOnly])
  useEffect(() => () => { request.current++; readingVersion.current++; olderRequest.current++; book.flush(open.key) }, [book, open])

  const resolve = (answer: CodeBuffer) => {
    if (section.current?.contains(document.activeElement)) {
      restKeys()
      stay()
    }
    compare(answer)
    choose({})
  }

  // A look can arrive after more typing, or after a later save. Only a
  // result for the very same text may change the editor or its undo stack.
  const receive = (answer: CodeBuffer, sent: CodeEdit | undefined, wrote: boolean) => {
    const now = current.current
    if (now !== sent) {
      if (wrote && sent && now && !answer.places.length) keep({ ...now, from: sent.to }, place.current)
      if (wrote || now?.from !== answer.text) again((n) => n + 1)
      return
    }
    tell(undefined)
    showBuffer(answer)
    // A hard link has no contents we can safely read. Keep any local text intact.
    if (answer.read_only && !answer.text) return
    if (answer.places.length) {
      if (conflict?.text !== answer.text) resolve(answer)
      return
    }
    if (conflict && section.current?.contains(document.activeElement)) {
      restKeys()
      stay()
    }
    compare(undefined)
    const text = wrote || (sent && sent.from !== sent.to) ? answer.tail : answer.text
    if (sent && sent.to !== text && sent.to !== sent.from) {
      remember({ title: 'Changes joined', before: sent.to, after: text, use: sent.to, act: 'Take out their changes' })
    }
    if (wrote) saySaved(true)
    else if (now && now.from !== answer.text) saySaved(false)
    if (now?.to === text && now.from === answer.text && !wrote) return
    view.current?.show(text, false)
    keep({ stamp: answer.stamp, from: answer.text, to: text }, place.current)
  }
  const refreshDrafts = (answer: CodeBuffer) => {
    if (answer.late.length || book.list().some((item) => item.interrupted)) book.load()
  }
  const read = useEffectEvent(() => {
    if (saving.current) {
      lookAfterSave.current = true
      return
    }
    // A proposed restoration stays a preview until the owner chooses.
    if (conflict && !dirty) return
    const ticket = ++request.current
    const sent = current.current
    void store.call({ window: { code_open: { id, folder, path, older: null, edit: sent && sent.from !== sent.to ? sent : null } } }).then((answer) => {
      if (ticket !== request.current) return
      refreshDrafts(answer)
      if (sent && sent.stamp !== answer.stamp) {
        tell('The branch or work folder changed. Switch back to save here, or copy your changes.')
        return
      }
      receive(answer, sent, false)
    }, (why: unknown) => { if (ticket === request.current) tell(message(why)) })
  })
  useEffect(() => { if (!recovering) read() }, [look, retry, off, recovering])

  const selected = conflict && chosen(conflict, choices)
  const canSave = (dirty || !!conflict) && enabled && !readOnly && !review && !versions && (!conflict || selected !== undefined)
  const save = () => {
    if (!canSave || saving.current || off || !current.current) return
    let sent = current.current
    if (conflict && selected !== undefined) {
      sent = { stamp: conflict.stamp, from: conflict.text, to: selected }
      // First map undo over the other writer’s uncontroversial lines.
      // Only the choices at overlaps belong to our own edit.
      const ours = conflict.places.map((part) => part.above + part.yours).join('') + conflict.tail
      if (dirty) view.current?.show(ours, false)
      view.current?.show(selected, true)
      keep(sent, place.current)
      compare(undefined)
    }
    const ticket = ++request.current
    saving.current = true
    lookAfterSave.current = false
    setBusy(true)
    const reply = book.save(open, folder, path, sent, () => ticket === request.current)
    noteCodeSave(reply, store.whichData())
    void reply.then((answer) => {
      if (ticket !== request.current) return
      saving.current = false
      setBusy(false)
      refreshDrafts(answer)
      receive(answer, sent, true)
      if (lookAfterSave.current) again((n) => n + 1)
    }, (why: unknown) => {
      if (ticket !== request.current) return
      saving.current = false
      setBusy(false)
      book.load()
      tell(message(why))
    })
  }
  useImperativeHandle(saveRef, () => save)

  const last = buffer?.versions[0]
  const after = last?.after
  const before = last?.before
  const disk = buffer?.text
  const stamp = buffer?.stamp
  const recent = useClock((now) => !!last && now - last.at <= 30 * 60_000)
  useEffect(() => {
    if (!recent || !after || !before || disk === undefined || !stamp || after === left) return
    let active = true
    void Promise.all([version(store, before), version(store, after)]).then(([from, to]) => {
      if (active) setMissing(gone(from, to, disk) ? { edit: { stamp, from, to }, disk, version: after } : undefined)
    }, (why: unknown) => { if (active) tell(message(why)) })
    return () => { active = false }
  }, [store, disk, stamp, recent, after, before, left])

  const back = () => {
    stay()
    readingVersion.current++
    olderRequest.current++
    loadingMore(false)
    inspect(undefined)
    list(undefined)
    compare(undefined)
    requestAnimationFrame(() => { view.current?.focus() })
  }
  const bring = (restore: CodeEdit) => {
    if (current.current !== edit || saving.current) return
    const ticket = ++request.current
    void store.call({ window: { code_open: { id, folder, path, older: null, edit: restore } } }).then((answer) => {
      if (ticket !== request.current || current.current !== edit) return
      if (answer.read_only) {
        showBuffer(answer)
      } else if (answer.places.length) {
        resolve(answer)
      } else {
        view.current?.show(answer.tail, true)
        view.current?.focus()
      }
    }, (why: unknown) => { if (ticket === request.current) tell(message(why)) })
  }
  const earlier = (sha: string) => {
    if (!edit) return
    const ticket = ++readingVersion.current
    void version(store, sha).then((before) => {
      if (ticket !== readingVersion.current || current.current?.to !== edit.to) return
      stay()
      inspect({ title: 'Earlier version and your text', before, after: edit.to, use: before, act: 'Put this version back' })
    }, (why: unknown) => { if (ticket === readingVersion.current) tell(message(why)) })
  }
  const more = () => {
    const older = versions?.shown.at(-1)?.event
    if (!versions || !older || loading) return
    const ticket = ++olderRequest.current
    loadingMore(true)
    void store.call({ window: { code_open: { id, folder, path, older, edit: null } } }).then((answer) => {
      if (ticket !== olderRequest.current) return
      loadingMore(false)
      if (answer.stamp !== stamp) {
        tell('The work folder changed. Go back and check the file.')
        return
      }
      if (section.current?.contains(document.activeElement)) stay()
      list({ ...versions, shown: [...versions.shown, ...answer.versions] })
    }, (why: unknown) => {
      if (ticket !== olderRequest.current) return
      loadingMore(false)
      tell(message(why))
    })
  }
  const away = !!(review || versions || conflict)
  const location = problem?.indexOf('\n/') ?? -1
  return <section className="code-file" aria-label="Edit file" ref={section} tabIndex={-1}>
    <div className="code-name">
      <div className="code-title"><h2><AsNamed>{path}</AsNamed></h2></div>
      {dirty && <span className="code-dirty">Not saved yet</span>}
      <div className="code-name-acts">
        {away ? <Button size="snug" onPress={back}>Back to writing</Button> : <>
          {enabled && <Button size="snug" look="quiet" onPress={() => { view.current?.find() }}>Find</Button>}
          {enabled && <Button size="snug" look="quiet" onPress={() => { view.current?.line() }}>Go to line</Button>}
          {enabled && !readOnly && <Button size="snug" look="quiet" onPress={() => { view.current?.undo() }}>Undo</Button>}
        </>}
        {!readOnly && <Button size="snug" look="primary" keys="⌘S" off={off} isPending={busy} isDisabled={!canSave} onPress={save}>Save</Button>}
        <Button size="snug" look="quiet" onPress={() => {
          if (dirty && !open.discarded) toast({ text: 'Find your changes in Code drafts.', note: book.state(open) })
          close()
        }}>Close</Button>
      </div>
    </div>
    {dirty && merged !== undefined && <div className="code-notice" role="status">
      Pull request {merged} was merged on GitHub. Your unsaved changes are still here.
    </div>}
    {recovering && <div className="code-notice" role="status">
      {interrupted}
      <Button size="snug" onPress={() => { stay(); recover(false) }}>Continue editing</Button>
    </div>}
    {problem && <div role="alert" className="code-message">
      {location < 0 ? <Words>{problem}</Words> : <>
        <Words>{problem.slice(0, location)}</Words>
        <div className="code-copy-path"><FolderPath>{problem.slice(location + 1)}</FolderPath></div>
      </>}{' '}
      <Button size="snug" onPress={() => { stay(); again((n) => n + 1) }}>Check again</Button>
    </div>}
    {buffer?.read_only && <div className="code-message">{buffer.read_only} <OpenIn {...{ id, folder, path }} /></div>}
    {!edit && !buffer && !problem && <p className="code-message" role="status">Opening file…</p>}
    {edit && !enabled && <div className="code-message">This file is over 1 MB. This can get slow. <Button onPress={() => { allow(true) }}>Open anyway</Button></div>}
    {enabled && !away && joined && <div className="code-notice" role="status">
      Someone else changed this file. We joined the changes.
      <Button size="snug" onPress={() => { stay(); inspect(joined) }}>Show changes</Button>
      <Button size="snug" look="quiet" onPress={() => { view.current?.focus(); remember(undefined) }}>Dismiss</Button>
    </div>}
    {!away && enabled && !readOnly && !dirty && recent && last && last.after !== left && missing && missing.disk === disk && missing.version === last.after && <div className="code-notice">
      Some lines you saved are gone.
      <Button size="snug" onPress={() => { bring(missing.edit) }}>Put them back</Button>
      <Button size="snug" look="quiet" onPress={() => { view.current?.focus(); leave(last.after) }}>Leave them out</Button>
    </div>}
    {!away && enabled && !readOnly && buffer.late.map((late, i) => <div key={i} className="code-notice">
      Another program wrote to an earlier copy.
      <Button size="snug" isDisabled={!!dirty || busy} onPress={() => {
        void version(store, late.before).then((from) => { bring({ stamp: buffer.stamp, from, to: late.text }) }, (why: unknown) => { tell(message(why)) })
      }}>Join changes</Button>
      <Button size="snug" look="quiet" onPress={() => { copyLater('the other changes', Promise.resolve(late.text)) }}>Copy</Button>
    </div>)}
    {conflict && <Both buffer={conflict} choices={choices} onChoose={choose} />}
    {review ? <Changes path={path} file={{ before: review.before, now: review.after, kind: 'text', cut: false, notes: [] }}
      side={side} onSide={setSide} summary={null} writer={undefined} comparedWith={review.title} stay={stay}
      head={(more) => <div className="code-name"><strong className="code-title"><Words>{review.title}</Words></strong>{more}
        {!readOnly && (review.after === edit?.to
          ? <Button size="snug" onPress={() => {
            back()
            if (view.current) view.current.show(review.use, true)
            else {
              restoreOnOpen.current = review.use
              allow(true)
            }
            remember(undefined)
          }}>{review.act}</Button>
          : <span role="status">The file changed. Go back and compare it again.</span>)}
      </div>} /> : versions && <div className="code-both">
      {versions.shown.map(({ at, before, after, event }) => <div key={event} className="code-name">
        <When at={at} form="at" />
        <Button size="snug" onPress={() => { earlier(before) }}>Before save</Button>
        <Button size="snug" onPress={() => { earlier(after) }}>After save</Button>
      </div>)}
      {versions.shown.length < versions.count && <Button size="snug" again isPending={loading} onPress={more}>Show {Math.min(15, versions.count - versions.shown.length)} more</Button>}
      {versions.shown.length > versions.first && <Button size="snug" onPress={() => { stay(); olderRequest.current++; loadingMore(false); list({ ...versions, shown: versions.shown.slice(0, versions.first) }) }}>Show fewer</Button>}
    </div>}
    <div className="code-writing" ref={host} hidden={away || !enabled} />
    {edit && <div className="code-tools">
      <span role="status" className="code-title">{dirty ? book.state(open) : saved ? 'Saved' : null}</span>
      {recovering && draft ? <RecoveryActions {...{ draft, book, discard, close }} />
        : (dirty || problem) && <Button size="snug" look="quiet" onPress={() => { copyLater('the draft', Promise.resolve(edit.to)) }}>Copy draft</Button>}
      {!away && last && <Button size="snug" look="quiet" onPress={() => { stay(); list({ shown: buffer.versions, count: buffer.version_count, first: buffer.versions.length }) }}>Earlier versions</Button>}
    </div>}
  </section>
}
