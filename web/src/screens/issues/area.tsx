import { useState, type RefObject } from 'react'
import { NameAsk } from '../templates/templates.tsx'

/** An area is the text on the issue. There is no separate list to update. */
export function AreaAsk({ anchor, returnTo, onChoose, onClose, off, kept }: {
  anchor: RefObject<HTMLElement | null>
  returnTo: () => HTMLElement | null
  onChoose: (area: string) => void
  onClose: () => void
  off?: string | undefined
  /** What was typed, and how it changes, of a place that stays when this closes. So "Cancel" keeps it. */
  kept?: [name: string, setName: (name: string) => void]
}) {
  const own = useState('')
  const [name, setName] = kept ?? own
  return (
    <NameAsk title="New area" act="Use area" anchor={anchor} returnTo={returnTo}
      name={name} onName={setName} isSending={false} problem={undefined} off={off}
      isOpen onOpenChange={(open) => { if (!open) onClose() }}
      onDone={() => {
        const area = name.trim()
        if (!area || off !== undefined) return
        onChoose(area)
        setName('')
        onClose()
      }}
    />
  )
}
