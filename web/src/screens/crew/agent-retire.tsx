import { Portrait } from '../../icons/portraits.tsx'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Words } from '../../parts/long-words.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { AgentWork } from './types.ts'
import { inARow } from './words.ts'
import './agent.css'

export interface AgentRetireProps {
  crew: CrewView
  /** What it has now. That goes on changing while the question is open. */
  work: Pick<AgentWork, 'has' | 'checks' | 'owns'>
  isSaving?: boolean
  off?: string | undefined
  onRetire: () => void
  onClose: () => void
  returnTo?: ReturnTo
}

const ids = (rows: readonly IssueRow[]) => inARow(rows.map(({ id }) => id))

/** The question before an agent is retired, with what becomes of its issues. */
export function AgentRetire({ crew, work, isSaving = false, off, onRetire, onClose, returnTo }: AgentRetireProps) {
  const { has, checks, owns } = work
  const isOne = has.length === 1
  return (
    <Dialog
      isOpen
      width={480}
      label={`Retire ${crew.name}?`}
      onClose={onClose}
      note="You can bring it back at any time."
      actions={
        <>
          <Button onPress={onClose}>Cancel</Button>
          <Button look="primary" isPending={isSaving} off={off} onPress={onRetire}>
            Retire {crew.name}
          </Button>
        </>
      }
      {...(returnTo && { returnTo })}
    >
      <div className="agent-retire">
        <Portrait name={crew.name} face={crew.portrait} size={52} silent />
        <div>
          <h2><Words>{`Retire ${crew.name}?`}</Words></h2>
          {has.length === 0 && checks.length === 0 && (
            <p>{crew.name} has no issue now, so none goes back to To do.</p>
          )}
          {has.length > 0 && (
            <p>
              <strong>{crew.name} is working on {ids(has)}.</strong> {isOne ? 'It goes' : 'They go'} back to To do, with a
              note on how far {crew.name} got.
            </p>
          )}
          {checks.length > 0 && (
            <p>
              {has.length > 0 ? 'It' : crew.name} is checking {ids(checks)}. Somebody else has to do that then.
            </p>
          )}
          {owns.length > 0 && <p>{ids(owns)} {owns.length === 1 ? 'loses its' : 'lose their'} owner.</p>}
          <p>It can’t sign on any more, from this moment on. Its name stays on everything that it did.</p>
        </div>
      </div>
    </Dialog>
  )
}
