import { SETTINGS, settingsHref } from '../settings/table.ts'
import { StoppedLink, useStopped } from '../crew/live-stop.tsx'
import { useCallback, useMemo, useRef, useState } from 'react'
import { ProjectMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { offToWrite } from '../../parts/away.ts'
import { Button } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import { FieldAsk } from '../../parts/field-ask.tsx'
import { Picker, type PickerChoice } from '../../parts/picker.tsx'
import { Refused } from '../../parts/refused.tsx'
import { useAllDrafts, useBasics, useDrafts, useNotNow, useSend, useStore, useUnsaved } from '../../store/hooks.tsx'
import type { AskView } from '../../wire/AskView.ts'
import type { AttachmentView } from '../../wire/AttachmentView.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { useChooseSecond } from '../backups/second-folder.ts'
import { foldersHref } from '../crew/live-folders.tsx'
import { proofVersion } from '../files/kinds.ts'
import { fitPictures, usePictureUrls } from '../files/pictures.ts'
import { playerFor } from '../files/player.tsx'
import { useLook } from '../find/look.ts'
import { useOlderRows } from '../history/titles.ts'
import { Goes } from '../goes.tsx'
import { useStaysOpen } from '../panes/panes.tsx'
import { useIsBuilt, useTeamShown } from '../shell/around.ts'
import { useChoice } from '../shell/router.tsx'
import { addressOf } from '../shell/screen.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { noticeOf, proofKey, sortWaiting, visibleWaiting, waitingOrder, type WaitingFilter } from './sort.ts'
import { useWhatWaits } from './what-waits.ts'
import { Waiting } from './waiting.tsx'

/** "with pull request 27, which is merged" */
function pullOf(row: IssueRow | undefined): string | undefined {
  const [first] = row?.pulls ?? []
  return first && `with pull request ${String(first.number)}${first.state === 'merged' ? ', which is merged' : first.state === 'closed' ? ', which was closed' : ''}`
}

// The first sentence identifies a backup warning. In backup_notices.rs the three
// warnings about reaching the folder share that sentence but have different advice.
function reminder(question: string): string | undefined {
  const { what, advice } = noticeOf(question)
  if (what.startsWith('There’s no second backup folder yet') || what === 'Nonlinear takes no old backups away for now') {
    return 'If you close this and nothing changes, you’ll see it again after seven days.'
  }
  if (what === 'The second backup folder can’t be reached') {
    if (advice.startsWith('Connect the disk')) {
      return 'This warning closes when the next copy succeeds. If you close it and nothing changes, you’ll see it again after a day.'
    }
    if (advice.startsWith('Check the disk') || advice.startsWith('The disk isn’t responding')) {
      return 'If you close this, you won’t see the same warning again until a copy succeeds or you choose another folder.'
    }
  }
  if (what === 'The last backup didn’t work' || what.endsWith('database is damaged, so it can’t be backed up')) {
    return 'If you close this and the problem continues, you’ll see it again after a day.'
  }
  if (what === 'Nonlinear couldn’t put back these files from a backup' || what === 'Some attached files couldn’t be copied into the last backup') {
    return 'If you close this, you’ll see another warning only when a new file is added to the list.'
  }
  if (what.startsWith('The backup made just before going back')) {
    return 'This notice is about one backup. Once you close it, it won’t come back.'
  }
  return undefined
}

/** As `tell_owner` in the core's reviews.rs begins it. */
const NO_REVIEWER = /^(?:No reviewer is available|The reviewer is no longer available) for (\S+)\. /

/** "Waiting on you", of all teams, with what the store has. */
export function WaitingOnYou() {
  const store = useStore()
  const { crew, teams, projects } = useBasics()
  const stopped = useStopped()
  const off = useNotNow()
  const isBuilt = useIsBuilt()
  const team = useTeamShown()
  const { asks, checks, summary, knowsAll, problem, isSnoozed } = useWhatWaits()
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
  const older = useOlderRows(asks.flatMap(({ issue }) => issue === null ? [] : [store.calledNow(issue)]))
  const rowOf = useCallback((issue: string) => {
    const now = store.calledNow(issue)
    return store.row(now) ?? older.get(now)
  }, [store, older])
  const about = useCallback(
    (issue: string) => {
      const row = rowOf(issue)
      return row && { title: row.title, hasProject: row.project !== null, href: hasPage ? addressOf('/issue/:issue', { issue: row.id }) : undefined }
    },
    [rowOf, hasPage],
  )
  const fileHref = ({ id, version }: AttachmentView) => {
    const on = checks.find(({ done_means }) => done_means.some(({ attachment }) => attachment?.id === id))
    return on && isBuilt('/issue/:issue/file/:file') ? `${addressOf('/issue/:issue/file/:file', { issue: on.id, file: id })}?version=${String(version)}` : undefined
  }
  // A notice says in words what it is about, and in no other way.
  const offersFolder = ({ question }: AskView) => /second backup folder/i.test(question)
  const backups = useLook(asks.some(offersFolder) ? { window: 'backups' } : undefined, { parts: ['backups'] })
  const second = useChooseSecond(backups?.answer?.second?.folder ?? null)
  const helpWith = (ask: AskView) => {
    // Asking again and skipping stand on the issue itself.
    const unread = NO_REVIEWER.exec(ask.question)?.[1]
    if (unread !== undefined) {
      const issue = store.calledNow(unread)
      return {
        note: 'This notice closes when a reviewer starts or you skip the reviews. If you close it, you’ll see it again only for a new commit.',
        ...(hasPage && { actions: <Button look="primary" href={addressOf('/issue/:issue', { issue })}>Open {issue}</Button> }),
      }
    }
    const note = reminder(ask.question)
    if (!note && !/\bbackups?\b/i.test(ask.question)) return undefined
    return {
      ...(note && { note }),
      actions: (
        <>
          {offersFolder(ask) && backups?.answer && <Button look="primary" off={off} isPending={second.isChoosing} onPress={second.choose}>Choose a folder…</Button>}
          {isBuilt(SETTINGS, 'backups') && <Button href={settingsHref('backups')}>View backups</Button>}
        </>
      ),
    }
  }
  const choices: (PickerChoice<string> & { by?: WaitingFilter })[] = wasWhole ? [
    { id: 'all', name: 'All items', icon: 'filter' },
    ...crew.map(({ id, name, portrait }) => ({
      id: `agent-${String(id)}`, name, group: 'Agents', by: { agent: name }, icon: <Portrait name={name} face={portrait} size={16} silent />,
    })),
    ...projects.map(({ id, name, color, team }) => ({
      id: `project-${String(id)}`, name, group: 'Projects', by: { project: id }, note: team, icon: <ProjectMark color={color} size={15} />,
    })),
    ...teams.map(({ id, name, prefix }) => ({
      id: `team-${String(id)}`, name, group: 'Teams', by: { team: prefix }, note: prefix, icon: 'board' as const,
    })),
  ] : []
  const [filter, choose] = useChoice('show', 'all', choices.map(({ id }) => id))
  const by = choices.find(({ id }) => id === filter)?.by
  const sorted = wasWhole ? visibleWaiting(asks, checks, by, rowOf) : sortWaiting([], [])
  const picture = useCheckPictures(sorted, open === '' ? null : open, off !== undefined)
  return (
    <Waiting
      {...{ summary, knowsAll, problem, isSnoozed, crew, teams, about, helpWith, fileHref, picture, off, useSend, useUnsaved, useDrafts, useAllDrafts }}
      asks={asks}
      checks={checks}
      sorted={sorted}
      filtered={by !== undefined}
      filter={choices.length > 1 && (
        <Picker label="Filter waiting items" none="All items" caret width={320} choices={choices}
          search="Find an agent, project or team" value={filter} onChange={choose} />
      )}
      player={playerFor}
      limit={<>{stopped && <StoppedLink />}{summary && <Limit value={summary.waits_for_me} off={off} />}</>}
      write={store.write}
      open={open === '' ? null : open}
      onOpen={setOpen}
      pull={(issue) => pullOf(store.row(issue))}
      foldersHref={isBuilt(SETTINGS, 'permissions') ? foldersHref : undefined}
      boardHref={team !== undefined && isBuilt('/team/:team/issues') ? `${addressOf('/team/:team/issues', { team })}?view=board` : undefined}
    />
  )
}

/** Fetches picture thumbnails for the proof files of the open check, and revokes them when
    another item opens or the screen leaves. SVGs and pictures above 20 MB stay as icons,
    and so does what would make them more than 100 MB together. */
function useCheckPictures(sorted: ReturnType<typeof sortWaiting>, open: string | null, isAway: boolean): (file: AttachmentView) => string | undefined {
  const first = waitingOrder.find((kind) => sorted[kind].length > 0)
  const key = useStaysOpen(open, first && sorted[first][0]?.key)
  const check = sorted.check.find((one) => one.key === key)
  const shown = check?.kind === 'check' ? check.issue : undefined

  const wanted = useMemo(() => {
    if (!shown) return []
    const items = shown.done_means.flatMap(({ attachment }) => {
      if (!attachment) return []
      const version = proofVersion(shown.attachments, attachment)
      return version ? [{ key: proofKey(attachment), sha: version.sha, name: attachment.name, size: version.size }] : []
    })
    return fitPictures(items)
  }, [shown])

  const urlOf = usePictureUrls(wanted, isAway)
  return useCallback((file: AttachmentView) => urlOf(proofKey(file)), [urlOf])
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
      undoing.noted(events ?? [], [], 'New work limit updated.')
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
        button={<Button size="snug" off={offToWrite(off)} again>{`New work · ${hasDraft && !open ? 'Resume draft' : now}`}</Button>}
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
          label="How many pending items should pause new work?"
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
