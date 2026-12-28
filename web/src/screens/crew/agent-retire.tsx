import { useEffect, useLayoutEffect, useRef } from 'react'
import { Portrait } from '../../icons/portraits.tsx'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { restKeys, type ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { restPresses } from '../../parts/press.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import { No } from './no.tsx'
import type { AgentWork } from './types.ts'
import { someOf, whenRetired } from './words.ts'
import './agent.css'

export interface AgentRetireProps {
  crew: CrewView
  /** What it has now. That goes on changing while the question is open. */
  work: Pick<AgentWork, 'has' | 'checks' | 'owns'>
  /** Why the server said no, in its own words: it has other issues than those that were shown,
      for example. It belongs to this question: drop it when the question closes and when it
      sends again, or it stands in the next one. */
  refused?: string | undefined
  /** Set it in the same moment as `onRetire` is called. */
  isSaving?: boolean
  off?: string | undefined
  /** With the issues that the question named when the owner said yes. If it has others by
      then, the server has to say no: nobody read about those. */
  onRetire: (seen: string[]) => void
  onClose: () => void
  /** Where the focus goes afterwards: `lineOrNext` of the crew page, asked for when this opens. */
  returnTo?: ReturnTo
}

/** The question before an agent is retired, with what becomes of its issues. */
export function AgentRetire({ crew, work, refused, isSaving = false, off, onRetire, onClose, returnTo }: AgentRetireProps) {
  const { back, stays, checks, owns, seen } = whenRetired(work)
  const { name } = crew
  // The same button means something else when the question names other issues. So a press or
  // a key that was on its way when they changed doesn't count.
  const named = seen.join(' ')
  const before = useRef(named)
  useLayoutEffect(() => {
    if (before.current === named) return
    before.current = named
    restPresses()
    restKeys()
  }, [named])
  // Once it is retired, the focus stands on the line of another agent. A second Enter that
  // was meant for this question isn't for that one.
  const said = useRef(false)
  const now = useRef({ isSaving, refused })
  useLayoutEffect(() => {
    now.current = { isSaving, refused }
  })
  useEffect(() => () => {
    // After a no it is still there, and nothing else has taken its place.
    if (said.current && (now.current.isSaving || now.current.refused === undefined)) restKeys()
  }, [])
  // While it is being saved nobody would hear whether it worked.
  const close = () => {
    if (!isSaving || off !== undefined) onClose()
  }
  return (
    <Dialog
      isOpen
      width={480}
      label={`Retire ${name}?`}
      onClose={close}
      note={refused !== undefined && !isSaving
        ? <No>{refused}</No>
        : 'You can bring it back at any time. Its issues don’t come back with it.'}
      actions={
        <>
          <Button onPress={close}>Cancel</Button>
          <Button
            look="primary"
            isPending={isSaving}
            off={off}
            onPress={() => {
              said.current = true
              onRetire(seen)
            }}
          >
            Retire {name}
          </Button>
        </>
      }
      {...(returnTo && { returnTo })}
    >
      <div className="agent-retire">
        <Portrait name={name} face={crew.portrait} size={52} silent />
        <div>
          <h2><Words>{`Retire ${name}?`}</Words></h2>
          {back.length + stays.length + checks.length === 0 && (
            <p><Words>{`${name} has no issue now, so none goes back to To do.`}</Words></p>
          )}
          {back.length > 0 && (
            <p>
              <strong><Words>{`${name} is working on ${someOf(back)}.`}</Words></strong>{' '}
              <Words>{`${back.length === 1 ? 'It goes' : 'They go'} back to To do, with a note on how far ${name} got.`}</Words>
            </p>
          )}
          {stays.length > 0 && (
            <p>
              <Words>{`${back.length > 0 ? 'It also' : name} has ${someOf(stays)}. ${stays.length === 1 ? 'That one stays where it is, and nobody has it' : 'Those stay where they are, and nobody has them'} then.`}</Words>
            </p>
          )}
          {checks.length > 0 && (
            <p><Words>{`${back.length + stays.length > 0 ? 'It' : name} is checking ${someOf(checks)}. Somebody else has to do that then.`}</Words></p>
          )}
          {owns.length > 0 && <p>{someOf(owns)} {owns.length === 1 ? 'loses its' : 'lose their'} owner.</p>}
          <p>It can’t sign on any more, from this moment on. Its name stays on everything that it did.</p>
        </div>
      </div>
    </Dialog>
  )
}
