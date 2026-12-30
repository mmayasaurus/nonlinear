import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { offToWrite } from '../../parts/away.ts'
import { Button } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import { FieldAsk } from '../../parts/field-ask.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Lost } from '../../store/carrier.ts'
import { useAllDrafts, useBasics, useDrafts, useNotNow, useSend, useStore, useUnsaved } from '../../store/hooks.tsx'
import type { AskView } from '../../wire/AskView.ts'
import type { AttachmentView } from '../../wire/AttachmentView.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import { useChooseSecond } from '../backups/second-folder.ts'
import { foldersHref } from '../crew/live-folders.tsx'
import { fileKind, typed } from '../files/kinds.ts'
import { useLook } from '../find/look.ts'
import { Goes } from '../goes.tsx'
import { useIsBuilt, useTeamShown } from '../shell/around.ts'
import { useChoice } from '../shell/router.tsx'
import { addressOf } from '../shell/screen.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { sortWaiting } from './sort.ts'
import { useWhatWaits } from './what-waits.ts'
import { Waiting } from './waiting.tsx'

/** "with pull request 27, which is merged" */
function pullOf(row: IssueRow | undefined): string | undefined {
  const [first] = row?.pulls ?? []
  return first && `with pull request ${String(first.number)}${first.state === 'merged' ? ', which is merged' : first.state === 'closed' ? ', which was closed' : ''}`
}

/** "Waiting on you", of all teams, with what the store has. */
export function WaitingOnYou() {
  const store = useStore()
  const { crew, teams } = useBasics()
  const off = useNotNow()
  const isBuilt = useIsBuilt()
  const team = useTeamShown()
  const { asks, checks, summary, knowsAll, problem } = useWhatWaits()
  // Show the count at once, but choose the first line only when all of them are here.
  const [wasWhole, setWhole] = useState(knowsAll)
  if (knowsAll && !wasWhole) setWhole(true)

  // What is open stands in the address. If it goes away, nothing else takes its place by itself.
  const [chosen, setChosen] = useState('')
  const keys = [...asks.map(({ id }) => `ask-${String(id)}`), ...checks.map(({ id }) => `check-${id}`)]
  const [open, setOpen] = useChoice('open', '', ['', chosen, ...keys])
  if (open !== '' && open !== chosen) setChosen(open)

  const hasPage = isBuilt('/issue/:issue')
  // An open or recently answered question can belong to an issue finished more than 14 days ago.
  const older = [...new Set(asks.flatMap(({ issue }) => (issue !== null && store.row(store.calledNow(issue)) === undefined ? [issue] : [])))].sort()
  const asked = useLook(older.length === 0 ? undefined : { window: { rows: { these: older } } }, { issues: older })?.answer
  const about = useCallback(
    (issue: string) => {
      const now = store.calledNow(issue)
      const row = store.row(now) ?? asked?.rows.find((one) => one.id === now || one.id === issue)
      return row && { title: row.title, hasProject: row.project !== null, href: hasPage ? addressOf('/issue/:issue', { issue: row.id }) : undefined }
    },
    [store, asked, hasPage],
  )
  const fileHref = ({ id }: AttachmentView) => {
    const on = checks.find(({ done_means }) => done_means.some(({ attachment }) => attachment?.id === id))
    return on && isBuilt('/issue/:issue/file/:file') ? addressOf('/issue/:issue/file/:file', { issue: on.id, file: id }) : undefined
  }
  // A notice says in words what it is about, and in no other way.
  const offersFolder = ({ question }: AskView) => /second backup folder/i.test(question)
  const backups = useLook(asks.some(offersFolder) ? { window: 'backups' } : undefined, { parts: ['backups'] })
  const second = useChooseSecond(backups?.answer?.second?.folder ?? null)
  const helpWith = (ask: AskView) => {
    if (!/\bbackups?\b/i.test(ask.question)) return undefined
    return {
      actions: (
        <>
          {offersFolder(ask) && backups?.answer && <Button look="primary" off={off} isPending={second.isChoosing} onPress={second.choose}>Choose a folder…</Button>}
          {isBuilt('/preferences/:page?', 'backups') && <Button href={addressOf('/preferences/:page?', { page: 'backups' })}>Look at the backups</Button>}
        </>
      ),
    }
  }
  const shownAsks = wasWhole ? asks : []
  const shownChecks = wasWhole ? checks : []
  const picture = useCheckPictures(shownAsks, shownChecks, open === '' ? null : open, off !== undefined)
  return (
    <Waiting
      {...{ summary, knowsAll, problem, crew, teams, about, helpWith, fileHref, picture, off, useSend, useUnsaved, useDrafts, useAllDrafts }}
      asks={shownAsks}
      checks={shownChecks}
      limit={summary && <Limit value={summary.waits_for_me} off={off} />}
      write={store.write}
      open={open === '' ? null : open}
      onOpen={setOpen}
      pull={(issue) => pullOf(store.row(issue))}
      foldersHref={isBuilt('/crew/:page?', 'folders') ? foldersHref : undefined}
      boardHref={team !== undefined && isBuilt('/team/:team/issues') ? `${addressOf('/team/:team/issues', { team })}?view=board` : undefined}
    />
  )
}

const MOST_THUMB = 20 * 1024 * 1024
const MOST_THUMBS = 100 * 1024 * 1024
const pictureKey = ({ id, version }: Pick<AttachmentView, 'id' | 'version'>) => `${String(id)}:${String(version)}`
const waitingOrder = ['notice', 'question', 'check', 'said', 'over'] as const

/** Fetches picture thumbnails for the proof files of the open check, and revokes them when
    another item opens or the screen leaves. SVGs and pictures above 20 MB stay as icons,
    and so does what would make them more than 100 MB together. */
