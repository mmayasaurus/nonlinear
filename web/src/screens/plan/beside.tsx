import type { ReactNode, Ref } from 'react'
import { Button } from '../../parts/button.tsx'
import './plan.css'

/** A page with the panel beside it. In a small window there is no room for both, and the panel
    stands over the page until it is closed. */
export function Beside({ children, panel }: { children: ReactNode; panel: ReactNode }) {
  const isOpen = panel !== null && panel !== undefined && panel !== false
  return (
    <div className="lead-beside" data-open={isOpen || undefined}>
      <div className="lead-page">{children}</div>
      {panel}
    </div>
  )
}

interface AskAboutProps {
  isOpen: boolean
  /** On the page of an issue its number goes into the line: `askAbout`. */
  onPress: () => void
  ref?: Ref<HTMLButtonElement>
}

/** Opens the panel, and closes it again. For the head of a project and of an issue. */
export function AskAbout({ isOpen, onPress, ref }: AskAboutProps) {
  return (
    <span className="lead-ask">
      <Button icon="comment" label="Ask about this" aria-expanded={isOpen} onPress={onPress} {...(ref && { ref })}>
        <span>Ask about this</span>
      </Button>
    </span>
  )
}
