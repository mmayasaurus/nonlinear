import { useEffect, useRef, useState } from 'react'
import { offToWrite } from '../../parts/away.ts'
import { toast } from '../../parts/toast.tsx'
import { Button } from '../../parts/button.tsx'
import { useDrafts, useSend, useStore } from '../../store/hooks.tsx'
import type { VersionView } from '../../wire/VersionView.ts'
import { EditText } from '../folders/edit-text.tsx'
import { Refused } from '../said/refused.tsx'
import { useGo } from '../shell/router.tsx'
import { useUndoing } from '../shell/undoing.tsx'
import { CompareFile } from './compare-file.tsx'
import { FilePage, type FilePageProps } from './file-page.tsx'

/** The preview can be cut short or decoded with replacement characters. Ask for
    every byte before allowing a change, and never edit a lossy conversion. */
export default function EditFile({ shown, ...page }: FilePageProps & { shown: VersionView }) {
  const { version, file: { id, name }, issue, off } = page
  const placeOf = (number: number) => `file ${String(id)} version ${String(number)}`
  const place = placeOf(version)
  const writing = useDrafts(issue.id)
  const draft = writing.drafts[place]
  const store = useStore()
  const go = useGo()
  const [open, setOpen] = useState(!!draft && !page.found)
  const [plain, setPlain] = useState(false)
  const { send, isSaving, refused, changed, forget } = useSend(useUndoing().sent)
  const here = useRef<HTMLDivElement>(null)
  const preview = useRef<HTMLSpanElement>(null)
  const latest = page.file.versions[0]
  const [compare, setCompare] = useState<VersionView>()
  const other = useFileText(compare?.sha)
  // A complete, lossless preview is enough to keep writing offline.
  const { content } = page
  const known = open && content.state === 'text' && content.whole && !content.utf16 && !/[\0\ufffd]/.test(content.text)
    ? content.text.replace(/\r\n?/g, '\n') : undefined
  const { file = known, problem } = useFileText(open && known === undefined ? shown.sha : undefined)
  const text = draft?.text ?? file ?? ''
  const save = (reviewed?: number) => {
    const from = reviewed ?? version
    if (off !== undefined || !draft || isSaving || file === undefined) return
    // A save can also have joined someone else’s lines. Never replace
    // those unseen lines with a continuation of the text sent earlier.
    if (reviewed === undefined && draft.from !== file) {
      setCompare(latest ?? shown)
      return
    }
    send({ attach_text: { file: id, from, text } }, (added) => {
      if (!added) return
      if (added.joined_with !== undefined) toast({ text: `Your edits were joined with version ${String(added.joined_with)}.` })
      setCompare(undefined)
      if (!store.continueDraft(issue.id, place, placeOf(added.version), text)) {
        toast({ text: 'There’s another draft on the saved version.', note: 'Your later edits are still on this version.' })
        return
      }
      if (here.current) {
        setOpen(false)
        go.to(page.versionHref(added.version))
      }
    })
  }
  const failure = problem ?? refused
  const edit = open && file !== undefined ? (
    <>
      {/\.(md|markdown|csv|tsv)$/i.test(name) && (
        <Button size="snug" onPress={() => { setPlain(!plain) }}>{plain ? 'Show formatted' : 'Show as text'}</Button>
      )}
      {draft && latest && latest.version !== version && (
        <Button size="snug" isPending={!!compare && other.file === undefined && !other.problem} onPress={() => { setCompare(latest) }}>Compare versions</Button>
      )}
      <Button size="snug" onPress={() => { forget(); setOpen(false); setCompare(undefined) }}>Preview original</Button>
      <Button size="snug" look="primary" off={off} isDisabled={!draft} isPending={isSaving} onPress={() => { save() }}>Save version</Button>
    </>
  ) : (
    <>
      {failure && <Refused>{failure}</Refused>}
      {version !== page.file.versions[0]?.version && (
        <span ref={preview}>
          <Button size="snug" off={off} isPending={isSaving} icon="undo" onPress={() => {
            send({ attach: { issue: issue.id, file: id, name, sha: shown.sha } }, (added) => {
              if (added && preview.current) go.to(page.versionHref(added.version))
            })
          }}>Restore as new version</Button>
        </span>
      )}
      <Button size="snug" off={offToWrite(off)} isPending={open && !problem} icon="write" onPress={() => { setOpen(!open) }}>
        {problem ? 'Close editor' : draft ? 'Continue editing' : 'Edit file'}
      </Button>
    </>
  )
  return (
    <FilePage {...page} edit={edit} editor={open && file !== undefined ? (
      <div className="file-edit" ref={here} onKeyDown={(event) => {
        if ((event.metaKey || event.ctrlKey) && event.key === 's') {
          event.preventDefault()
          save()
        }
      }}>
        {!compare && refused !== undefined && <Refused>{refused}</Refused>}
        {other.problem && <Refused>{other.problem}</Refused>}
        {compare && other.file !== undefined && <CompareFile draft={text} current={other.file} label={`Version ${String(compare.version)}`}
          off={off} isSaving={isSaving} problem={refused} onClose={() => { setCompare(undefined) }} onSave={() => { save(compare.version) }} />}
        <EditText name={name} file={file} text={text} plain={plain} onText={(value) => { changed(); writing.write(place, value, file) }} />
      </div>
    ) : undefined} />
  )
}

function useFileText(sha: string | undefined) {
  const store = useStore()
  const [result, remember] = useState<{ sha: string; file?: string; problem?: string }>()
  if (result && result.sha !== sha) remember(undefined)
  useEffect(() => {
    if (!sha || result?.sha === sha) return
    const until = new AbortController()
    const read = async () => {
      const { blob, isWhole } = await store.fetchFile(sha, { until: until.signal, onProgress: () => undefined })
      if (!isWhole) throw new Error('Only part of the file arrived. Try again.')
      const bytes = await blob.arrayBuffer()
      let words
      try {
        words = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
        if (words.includes('\0')) throw new Error()
      } catch {
        throw new Error('This file isn’t UTF-8 text. Add a version from disk instead.')
      }
      if (!until.signal.aborted) remember({ sha, file: words.replace(/\r\n?/g, '\n') })
    }
    read().catch((reason: unknown) => {
      if (!until.signal.aborted) {
        remember({ sha, problem: reason instanceof Error ? reason.message : String(reason) })
      }
    })
    return () => { until.abort() }
  }, [result?.sha, store, sha])
  return result?.sha === sha && result ? result : { file: undefined, problem: undefined }
}
