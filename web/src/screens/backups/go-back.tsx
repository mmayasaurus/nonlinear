import type { ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { useClock, when } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { listed } from '../../parts/listed.ts'
import { Words } from '../../parts/long-words.tsx'
import { useRestsForNewWords } from '../crew/rests.ts'
import { Refused } from '../said/refused.tsx'
import { counted } from '../said/said.ts'
import './backups.css'

/** What happened after a backup was made, so it isn't in it. */
export interface Since {
  issues: number
  comments: number
  /** What the owner said in chats. */
  messages?: number
  /** Everything else in the history. */
  others: number
}

/** `unknown`: nobody can count it, and that is never "nothing". */
export type SinceThen = Since | 'unknown'

export interface GoBackProps {
  isOpen: boolean
  /** When the backup was made. */
  to: number
  /** `null` while it is being counted. Until then nobody can go back. Agents go on working
      while the question is open, so give the newest numbers each time they change. */
  since: SinceThen | null
  /** Why it couldn't be counted, in the server's words. Then `since` stays `null`. */
  notCounted?: string | undefined
  /** What the folder with everything as it is now will be called. `null` until it is known. */
  keptAs: string | null
  /** How many agents are working now. `null` if nobody can tell. */
  working: number | null
  /** Set `goes` in the same moment in which `onGoBack` is called. `failed`: why, in the
      server's words. With `changed` it failed after something was changed already, and the
      window doesn't promise that nothing was. */
  state: 'asks' | 'goes' | { failed: string; changed?: boolean }
  onClose: () => void
  /** With the numbers that the question showed when somebody said yes. */
  onGoBack: (since: SinceThen) => void
  off?: string | undefined
}

/** Before Nonlinear goes back to a backup: what is lost, and what is kept. */
export function GoBack({ isOpen, to, since, notCounted, keptAs, working, state, onClose, onGoBack, off }: GoBackProps) {
  const at = useClock((now) => when(to, now, 'at'))
  const { begins, isStill } = useRestsForNewWords(JSON.stringify([to, at, since, working, keptAs, state]))
  const isGoing = state === 'goes'
  return (
    <Dialog
      title={`Restore the backup from ${at}?`}
      width={520}
      isOpen={isOpen}
      // Nothing can stop it halfway.
      onClose={() => {
        if (!isGoing) onClose()
      }}
      // A press beside it is no answer to this.
      stays
      note={isGoing ? 'Nonlinear will restart shortly.' : 'Nonlinear will then restart.'}
      actions={
        <>
          <Button onPress={onClose} isDisabled={isGoing}>
            Cancel
          </Button>
          <Button
            look="primary"
            onPressStart={begins}
            onPress={() => {
              if (since !== null && isStill()) onGoBack(since)
            }}
            isPending={isGoing}
            isDisabled={since === null}
            off={off}
          >
            {isGoing ? 'Restoring…' : `Restore backup from ${at}`}
          </Button>
        </>
      }
    >
      <ul className="go-back">
        <Line icon="undo">
          {since === null ? (
            <strong>{notCounted === undefined ? 'Counting changes since this backup…' : 'Couldn’t count changes since this backup.'}</strong>
          ) : (
            <Lost since={since} />
          )}
        </Line>
        <Line icon="check">
          <strong>You can restore your current data unless the database is damaged.</strong> Nonlinear backs up your current database first. It can’t
          back up a damaged database.
        </Line>
        <Line icon="folder">
          Nonlinear also keeps your current data folder
          {keptAs !== null && <>, as <Words>{`“${keptAs}”`}</Words></>}. Files that you opened from an issue and changed
          are in there, too, in <code>copies</code>.
        </Line>
        {working === null && (
          <Line icon="crew">
            <strong>The number of active agents is unknown.</strong> Their claims end, and Nonlinear tells them
            why.
          </Line>
        )}
        {working !== null && working > 0 && (
          <Line icon="crew">
            <strong>
              {counted(working, 'agent is', 'agents are')} working now.
            </strong>{' '}
            {working === 1 ? 'Its claim ends, and Nonlinear tells it why.' : 'Their claims end, and Nonlinear tells them why.'}
          </Line>
        )}
      </ul>
      {notCounted !== undefined && since === null && <Refused>{notCounted}</Refused>}
      {typeof state === 'object' && (
        <Refused what={state.changed === true ? 'The restore failed after it started.' : 'Restore failed. Nothing changed.'}>
          {state.failed}
        </Refused>
      )}
    </Dialog>
  )
}

function Lost({ since }: { since: SinceThen }) {
  if (since === 'unknown') {
    return (
      <>
        <strong>This backup doesn’t include later changes,</strong> and Nonlinear can’t count them.
      </>
    )
  }
  const { issues, comments, messages = 0, others } = since
  const what = [
    issues > 0 && counted(issues, 'new issue'),
    comments > 0 && counted(comments, 'comment'),
    messages > 0 && counted(messages, 'chat message from you', 'chat messages from you'),
    others > 0 && counted(others, issues + comments + messages > 0 ? 'other change' : 'change'),
  ].filter((one) => one !== false)
  if (what.length === 0) return <strong>Nothing has changed since this backup. You won’t lose any changes.</strong>
  return (
    <>
      <strong>This backup doesn’t include these later changes:</strong> {listed(what)}.
    </>
  )
}

function Line({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <li>
      <Icon name={icon} color="mut" />
      <span>{children}</span>
    </li>
  )
}
