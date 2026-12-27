import { useState } from 'react'
import type { Does } from '../keys.ts'
import { Button } from '../parts/button.tsx'
import { Shortcuts } from '../screens/shortcuts/shortcuts.tsx'
import { useShortcuts } from '../screens/shortcuts/use-shortcuts.ts'
import { Part, Row } from './part.tsx'

type Open = 'shortcuts' | null

/** New issue, the command menu, search, and the list of shortcuts, with made-up issues. */
export function NewAndFind() {
  const [open, setOpen] = useState<Open>(null)
  const [last, setLast] = useState<Does | null>(null)
  const close = () => {
    setOpen(null)
  }
  // The gallery has much else in it that takes keys. So they count only for whoever turned
  // them on.
  const [listens, setListens] = useState(false)
  useShortcuts(
    () => 'issue',
    (does) => {
      if (!listens) return false
      setLast(does)
      if (does === 'shortcuts') setOpen(does)
      return true
    },
  )
  return (
    <Part name="Screens: new, find and keys">
      <Row name="Screens">
        <Button
          onPress={() => {
            setOpen('shortcuts')
          }}
        >
          See all shortcuts
        </Button>
        <Button
          look="quiet"
          onPress={() => {
            setListens(!listens)
          }}
        >
          {listens ? 'Shortcuts count here' : 'Let shortcuts count'}
        </Button>
        <output aria-label="The last shortcut">{last}</output>
      </Row>
      <Shortcuts isOpen={open === 'shortcuts'} onClose={close} />
    </Part>
  )
}
