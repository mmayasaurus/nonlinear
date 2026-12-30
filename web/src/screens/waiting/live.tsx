import { useCallback, useRef, useState } from 'react'
import { offToWrite } from '../../parts/away.ts'
import { Button } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import { FieldAsk } from '../../parts/field-ask.tsx'
import { Refused } from '../../parts/refused.tsx'
import { toast } from '../../parts/toast.tsx'
import { useAllDrafts, useBasics, useDrafts, useNotNow, useSend, useStore, useUnsaved } from '../../store/hooks.tsx'
import type { AskView } from '../../wire/AskView.ts'
import type { AttachmentView } from '../../wire/AttachmentView.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { useLook } from '../find/look.ts'
import { Goes } from '../goes.tsx'
import { useIsBuilt, useTeamShown } from '../shell/around.ts'
import { useChoice } from '../shell/router.tsx'
import { addressOf } from '../shell/screen.ts'
import { useUndoing } from '../shell/undoing.tsx'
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
  const [isChoosing, setChoosing] = useState(false)
  const chooseFolder = () => {
    setChoosing(true)
    store
      .call({ window: { pick_folder: { why: 'Choose where a second copy of your backups goes' } } })
      .then((folder) => {
        if (folder === null) return
        store.call({ owner: { set_second_backup_folder: { folder } } }).catch(() => {
          // The window says what was refused, and why.
        })
      })
      .catch((why: unknown) => {
        toast({ text: 'No folder was chosen.', note: why instanceof Error ? why.message : String(why), wrong: true })
      })
      .finally(() => {
        setChoosing(false)
      })
  }
  const helpWith = ({ question }: AskView) => {
    // A notice says in words what it is about, and in no other way.
    if (!/\bbackups?\b/i.test(question)) return undefined
    return {
      actions: (
        <>
          {/second backup folder/i.test(question) && <Button look="primary" off={off} isPending={isChoosing} onPress={chooseFolder}>Choose a folder…</Button>}
          {isBuilt('/preferences/:page?', 'backups') && <Button href={addressOf('/preferences/:page?', { page: 'backups' })}>Look at the backups</Button>}
        </>
      ),
    }
  }
  return (
    <Waiting
      {...{ summary, knowsAll, problem, crew, teams, about, helpWith, fileHref, off, useSend, useUnsaved, useDrafts, useAllDrafts }}
      asks={wasWhole ? asks : []}
      checks={wasWhole ? checks : []}
      limit={summary && <Limit value={summary.waits_for_me} off={off} />}
      write={store.write}
      open={open === '' ? null : open}
      onOpen={setOpen}
      pull={(issue) => pullOf(store.row(issue))}
      boardHref={team !== undefined && isBuilt('/team/:team/issues') ? `${addressOf('/team/:team/issues', { team })}?view=board` : undefined}
    />
  )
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
