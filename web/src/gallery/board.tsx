import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Portrait } from '../icons/portraits.tsx'
import { Button } from '../parts/button.tsx'
import { Dialog } from '../parts/dialog.tsx'
import { Field } from '../parts/field.tsx'
import { Menu, MenuItem, MenuSection, SubMenu } from '../parts/menu.tsx'
import { Picker } from '../parts/picker.tsx'
import { Ask, Popup } from '../parts/popup.tsx'
import { toast } from '../parts/toast.tsx'
import { Part } from './part.tsx'

const all = ['TST-1', 'TST-2', 'TST-3'] as const
type Card = (typeof all)[number]
const states = [
  { id: 'todo', name: 'To do' },
  { id: 'done', name: 'Done' },
]
const titles: Record<Card, string> = {
  'TST-1': 'Say who has it when a claim is refused',
  'TST-2': 'Show a refused claim in the history',
  'TST-3': 'Keep a claim while files change',
}

/** Cards as on a board, with everything that can hang on one. They move and go away while
    something is open, as they do when agents work: the tests say when, with an event. */
export function Board() {
  const [cards, setCards] = useState<readonly Card[]>(all)
  /** Which card asks. A screen knows that beside its cards, not in them. */
  const [asks, setAsks] = useState<Card | null>(null)
  const [open, setOpen] = useState<{ what: 'menu' | 'search' | 'ask' | 'dialog'; card: Card } | null>(null)
  const [status, setStatus] = useState('todo')
  /** The card that a key was pressed on. */
  const at = useRef<HTMLElement>(null)
  const list = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const does: Record<string, () => void> = {
      'gallery-first-last': () => {
        setCards(([first, ...others]) => (first ? [...others, first] : others))
      },
      'gallery-first-goes': () => {
        setCards((now) => now.slice(1))
      },
      // What an agent did can have waited for its turn, and get it right behind a key: here it
      // comes while that key is still being handled.
      'gallery-first-goes-with-the-next-key': () => {
        const goes = () => {
          flushSync(() => {
            setCards((now) => now.slice(1))
          })
        }
        window.addEventListener('keydown', goes, { once: true })
      },
      // The same while a press with the pointer is still being handled.
      'gallery-first-goes-with-the-next-press': () => {
        const goes = () => {
          flushSync(() => {
            setCards((now) => now.slice(1))
          })
        }
        window.addEventListener('pointerdown', goes, { once: true })
      },
      'gallery-all-back': () => {
        setCards(all)
      },
    }
    for (const [event, what] of Object.entries(does)) window.addEventListener(event, what)
    return () => {
      for (const [event, what] of Object.entries(does)) window.removeEventListener(event, what)
    }
  }, [])

  const close = () => {
    setOpen(null)
  }
  const first = () => list.current?.querySelector<HTMLElement>('[role=group]')
  const say = (text: string) => {
    toast({ text })
  }
  const menu = {
    label: open?.card ?? '',
    anchor: at,
    side: 'bottom start',
    onOpenChange: close,
    returnTo: first,
  } as const

  return (
    <Part name="On a card">
      <p>Press S, F, A, Q or D on a card.</p>
      <div className="gallery-cards" ref={list}>
        {cards.map((card) => (
          <div
            key={card}
            className="gallery-card"
            role="group"
            aria-label={card}
            tabIndex={0}
            onKeyDown={(event) => {
              const { key, target, currentTarget } = event
              // What is typed in something that hangs on it comes here too, although it
              // isn't in it on the page.
              if (!currentTarget.contains(target as Node) || !'sfaqd'.includes(key)) return
              // Or the letter would be written into the line to search with.
              event.preventDefault()
              at.current = currentTarget
              if (key === 's') setOpen({ what: 'menu', card })
              if (key === 'f') setOpen({ what: 'search', card })
              if (key === 'a') setOpen({ what: 'ask', card })
              if (key === 'd') setOpen({ what: 'dialog', card })
              if (key === 'q') setAsks(card)
            }}
          >
            <Inside
              card={card}
              asks={asks === card}
              onAnswer={(text) => {
                setAsks(null)
                if (text) say(text)
              }}
              onTrash={() => {
                setAsks(null)
                setCards((now) => now.filter((one) => one !== card))
              }}
              returnTo={first}
            />
          </div>
        ))}
      </div>
      <Menu {...menu} isOpen={open?.what === 'menu'}>
        <MenuSection label="Status" value={status} onChange={setStatus}>
          <MenuItem id="todo">To do</MenuItem>
          <MenuItem id="done">Done</MenuItem>
        </MenuSection>
        <MenuItem
          onAction={() => {
            say(`Flagged ${open?.card ?? ''}`)
          }}
        >
          Flag it
        </MenuItem>
        <SubMenu label="Give it to">
          <MenuItem
            onAction={() => {
              say(`agent-b has ${open?.card ?? ''}`)
            }}
          >
            agent-b
          </MenuItem>
        </SubMenu>
      </Menu>
      <Menu {...menu} isOpen={open?.what === 'search'} search="Find a label">
        <MenuItem>Database</MenuItem>
        <MenuItem
          onAction={() => {
            say('Screens is on it')
          }}
        >
          Screens
        </MenuItem>
      </Menu>
      <Ask
        title="Put it in the trash?"
        about={open ? `${open.card}, ${titles[open.card]}` : null}
        anchor={at}
        isOpen={open?.what === 'ask'}
        onClose={() => {
          close()
          // Only so that the tests see when this comes. A screen says nothing here: it is
          // closed, and that is all.
          say('Nothing changed')
        }}
        returnTo={first}
        answers={
          <Button
            look="danger"
            onPress={() => {
              close()
              setCards((now) => now.filter((one) => one !== open?.card))
            }}
          >
            Put it in the trash
          </Button>
        }
      />
      <Dialog
        label={`More about ${open?.card ?? ''}`}
        isOpen={open?.what === 'dialog'}
        onClose={close}
        close="Close"
        returnTo={first}
      >
        <div style={{ padding: 20 }}>
          <p>It hangs on no card, so it stays when the card goes.</p>
          <Picker label="Its status" none="Status" choices={states} value={status} onChange={setStatus} />
          <Picker label="Its owner" none="Owner" choices={states} value={status} onChange={setStatus} off="Only for now" />
        </div>
      </Dialog>
    </Part>
  )
}

