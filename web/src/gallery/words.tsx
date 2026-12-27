import { useEffect, useState } from 'react'
import { Flag, PriorityMark } from '../icons/marks.tsx'
import { Portrait } from '../icons/portraits.tsx'
import { Ago, Day, Lasting, Overdue, When } from '../parts/ago.tsx'
import { BothValues } from '../parts/both-values.tsx'
import { Button } from '../parts/button.tsx'
import { Dialog } from '../parts/dialog.tsx'
import { Empty } from '../parts/empty.tsx'
import { Field } from '../parts/field.tsx'
import { Keys } from '../parts/keys.tsx'
import { toast } from '../parts/toast.tsx'
import { Part, Row } from './part.tsx'

const started = Date.now()
const dayOf = (at: number) => new Date(at).toLocaleDateString('sv')
const minutes = [0, 1, 12, 59, 60, 200, 1440, 4000, 60_000]

const same =
  'Today an agent checks who owns an issue, then takes it. If two do that at the same moment, both think they won. Make it one step: the first agent gets the issue and the second is told who has it. '

type Open = 'title' | 'form' | 'long' | 'short' | 'text' | null

export function Words() {
  const [open, setOpen] = useState<Open>(null)
  const close = () => {
    setOpen(null)
  }
  // Agents go on while somebody is at a toast.
  useEffect(() => {
    const more = () => {
      for (const n of [1, 2, 3]) toast({ text: `Another thing happened, ${String(n)}` })
    }
    window.addEventListener('gallery-toasts', more)
    return () => {
      window.removeEventListener('gallery-toasts', more)
    }
  }, [])
  const opens = (what: Open, name: string) => (
    <Button
      onPress={() => {
        setOpen(what)
      }}
    >
      {name}
    </Button>
  )
  return (
    <>
      <Part name="Times and keys">
        <Row name="Ago">
          {minutes.map((ago) => (
            <Ago key={ago} at={started - ago * 60_000} />
          ))}
        </Row>
        <Row name="Ago, short">
          {minutes.map((ago) => (
            <Ago key={ago} at={started - ago * 60_000} short />
          ))}
        </Row>
        <Row name="Lasting">
          {minutes.map((ago) => (
            <Lasting key={ago} since={started - ago * 60_000} />
          ))}
        </Row>
        <Row name="When">
          {minutes.map((ago) => (
            <When key={ago} at={started - ago * 60_000} />
          ))}
        </Row>
        <Row name="When, its forms">
          {(['day', 'on', 'time', 'at', 'line', 'date'] as const).map((form) => (
            <When key={form} at={started} form={form} />
          ))}
          <span>
            Full again <When at={started + 4000 * 60_000} form="at" />
          </span>
        </Row>
        <Row name="Days">
          <Day on={dayOf(started)} />
          <Day on={dayOf(started + 3 * 1440 * 60_000)} />
          <Flag kind="overdue">
            <Overdue on={dayOf(started - 2 * 1440 * 60_000)} />
          </Flag>
        </Row>
        <Row name="Keys">
          <Keys press={['⌘', 'K']} />
          <Keys press={['G', 'W']} />
          <Keys press={['Esc']} />
          <Keys press={['←', '↑', '↓', '→']} />
        </Row>
      </Part>

      <Part name="Dialogs">
        <Row name="Over everything">
          {opens('title', 'A dialog')}
          {opens('form', 'With buttons')}
          {opens('text', 'With a long text')}
          {opens('long', 'Both values, long')}
          {opens('short', 'Both values, short')}
        </Row>
        <Dialog
          title="Shortcuts"
          sub="They do nothing while you type."
          close="Close"
          isOpen={open === 'title'}
          onClose={close}
        >
          <Keys press={['C']} /> makes a new issue.
        </Dialog>
        <Dialog
          title="Add an account"
          sub="Another account for the same program stays signed in beside the first."
          isOpen={open === 'form'}
          onClose={close}
          note="It gets a folder of its own, which isn’t in your backups."
          actions={
            <>
              <Button onPress={close}>Cancel</Button>
              <Button look="primary" onPress={close}>
                Add and sign in…
              </Button>
            </>
          }
        >
          <Field label="What do you want to call it?" defaultValue="Account 3" width={300} />
        </Dialog>
        <Dialog
          title="Remove these for good?"
          isOpen={open === 'text'}
          onClose={close}
          actions={
            <>
              <Button onPress={close}>Cancel</Button>
              <Button look="danger" onPress={close}>
                Remove 5 things for good
              </Button>
            </>
          }
        >
          {Array.from({ length: 40 }, (_, i) => (
            <p key={i}>Line {i + 1} of a text that doesn’t fit into the window.</p>
          ))}
        </Dialog>
        <BothValues
          title="agent-a changed the description while you were writing"
          isOpen={open === 'long'}
          onClose={close}
          texts={[
            {
              title: 'There now',
              note: 'agent-a, 1 minute ago',
              face: <Portrait name="agent-a" face="sheep-white" size={32} silent />,
              text: `${same}The database decides who was first, so it also holds when the app closes halfway.`,
              press: 'Keep what’s there',
              onPress: close,
            },
            {
              title: 'Yours',
              note: 'Not saved yet',
              face: <Portrait name="The owner" owner size={32} silent />,
              text: `${same}Also tell the second one what else is free, so that it doesn’t stand still.`,
              press: 'Use mine',
              onPress: close,
            },
          ]}
          onBoth={() => {
            close()
            toast({ text: 'Both are in' })
          }}
        />
        <BothValues
          title="agent-a changed the priority just before you"
          sub="It was Urgent when you opened the menu."
          isOpen={open === 'short'}
          onClose={close}
          answers={[
            {
              press: 'Keep High',
              note: 'agent-a set it 1 minute ago.',
              icon: <PriorityMark level={2} size={20} silent />,
              onPress: close,
            },
            {
              press: 'Change it to Medium',
              note: 'That’s what you picked just now.',
              icon: <PriorityMark level={3} size={20} silent />,
              onPress: close,
            },
          ]}
        />
      </Part>

      <Part name="Toasts">
        <Row name="At the bottom">
          <Button
            onPress={() => {
              toast({ text: 'TST-14 is in To do now.' })
            }}
          >
            Something happened
          </Button>
          <Button
            onPress={() => {
              toast({
                text: 'The label “Database” is off again.',
                action: { name: 'Undo that', icon: 'undo', onPress: () => toast({ text: 'It is back.' }) },
              })
            }}
          >
            With something to press
          </Button>
          <Button
            onPress={() => {
              toast({
                text: 'This couldn’t be saved: Nonlinear isn’t running. Your text is still here.',
                icon: 'blocked',
                stays: true,
              })
            }}
          >
            One that stays
          </Button>
          <Button
            onPress={() => {
              toast({
                text: 'TST-23 is WEB-31 now, in Website.',
                note: 'Its label “Screens” and its project stayed behind.',
                action: { name: 'Open it', onPress: () => toast({ text: 'It would open' }) },
              })
            }}
          >
            With a second line
          </Button>
          <Button
            onPress={() => {
              toast({ text: 'TST-14 didn’t move.', note: 'agent-a has this. Only it can hand it over.', wrong: true })
            }}
          >
            Something was refused
          </Button>
          <Button
            onPress={() => {
              for (let i = 1; i <= 7; i++) toast({ text: `TST-${String(i)} couldn’t be saved.`, wrong: true, stays: true })
            }}
          >
            Seven that stay
          </Button>
        </Row>
      </Part>

      <Part name="Nothing to show">
        <div className="gallery-two">
          <Empty
            icon="pr"
            title="Sign in to GitHub first"
            actions={<Button look="primary">Sign in…</Button>}
            note="The sign-in is GitHub’s own and opens in Terminal. This page changes by itself when you are done."
          >
            Nonlinear asks GitHub through GitHub’s own program, <strong>gh</strong>. It is on this Mac,
            but nobody is signed in to it.
          </Empty>
          <Empty title="agent-a has nothing now.">
            Give it an issue from that issue’s page, or let it take one when it is back.
          </Empty>
        </div>
      </Part>
    </>
  )
}
