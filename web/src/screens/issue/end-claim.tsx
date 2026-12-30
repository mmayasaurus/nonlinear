import { Button } from '../../parts/button.tsx'
import type { Anchor, ReturnTo } from '../../parts/hanging.ts'
import { Ask } from '../../parts/popup.tsx'
import type { StatusView } from '../../wire/StatusView.ts'

// The question before a claim ends, wherever it is asked: on the page of the issue, and after the
// command menu.

export interface Ending {
  crew: string
  /** `check`: only the check ends. */
  kind: string
  /** The status of the issue, by its name. */
  status: string
  statusKind: string
}

/** What ending the claim does to the issue. Only work that is in progress goes back: a check
    that ends leaves the issue where it is, and so does work in any other status. */
export function afterTheEnd({ crew, kind, status, statusKind }: Ending, statuses: readonly StatusView[]): string {
  if (kind === 'check') return `The issue stays in ${status}.`
  const todo = statuses.find((one) => one.kind === 'todo')?.name ?? 'To do'
  return `The issue ${statusKind === 'progress' ? `goes back to ${todo}` : `stays in ${status}`}, and what ${crew} found out stays with it.`
}

interface EndClaimQuestionProps {
  ending: Ending
  /** Those of its team, for their names. */
  statuses: readonly StatusView[]
  /** Who is to get the issue instead. */
  to?: string | null
  /** The issue that it is about. */
  about: string
  onYes: () => void
  onClose: () => void
  /** It is on its way already. */
  isPending?: boolean
  off?: string | undefined
  anchor: Anchor
  isOpen: boolean
  returnTo: ReturnTo
  side?: 'bottom end'
}

export function EndClaimQuestion({ ending, statuses, to = null, about, onYes, onClose, isPending = false, off, ...where }: EndClaimQuestionProps) {
  const { crew } = ending
  return (
    <Ask
      {...where}
      title={to === null ? `End ${crew}’s claim?` : `Give it to ${to}, and end ${crew}’s claim?`}
      about={about}
      width={300}
      onClose={onClose}
      answers={
        <>
          <Button
            look="primary"
            isPending={isPending}
            off={off}
            onPress={() => {
              onClose()
              onYes()
            }}
          >
            {to === null ? 'End the claim' : `Give it to ${to}`}
          </Button>
          <Button onPress={onClose}>Leave it</Button>
        </>
      }
    >
      {to === null ? afterTheEnd(ending, statuses) : `What ${crew} found out stays with it.`} {crew} is told at its next step.
    </Ask>
  )
}