/** The question belongs to the card, so it comes and goes with it. */
function Inside({
  card,
  asks,
  onAnswer,
  onTrash,
  returnTo,
}: {
  card: Card
  asks: boolean
  onAnswer: (says?: string) => void
  /** An answer of one's own that takes the card away, and its question with it. */
  onTrash: () => void
  returnTo: () => HTMLElement | null | undefined
}) {
  const box = useRef<HTMLDivElement>(null)
  // "Nobody" is one of the choices, so it goes in as one too.
  const [owner, setOwner] = useState('nobody')
  return (
    <div ref={box}>
      <small>{card}</small>
      <strong>{titles[card]}</strong>
      <div className="gallery-row">
        <Popup label={`Flags of ${card}`} width={200} returnTo={returnTo} button={<Button size="small">Flags of {card}</Button>}>
          <p style={{ padding: 12 }}>Flagged by you</p>
        </Popup>
        <Popup label={`Note on ${card}`} returnTo={returnTo} button={<Button size="small">Note on {card}</Button>}>
          <div style={{ padding: 14 }}>
            <Field label="Note" />
          </div>
        </Popup>
        <Picker
          label={`Owner of ${card}`}
          look="plain"
          none="Nobody"
          search="Find somebody"
          choices={[
            { id: 'nobody', name: 'Nobody' },
            { id: 'a', name: 'agent-a' },
            { id: 'b', name: 'agent-b' },
          ]}
          value={owner}
          onChange={setOwner}
          returnTo={returnTo}
        />
      </div>
      {/* This one isn't only closed, the whole of it comes and goes. */}
      {asks && (
        <Ask
          title="agent-a has this"
          about={`${card}, ${titles[card]}`}
          note="For 12 min"
          lead={<Portrait name="agent-a" size={32} silent />}
          anchor={box}
          isOpen
          onClose={() => {
            onAnswer('Left as it was')
          }}
          returnTo={returnTo}
          answers={
            <>
              <Button
                look="primary"
                onPress={() => {
                  onAnswer('Moved')
                }}
              >
                Move it, end the claim
              </Button>
              <Button look="danger" onPress={onTrash}>Put it in the trash</Button>
            </>
          }
        >
          In To do nobody works on it, so the claim ends.
        </Ask>
      )}
    </div>
  )
}