function useCheckPictures(asks: readonly AskView[], checks: readonly IssueView[], open: string | null, isAway: boolean): (file: AttachmentView) => string | undefined {
  const store = useStore()
  const sorted = useMemo(() => sortWaiting(asks, checks), [asks, checks])
  const shown = useMemo(() => {
    const all = waitingOrder.flatMap((kind) => sorted[kind])
    const key = open ?? all[0]?.key
    const item = all.find((one) => one.key === key)
    return item?.kind === 'check' ? item.issue : undefined
  }, [sorted, open])

  const wanted = useMemo(() => {
    if (!shown) return []
    const byKey = new Map<string, { key: string; sha: string; name: string }>()
    let left = MOST_THUMBS
    for (const { attachment } of shown.done_means) {
      if (!attachment || fileKind(attachment.name) !== 'picture') continue
      const key = pictureKey(attachment)
      if (byKey.has(key)) continue
      const file = shown.attachments.find(({ id }) => id === attachment.id)
      const version = file?.versions.find((one) => one.version === attachment.version)
      if (!version || version.size > Math.min(MOST_THUMB, left)) continue
      left -= version.size
      byKey.set(key, { key, sha: version.sha, name: attachment.name })
    }
    return [...byKey.values()]
  }, [shown])
  const spec = JSON.stringify(wanted)

  const [loaded, setLoaded] = useState<{ spec: string; urls: ReadonlyMap<string, string>; lost: boolean }>({ spec: '[]', urls: new Map(), lost: false })
  const [wasAway, setWasAway] = useState(isAway)
  const [tries, setTries] = useState(0)
  if (wasAway !== isAway) {
    setWasAway(isAway)
    if (wasAway && !isAway && loaded.spec === spec && loaded.lost) setTries((n) => n + 1)
  }

  useEffect(() => {
    const items = JSON.parse(spec) as { key: string; sha: string; name: string }[]
    if (items.length === 0) return
    const until = new AbortController()
    const created: string[] = []
    for (const { key, sha, name } of items) {
      store.fetchFile(sha, { until: until.signal }).then(
        ({ blob }) => {
          if (until.signal.aborted) return
          const url = URL.createObjectURL(typed(blob, name))
          created.push(url)
          setLoaded((now) => {
            const urls = new Map(now.spec === spec ? now.urls : undefined)
            urls.set(key, url)
            return { spec, urls, lost: now.spec === spec && now.lost }
          })
        },
        (why: unknown) => {
          if (!until.signal.aborted && why instanceof Lost) {
            setLoaded((now) => ({ spec, urls: now.spec === spec ? now.urls : new Map(), lost: true }))
          }
        },
      )
    }
    return () => {
      until.abort()
      for (const url of created) URL.revokeObjectURL(url)
    }
  }, [store, spec, tries])

  return useCallback((file: AttachmentView) => (loaded.spec === spec ? loaded.urls.get(pictureKey(file)) : undefined), [loaded, spec])
}

function Limit({ value, off }: { value: number | null; off: string | undefined }) {
  const store = useStore()
  const undoing = useUndoing()
  const { send, isSaving, refused, changed, forget } = useSend(undoing.sent)
  const [open, setOpen] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const writing = useDrafts('owner')
  const draft = writing.drafts['waits_for_me']
  const hasDraft = (draft?.text.trim() ?? '') !== ''
  const text = draft?.text ?? String(value ?? 6)
  const number = Number(text)
  const valid = /^\d+$/.test(text.trim()) && number <= 4_294_967_295
  const save = (limit: number | null) => {
    if (off !== undefined || (limit !== null && !valid)) return
    send({ owner: { set_waits_for_me: { limit } } }, (events) => {
      undoing.noted(events ?? [], [], 'The limit on new work was changed.')
      writing.putAway('waits_for_me', text)
      // A draft that survived the save was written while the answer was on its way.
      if (!store.drafts('owner').drafts['waits_for_me']) setOpen(false)
    })
  }
  const now = value === null ? 'No limit' : value === 0 ? 'Paused' : `Limit of ${String(value)}`
  return (
    <>
      <FieldAsk
        title="Limit on new work"
        about={now}
        width={360}
        button={<Button size="snug" off={offToWrite(off)} again>{`New work · ${hasDraft && !open ? 'Go on writing' : now}`}</Button>}
        isOpen={open}
        onOpenChange={(next) => {
          if (draft && !hasDraft) writing.throwAway('waits_for_me')
          if (!next && refused !== undefined) forget()
          setOpen(next)
        }}
        answers={(close) => (
          <>
            <Button look="primary" off={off} isDisabled={!valid} isPending={isSaving} onPress={() => { save(number) }}>Set limit</Button>
            {value !== null && (
              <Goes to={input}>
                <Button off={off} isPending={isSaving} onPress={() => { save(null) }}>No limit</Button>
              </Goes>
            )}
            <Button look="quiet" onPress={close}>Cancel</Button>
          </>
        )}
      >
        <Field
          label="How many things may wait for you?"
          hint="At this number, agents stop taking new issues. Enter 0 to pause new work."
          error={!valid && text !== '' ? 'Enter a whole number from 0 to 4,294,967,295.' : undefined}
          autoFocus
          inputRef={input}
          inputMode="numeric"
          off={off}
          value={text}
          onChange={(next) => {
            changed()
            writing.write('waits_for_me', next)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') save(number)
            else event.continuePropagation()
          }}
        />
        <Refused what="Limit not changed.">{refused}</Refused>
      </FieldAsk>
      {!open && <Refused what="Limit not changed.">{refused}</Refused>}
    </>
  )
}
