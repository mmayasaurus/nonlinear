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
  /** Everything else in the history. */
  others: number
}

export interface GoBackProps {
  isOpen: boolean
  /** When the backup was made. */
  to: number
  /** `null` while it is being counted. Until then nobody can go back. Agents go on working
      while the question is open, so give the newest numbers each time they change. */
  since: Since | null
  /** What the folder with everything as it is now will be called. */
  keptAs: string
  /** How many agents are working now. */
  working: number
  /** Set `goes` in the same moment in which `onGoBack` is called. `failed`: why, in the
      server's words. With `changed` it failed after something was changed already, and the
      window doesn't promise that nothing was. */
  state: 'asks' | 'goes' | { failed: string; changed?: boolean }
  onClose: () => void
  /** With the numbers that the question showed when somebody said yes. */
  onGoBack: (since: Since) => void
  off?: string | undefined
}

/** Before Nonlinear goes back to a backup: what is lost, and what is kept. */
export function GoBack({ isOpen, to, since, keptAs, working, state, onClose, onGoBack, off }: GoBackProps) {
  const at = useClock((now) => when(to, now, 'at'))
  const { begins, isStill } = useRestsForNewWords(JSON.stringify([to, at, since, working, keptAs, state]))
  const isGoing = state === 'goes'
  return (
    <Dialog
      title={`Go back to ${at}?`}
      width={520}
      isOpen={isOpen}
      // Nothing can stop it halfway.
      onClose={() => {
        if (!isGoing) onClose()
      }}
      // A press beside it is no answer to this.
      stays
      note={isGoing ? 'Nonlinear starts again in a moment.' : 'Nonlinear then starts again.'}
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
            {isGoing ? 'Going back…' : `Go back to ${at}`}
          </Button>
        </>
      }
    >
      <ul className="go-back">
        <Line icon="undo">
          {since === null ? (
            <strong>Counting what happened since then…</strong>
          ) : (
            <Lost since={since} />
          )}
        </Line>
        <Line icon="check">
          <strong>You can come back.</strong> Nonlinear first makes a backup of how it is now.
        </Line>
        <Line icon="folder">
          The folder with everything as it is now is kept too, as <Words>{`“${keptAs}”`}</Words>. What you changed in
          its folder <code>copies</code> stays in there.
        </Line>
        {working > 0 && (
          <Line icon="crew">
            <strong>
              {counted(working, 'agent is', 'agents are')} working now.
            </strong>{' '}
            {working === 1 ? 'Its claim ends, and Nonlinear tells it why.' : 'Their claims end, and Nonlinear tells them why.'}
          </Line>
        )}
      </ul>
      {typeof state === 'object' && (
        <Refused what={state.changed === true ? 'It didn’t work, and it had begun already.' : 'It didn’t work, and nothing was changed.'}>
          {state.failed}
        </Refused>
      )}
    </Dialog>
  )
}

function Lost({ since: { issues, comments, others } }: { since: Since }) {
  const what = [
    issues > 0 && counted(issues, 'new issue'),
    comments > 0 && counted(comments, 'comment'),
    others > 0 && counted(others, issues + comments > 0 ? 'other change' : 'change'),
  ].filter((one) => one !== false)
  if (what.length === 0) return <strong>Nothing has happened since then, so nothing is lost.</strong>
  return (
    <>
      <strong>What happened since then isn’t in it:</strong> {listed(what)}.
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
