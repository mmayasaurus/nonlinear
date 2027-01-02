import { useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button } from '../../parts/button.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { Panel } from './panel.tsx'
import { YourAgents } from './share.tsx'

/** Says of a page that only the owner sees it, and lets them share it right there. */
export function OnlyMe({ onSome, ...sharing }: Omit<Parameters<typeof YourAgents>[0], 'look'> & { onSome?: (() => void) | undefined }) {
  const [isOpen, setOpen] = useState(false)
  // It goes once the page is shared, and that is always what somebody chose, here or in another window.
  const box = useGoesAway<HTMLElement>(sharing.returnTo)
  return (
    <Panel ref={box} label="Who can see this page">
      <div className="docs-only-me">
        <Icon name="person" />
        <span><strong>Only you see this page.</strong> Agents can’t access it.</span>
        <Button
          size="snug"
          again
          aria-expanded={isOpen}
          onPress={() => {
            setOpen(!isOpen)
          }}
        >
          Share…
        </Button>
      </div>
      {isOpen && <div className="docs-only-me-share"><YourAgents {...sharing} look="bar" />{onSome && <Button look="text" onPress={onSome}>Choose single agents…</Button>}</div>}
    </Panel>
  )
}
