import { useEffect, useEffectEvent, useState } from 'react'
import { Button } from '../../parts/button.tsx'
import type { Anchor, ReturnTo } from '../../parts/hanging.ts'
import { listed } from '../../parts/listed.ts'
import { Ask } from '../../parts/popup.tsx'
import { toast } from '../../parts/toast.tsx'
import { hadOf } from '../../store/ops.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { Known } from './view.ts'
import { Face, issues, whoName } from './words.tsx'

/** Who has some of them, one after the other: "agent-a has TST-14". */
export function claimsOf(rows: readonly IssueRow[]) {
  const by = new Map<string, string[]>()
  for (const { id, claim } of rows) if (claim) by.set(claim.crew, [...(by.get(claim.crew) ?? []), id])
  return [...by].map(([crew, ids]) => ({ crew, ids }))
}

interface TrashQuestionProps {
  /** As they are now. */
  rows: readonly IssueRow[]
  known: Known
  onYes: () => void
  onClose: () => void
  off?: string | undefined
  anchor: Anchor
  isOpen: boolean
  returnTo: ReturnTo
  side?: 'top end'
}

/** The question before issues go to the trash, wherever it is asked: from the bar over several,
    and after the command menu. It says whose claims end. If somebody takes one of the issues
    meanwhile, that is another question, and a press that comes just then would end a claim that
    nobody read about. So it goes, and says so. */
export function TrashQuestion({ rows, known, onYes, onClose, off, isOpen, ...where }: TrashQuestionProps) {
  const now = JSON.stringify(rows.map(({ id, claim }) => [id, hadOf(claim)]))
  /** What it was about when it opened. */
  const [asked, setAsked] = useState<string>()
  if (isOpen !== (asked !== undefined)) setAsked(isOpen ? now : undefined)
  const isOther = isOpen && asked !== undefined && asked !== now
  const goes = useEffectEvent(() => {
    toast({ text: 'Nothing went to the trash.', note: 'Something changed while you were asked. Look again, and then decide.' })
    onClose()
  })
  useEffect(() => {
    if (isOther) goes()
  }, [isOther])

  const [first, ...others] = rows
  const isOne = others.length === 0
  const them = isOne ? 'it' : 'them'
  return (
    <Ask
      {...where}
      title={`Put ${isOne ? (first?.id ?? 'it') : issues(rows.length)} in the trash?`}
      about={isOne ? (first?.title ?? '') : rows.map(({ id, claim }) => rows.length > 3 && claim ? `${id} (${whoName(claim.crew)})` : id)}
      width={348}
      isOpen={isOpen}
      onClose={onClose}
      answers={
        <>
          <Button
            look="primary"
            off={off}
            onPress={() => {
              onClose()
              onYes()
            }}
          >
            Put in the trash
          </Button>
          <Button onPress={onClose}>Keep {them}</Button>
        </>
      }
    >
      {rows.length > 3 && rows.some(({ claim }) => claim) && <span>All claims on these issues end. Each agent is told at its next step.</span>}
      {rows.length <= 3 && claimsOf(rows).map(({ crew, ids }) => (
        <span key={crew} className="issue-several-claim">
          <Face name={crew} known={known} size={22} />
          <span>
            <strong>{whoName(crew)} has {listed(ids)}.</strong> {ids.length > 1 ? 'Its claims end' : 'Its claim ends'}, and {whoName(crew)} is told at its next step.
          </span>
        </span>
      ))}
      <span className="issue-several-back">You can take {them} out of the trash again.</span>
    </Ask>
  )
}
