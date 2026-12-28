import { useState } from 'react'
import { Button } from '../parts/button.tsx'
import { NotSavedBar, NotSavedList, type NotSavedLine } from '../parts/not-saved.tsx'
import { Part, Row } from './part.tsx'

const nothing = () => undefined
const lines: NotSavedLine[] = [
  {
    id: 1,
    what: 'The title of TST-14',
    says: 'A title can have 300 characters at most.',
    texts: [{ name: 'title', text: 'Two agents can’t claim the same issue, '.repeat(9) }],
    onAgain: nothing,
    onDrop: nothing,
  },
  {
    id: 2,
    what: 'The description of TST-9',
    says: 'TST-9 has another description by now, so nothing was saved. Look at what is there now, then decide.',
    texts: [{ name: 'description', text: 'Each window says what it doesn’t have.\n\nNothing goes without a word.' }],
    onBoth: nothing,
    onDrop: nothing,
  },
  {
    id: 3,
    what: 'A new issue',
    says: 'Kept only in this window until Nonlinear answers.',
    texts: [
      { name: 'title', text: 'Say who has it' },
      { name: 'description', text: 'And since when. '.repeat(80) },
    ],
  },
]

export function NotSaved() {
  const [isOpen, setOpen] = useState(false)
  const open = () => {
    setOpen(true)
  }
  return (
    <Part name="Not saved">
      <Row name="Somebody has to decide">
        <NotSavedBar count={1} waiting={0} onLook={open} />
      </Row>
      <Row name="Nonlinear is away">
        <NotSavedBar count={0} waiting={1} onLook={open} />
      </Row>
      <Row name="Both">
        <NotSavedBar count={2} waiting={3} onLook={open} />
      </Row>
      <Row name="The list">
        <Button onPress={open}>All that isn’t saved</Button>
      </Row>
      <NotSavedList
        lines={lines}
        isOpen={isOpen}
        onClose={() => {
          setOpen(false)
        }}
      />
    </Part>
  )
}
