import { useEffect, useEffectEvent, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react'
import { diffArrays } from 'diff'
import { useClock, When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Words } from '../../parts/long-words.tsx'
import { toast } from '../../parts/toast.tsx'
import { useNotNow, useStore } from '../../store/hooks.tsx'
import type { Store } from '../../store/store.ts'
import type { CodeBuffer } from '../../wire/CodeBuffer.ts'
import type { CodeDraft } from '../../wire/CodeDraft.ts'
import type { CodeEdit } from '../../wire/CodeEdit.ts'
import type { CodeLook } from '../../wire/CodeLook.ts'
import { copyLater } from '../copying.ts'
import { AsNamed } from '../said/folder-name.tsx'
import { Both, chosen, type Choices } from './Both.tsx'
import { Changes, type Side } from './changes.tsx'
import { linesOf } from './compare.ts'
import { message, type Drafts } from './drafts.ts'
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

export function Editor({ id, writing, book, look, close, saveRef }: {
  id: string
  writing: Writing
  book: Drafts
  look: CodeLook | undefined
  close: () => void
  saveRef: Ref<() => void>
}) {
  const { key, folder, path, line, draft } = writing
  const [open] = useState(() => book.open(draft?.key ?? key, draft?.revision ?? null))
  const store = useStore()
  const off = useNotNow()
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<TextEditor | undefined>(undefined)
  const [edit, showEdit] = useState(draft?.edit)
  const current = useRef(edit)
  const place = useRef(draft?.place ?? 0)
  const request = useRef(0)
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
  const [versions, list] = useState(false)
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
      key: open.key, revision: crypto.randomUUID(), folder, path, edit: next, place: at,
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
  useEffect(() => {
    const now = current.current
    if (!enabled || !host.current || !now) return
    const editor = openText(host.current, path, now.to, line, place.current, readOnly, typed, tell)
    view.current = editor
    return () => { editor.close(); view.current = undefined }
  }, [enabled, path, line, readOnly])
  useEffect(() => () => { request.current++; book.flush(open.key) }, [book, open])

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
    if (answer.places.length) {
      if (conflict?.text !== answer.text) {
        compare(answer)
        choose({})
      }
      return
    }
    compare(undefined)
    const text = sent ? answer.tail : answer.text
    if (sent && sent.to !== text && sent.to !== sent.from) {
      remember({ title: 'Changes joined', before: sent.to, after: text, use: sent.to, act: 'Take out their changes' })
    }
    if (wrote) saySaved(true)
    else if (now && now.from !== answer.text) saySaved(false)
    if (now?.to === text && now.from === answer.text && !wrote) return
    view.current?.show(text, false)
    keep({ stamp: answer.stamp, from: answer.text, to: text }, place.current)
  }
  const read = useEffectEvent(() => {
    if (saving.current) {
      lookAfterSave.current = true
      return
    }
    const ticket = ++request.current
    const sent = current.current
    void store.call({ window: { code_open: { id, folder, path, edit: sent ?? null } } }).then((answer) => {
      if (ticket === request.current) receive(answer, sent, false)
    }, (why: unknown) => { if (ticket === request.current) tell(message(why)) })
  })
  useEffect(() => { read() }, [look, retry, off])

  const selected = conflict && chosen(conflict, choices)
  const canSave = dirty && enabled && !readOnly && !review && !versions && (!conflict || selected !== undefined)
  const save = () => {
    if (!canSave || saving.current || off || !current.current) return
    let sent = current.current
    if (conflict && selected !== undefined) {
      sent = { stamp: conflict.stamp, from: conflict.text, to: selected }
      // First map undo over the other writer’s uncontroversial lines.
      // Only the choices at overlaps belong to our own edit.
      const ours = conflict.places.map((part) => part.above + part.yours).join('') + conflict.tail
      view.current?.show(ours, false)
      view.current?.show(selected, true)
      keep(sent, place.current)
      compare(undefined)
    }
    const ticket = ++request.current
    saving.current = true
    lookAfterSave.current = false
    setBusy(true)
    book.flush(open.key)
    void store.call({ window: { code_save: { id, folder, path, edit: sent } } }).then((answer) => {
      if (ticket !== request.current) return
      saving.current = false
      setBusy(false)
      receive(answer, sent, true)
      if (lookAfterSave.current) again((n) => n + 1)
    }, (why: unknown) => {
      if (ticket !== request.current) return
      saving.current = false
      setBusy(false)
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
    inspect(undefined)
    list(false)
    compare(undefined)
    requestAnimationFrame(() => { view.current?.focus() })
  }
  const bring = (restore: CodeEdit) => {
    if (current.current !== edit || saving.current) return
    const ticket = ++request.current
    void store.call({ window: { code_open: { id, folder, path, edit: restore } } }).then((answer) => {
      if (ticket !== request.current || current.current !== edit) return
      if (answer.places.length) {
        keep(restore, place.current)
        view.current?.show(restore.to, false)
        compare(answer)
        choose({})
      } else view.current?.show(answer.tail, true)
    }, (why: unknown) => { if (ticket === request.current) tell(message(why)) })
  }
  const earlier = (sha: string) => {
    if (!edit) return
    void version(store, sha).then((before) => {
      inspect({ title: 'Earlier version and your text', before, after: edit.to, use: before, act: 'Put this version back' })
    }, (why: unknown) => { tell(message(why)) })
  }
  const away = !!(review || versions || conflict)
  return <section className="code-file" aria-label="Edit file">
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
          if (dirty) toast({ text: 'Find your changes in Code drafts.', note: book.state(open.key) })
          close()
        }}>Close</Button>
      </div>
    </div>
    {problem && <div role="alert" className="code-message">{problem} <Button size="snug" onPress={() => { again((n) => n + 1) }}>Check again</Button></div>}
    {buffer?.read_only && <p className="code-message">{buffer.read_only}</p>}
    {!edit && !problem && <p className="code-message" role="status">Opening file…</p>}
    {edit && !enabled && <div className="code-message">This file is over 1 MB. This can get slow. <Button onPress={() => { allow(true) }}>Open anyway</Button></div>}
    {enabled && !away && joined && <div className="code-notice" role="status">
      Someone else changed this file. We joined the changes.
      <Button size="snug" onPress={() => { inspect(joined) }}>Show changes</Button>
      <Button size="snug" look="quiet" onPress={() => { remember(undefined) }}>Dismiss</Button>
    </div>}
    {!away && enabled && !readOnly && !dirty && recent && last && last.after !== left && missing && missing.disk === disk && missing.version === last.after && <div className="code-notice">
      Some lines you saved are gone.
      <Button size="snug" onPress={() => { bring(missing.edit) }}>Put them back</Button>
      <Button size="snug" look="quiet" onPress={() => { leave(last.after) }}>Leave them out</Button>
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
      side={side} onSide={setSide} summary={null} writer={undefined} comparedWith={review.title} stay={() => view.current?.focus()}
      head={(more) => <div className="code-name"><strong className="code-title"><Words>{review.title}</Words></strong>{more}
        {!readOnly && (review.after === edit?.to
          ? <Button size="snug" onPress={() => { back(); view.current?.show(review.use, true); remember(undefined) }}>{review.act}</Button>
          : <span role="status">The file changed. Go back and compare it again.</span>)}
      </div>} /> : versions && <div className="code-both">
      {buffer?.versions.map(({ at, before, after }, i) => <div key={i} className="code-name">
        <When at={at} form="at" />
        <Button size="snug" onPress={() => { earlier(before) }}>Before save</Button>
        <Button size="snug" onPress={() => { earlier(after) }}>After save</Button>
      </div>)}
    </div>}
    <div className="code-writing" ref={host} hidden={away || !enabled} />
    {edit && <div className="code-tools">
      <span role="status" className="code-title">{dirty ? book.state(open.key) : saved ? 'Saved' : null}</span>
      {(dirty || problem) && <Button size="snug" look="quiet" onPress={() => { copyLater('the draft', Promise.resolve(edit.to)) }}>Copy draft</Button>}
      {!away && last && <Button size="snug" look="quiet" onPress={() => { list(true) }}>Earlier versions</Button>}
    </div>}
  </section>
}
