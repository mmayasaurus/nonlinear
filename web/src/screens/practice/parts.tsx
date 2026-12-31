import { useRef, useState, type ReactNode } from 'react'
import { FromOutside } from '../../icons/marks.tsx'
import { When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Tick } from '../../parts/tick.tsx'
import { useBelowToasts } from '../../parts/toast.tsx'
import type { AnswerTo } from '../../store/calls.ts'
import type { LinearKey } from '../../wire/LinearKey.ts'
import type { PracticeLook } from '../../wire/PracticeLook.ts'
import type { PracticeProgress } from '../../wire/PracticeProgress.ts'
import type { PracticeTeam } from '../../wire/PracticeTeam.ts'
import type { WindowOp } from '../../wire/WindowOp.ts'
import { copyLater } from '../copying.ts'
import { useRestsForNewWords } from '../crew/rests.ts'
import { AsNamed } from '../said/folder-name.tsx'
import { counted, sizeInWords } from '../said/said.ts'
import { addressOf } from '../shell/screen.ts'
import './practice.css'

export const general = addressOf('/preferences/:page?')
export const practice = addressOf('/preferences/:page?', { page: 'practice' })
export const security = 'https://linear.app/settings/account/security'

export interface Snapshot {
  saved: LinearKey | null
  look: PracticeLook | null
  progress: PracticeProgress | null
}

export type Action = 'ask_linear_key' | 'forget_linear_key' | 'practice_open' | 'practice_stop'
  | 'practice_discard'
  | Extract<WindowOp, { practice_start: unknown } | { practice_choose: unknown } | { practice_agents: unknown } | { practice_save_report: unknown }>
  | { away: boolean; since: number }

export interface PracticeProps extends Snapshot {
  crew: string[]
  off: string | undefined
  pending: boolean
  error?: { message: string; theirs?: string } | undefined
  report?: AnswerTo<{ window: 'practice_report' }> | undefined
  useMissingUrl?: ((id: string) => string | null | undefined) | undefined
  send: (action: Action, then?: (cancelled: boolean) => void) => void
  teams: (then: (teams: PracticeTeam[]) => void) => void
}

export function Problem({ error, checklist = false }: Pick<PracticeProps, 'error'> & { checklist?: boolean }) {
  if (!error) return null
  return (
    <div className="practice-error" role="alert">
      {checklist ? <strong><Words>{error.message}</Words></strong> : <Words>{error.message}</Words>}
      {checklist && (
        <ol className="practice-checklist">
          <li>Copy the whole key again, or make a new read-only key in Linear.</li>
          <li>Check that personal keys are allowed in your workspace.</li>
          <li>Press “Paste another key…” above to open the Mac’s window again.</li>
        </ol>
      )}
      {error.theirs && (
        <div className="practice-raw">
          <div className="practice-line">
            <strong>Linear’s response</strong>
            <Button look="text" size="small" onPress={() => { copyLater('The answer', Promise.resolve(error.theirs ?? '')) }}>Copy</Button>
          </div>
          <FromOutside /> <code><Words>{error.theirs}</Words></code>
        </div>
      )}
    </div>
  )
}

export function Foot({ children, note }: { children: ReactNode; note?: ReactNode }) {
  const bar = useRef<HTMLElement>(null)
  useBelowToasts(bar)
  return <footer className="practice-foot" ref={bar}><div role="status">{note}</div>{children}</footer>
}

export function TeamNames({ teams }: { teams: PracticeTeam[] }) {
  return <>{teams.map((team, i) => <span key={team.id}>
    {i > 0 && ' · '}<AsNamed>{team.name}</AsNamed> (<AsNamed>{team.key}</AsNamed>) {team.outside && <FromOutside />} · {counted(team.issue_count, 'issue')}
  </span>)}</>
}

export function Loss({ look, again, close, act, off, pending, saved, error }: Pick<PracticeProps, 'off' | 'pending' | 'saved' | 'error'> & {
  look: PracticeLook
  again: boolean
  close: () => void
  act: (forget: boolean) => void
}) {
  const [forget, setForget] = useState(false)
  const { begins, isStill } = useRestsForNewWords(JSON.stringify([look.since, look.issues, look.changes, look.comments]))
  return (
    <Dialog isOpen title={again ? 'Replace practice copy?' : 'Discard practice copy?'} onClose={() => { if (!pending) close() }}
      actions={<>
        <Button autoFocus isDisabled={pending} onPress={close}>Cancel</Button>
        <Button look="danger" off={off} isPending={pending} onPressStart={begins} onPress={() => { if (isStill()) act(forget && saved !== null) }}>
          {again ? 'Replace practice copy' : 'Discard copy'}
        </Button>
      </>}>
      <div className="practice-stack">
        {look.teams.length > 0 && <p><TeamNames teams={look.teams} /></p>}
        <p>Filled <When at={look.since} form="at" />{look.bytes !== null && <> · {sizeInWords(look.bytes)} on this Mac</>}</p>
        <div className="practice-box">
          <strong>What you’ll lose in Practice</strong>
          <p>{counted(look.issues, 'new issue')} · {counted(look.changes, 'change')} · {counted(look.comments, 'comment')}</p>
        </div>
        <p>{again ? 'You can use this copy until the new one is complete. Then the old folder moves to your Mac’s Trash. Agents start with read-only access to the new copy.' :
          'The Practice folder moves to your Mac’s Trash. You can restore it until you empty Trash.'}</p>
        <p>Your comparison marks and notes go with the copy. Nothing changes in Linear or on your real board.</p>
        {!again && saved && <>
          <Tick label="Also forget the Linear key from this Mac’s Keychain" isSelected={forget} onChange={setForget} isDisabled={pending} />
          <p>The key stays in Linear until you remove it there.</p>
          <Button look="text" href={security}>Open Linear’s Security &amp; Access</Button>
        </>}
        <Problem error={error} />
      </div>
    </Dialog>
  )
}
