import { useCallback, useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { toast } from '../../parts/toast.tsx'
import { useAllDrafts, useBasics, useDrafts, useNotNow, useSend, useStore, useUnsaved } from '../../store/hooks.tsx'
import type { AskView } from '../../wire/AskView.ts'
import type { AttachmentView } from '../../wire/AttachmentView.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { foldersHref } from '../crew/live-folders.tsx'
import { useLook } from '../find/look.ts'
import { Screen } from '../panes/panes.tsx'
import { Problem } from '../panes/sending.tsx'
import { useIsBuilt, useTeamShown } from '../shell/around.ts'
import { useChoice } from '../shell/router.tsx'
import { addressOf } from '../shell/screen.ts'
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
  const { asks, checks, count, knowsAll, problem } = useWhatWaits()
  // Until everything was here once, the page can't say that nothing waits.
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
  if (!wasWhole) return <Screen title="Waiting on you"><Problem>{problem}</Problem></Screen>
  return (
    <Waiting
      {...{ asks, checks, count, knowsAll, crew, teams, about, helpWith, fileHref, off, useSend, useUnsaved, useDrafts, useAllDrafts }}
      // Nobody asks the server for it here yet, so the page goes by `count`.
      summary={undefined}
      write={store.write}
      open={open === '' ? null : open}
      onOpen={setOpen}
      pull={(issue) => pullOf(store.row(issue))}
      foldersHref={isBuilt('/crew/:page?', 'folders') ? foldersHref : undefined}
      boardHref={team !== undefined && isBuilt('/team/:team/issues') ? `${addressOf('/team/:team/issues', { team })}?view=board` : undefined}
    />
  )
}
