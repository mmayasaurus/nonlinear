import type { ReactNode, Ref } from 'react'
import { Button } from '../../parts/button.tsx'
import { useStaysShown } from '../../parts/stays-shown.ts'
import type { ChatWriting } from './from-chats.ts'
import { ABOUT, askAbout, goToLine } from './talk.tsx'
import './plan.css'

/** A page with the panel beside it. In a small window there is no room for both, and the panel
    stands over the page until it is closed. */
export function Beside({ children, panel }: { children: ReactNode; panel: ReactNode }) {
  const isOpen = panel !== null && panel !== undefined && panel !== false
  const box = useStaysShown<HTMLDivElement>()
  return (
    <div ref={box} className="lead-beside" data-open={isOpen || undefined}>
      <div className="lead-page">{children}</div>
      {panel}
    </div>
  )
}

interface AskAboutProps {
  isOpen: boolean
  /** The `id` of the `Talk` panel that this opens, for `aria-controls` while it is open. */
  panelId?: string | undefined
  /** `pressAsk`. */
  onPress: () => void
  ref?: Ref<HTMLButtonElement>
}

/** What a press on "Ask about this" does. `issue`: that of the page, or `null`. If the panel is open
    and the line is about another issue, or about none, the press asks about this one. Only the next
    one closes. */
export function pressAsk({ isOpen, issue, writing, onOpen, onClose }: { isOpen: boolean; issue: string | null; writing: Pick<ChatWriting, 'write' | 'drafts'>; onOpen: () => void; onClose: () => void }) {
  const isAsked = issue === null || writing.drafts[ABOUT]?.text === issue
  if (isOpen && isAsked) {
    onClose()
    return
  }
  if (issue !== null) askAbout(writing, issue)
  if (!isOpen) onOpen()
  goToLine()
}

/** Opens the panel, and closes it again. For the head of a project and of an issue. */
export function AskAbout({ isOpen, panelId, onPress, ref }: AskAboutProps) {
  return (
    <span className="lead-ask">
      <Button
        icon="comment"
        compactIcon
        label="Ask about this"
        aria-expanded={isOpen}
        {...(isOpen && panelId !== undefined && { 'aria-controls': panelId })}
        onPress={onPress}
        {...(ref && { ref })}
      >
        Ask about this
      </Button>
    </span>
  )
}
