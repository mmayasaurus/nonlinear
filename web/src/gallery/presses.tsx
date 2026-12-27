import { useEffect, useState } from 'react'
import { Button } from '../parts/button.tsx'
import { Answer } from '../parts/choices.tsx'
import { Dialog } from '../parts/dialog.tsx'
import { Field } from '../parts/field.tsx'
import { TextLink } from '../parts/link.tsx'
import { Menu, MenuItem } from '../parts/menu.tsx'
import { Popup } from '../parts/popup.tsx'
import { restPresses } from '../parts/press.ts'
import { Tick } from '../parts/tick.tsx'
import { usualLook, useLook } from '../theme/look.ts'
import { Part, Row } from './part.tsx'
import './gallery.css'

const retired = ['agent-a', 'agent-b', 'agent-c', 'agent-d']
const steps = ['Your name', 'Your team', 'Backups', 'Ready'] as const

/** A press on what has just come up under the pointer: `gallery.html?only=press`. Every scene
    is something that a screen does: a line goes and the next one moves up, a button takes the
    place of another, a step takes the place of a step, an agent changes what is asked.

    `?slow=300` makes the made-up server take that long. The tests say what an agent does with
    the events `gallery-agent-answers`, `gallery-agent-words`, `gallery-agent-asks` (a question
    comes by itself, over the whole screen), `gallery-agent-counts` (one more waits) and
    `gallery-agent-leads` (the link with the number leads somewhere else) and
    `gallery-agent-takes` (the first line goes from a list that draws its lines anew: from the
    one with buttons if it says `buttons`). */
export function Presses() {
  useLook({ ...usualLook, mode: 'light' })
  const slow = Number(new URLSearchParams(window.location.search).get('slow') ?? 0)
  const [did, setDid] = useState<readonly string[]>([])
  const say = (what: string) => {
    setDid((now) => [...now, what])
  }
  /** As a server does it: the screen changes when the answer is there. */
  const later = (change: () => void) => {
    if (slow === 0) change()
    else setTimeout(change, slow)
  }

  const [away, setAway] = useState(retired)
  const [isOpen, setOpen] = useState(false)
  const [signIn, setSignIn] = useState('Sign in…')
  const [step, setStep] = useState(0)
  const [sameStep, setSameStep] = useState(0)
  const [isPassedOn, setPassedOn] = useState(false)
  const [count, setCount] = useState(0)
  const [isTicked, setTicked] = useState(false)
  const [words, setWords] = useState('Two words')
  const [opened, setOpened] = useState<'by a press' | 'by itself' | null>(null)
  const [note, setNote] = useState('')
  const [waiting, setWaiting] = useState(3)
  const [leadsTo, setLeadsTo] = useState('#waiting')
  const [anew, setAnew] = useState(['one', 'two', 'three'])
  const [anewWithButtons, setAnewWithButtons] = useState(['one', 'two', 'three'])

  useEffect(() => {
    const listening = new AbortController()
    window.addEventListener('gallery-agent-answers', () => {
      setPassedOn(true)
    }, listening)
    window.addEventListener('gallery-agent-words', () => {
      setSignIn('Open it again')
    }, listening)
    window.addEventListener('gallery-agent-asks', () => {
      setOpened('by itself')
    }, listening)
    window.addEventListener('gallery-agent-counts', () => {
      setWaiting((now) => now + 1)
    }, listening)
    // One list at a time, or the other one would move under the pointer.
    window.addEventListener('gallery-agent-takes', (event) => {
      if ((event as CustomEvent<string>).detail === 'buttons') setAnewWithButtons((now) => now.slice(1))
      else setAnew((now) => now.slice(1))
    }, listening)
    window.addEventListener('gallery-agent-leads', () => {
      setLeadsTo('#elsewhere')
    }, listening)
    return () => {
      listening.abort()
    }
  }, [])

  return (
    <main className="gallery" tabIndex={-1}>
      <h1>Gallery: a press on what has just come up</h1>
      <Part name="What was pressed">
        <ol aria-label="What was pressed" className="gallery-pressed">
          {did.map((what, i) => (
            // They only ever get more, so each stays where it is.
            <li key={i}>{what}</li>
          ))}
        </ol>
        <Row name="To begin anew">
          <Button
            onPress={() => {
              setDid([])
              setAway(retired)
              setOpen(false)
              setSignIn('Sign in…')
              setStep(0)
              setSameStep(0)
              setPassedOn(false)
              setCount(0)
              setOpened(null)
              setAnew(['one', 'two', 'three'])
              setAnewWithButtons(['one', 'two', 'three'])
            }}
          >
            Begin anew
          </Button>
        </Row>
      </Part>

      <Part name="A line goes, and the next one moves up">
        <ul className="gallery-press-lines" aria-label="Retired">
          {away.map((name) => (
            <li key={name} data-key={name}>
              <span>{name}</span>
              <Button
                label={`Bring back ${name}`}
                onPress={() => {
                  say(`bring back ${name}`)
                  later(() => {
                    setAway((now) => now.filter((one) => one !== name))
                  })
                }}
              >
                Bring back
              </Button>
            </li>
          ))}
        </ul>
      </Part>

      <Part name="A button takes the place of another">
        <Row name="Another element">
          {isOpen ? (
            <Button
              key="again"
              onPress={() => {
                say('open it again')
              }}
            >
              Open it again
            </Button>
          ) : (
            <Button
              key="first"
              onPress={() => {
                say('sign in')
                later(() => {
                  setOpen(true)
                })
              }}
            >
              Sign in…
            </Button>
          )}
        </Row>
        <Row name="The same element with other words">
          <Button
            onPress={() => {
              say(signIn === 'Sign in…' ? 'sign in' : 'open it again')
              later(() => {
                setSignIn('Open it again')
              })
            }}
          >
            {signIn}
          </Button>
        </Row>
      </Part>

      <Part name="A step takes the place of a step">
        <Row name="Each step is new on the page">
          <div key={step} className="gallery-press-step">
            <strong>{steps[step]}</strong>
            <Button
              look="primary"
              onPress={() => {
                say(`continue from ${String(step)}`)
                later(() => {
                  setStep((now) => Math.min(now + 1, steps.length - 1))
                })
              }}
            >
              Continue
            </Button>
          </div>
        </Row>
        <Row name="The same buttons, and the screen says so">
          <div className="gallery-press-step">
            <strong>{steps[sameStep]}</strong>
            <Button
              look="primary"
              onPress={() => {
                say(`go on from ${String(sameStep)}`)
                later(() => {
                  restPresses()
                  setSameStep((now) => Math.min(now + 1, steps.length - 1))
                })
              }}
            >
              Go on
            </Button>
          </div>
        </Row>
      </Part>

      <Part name="An agent changes what is asked">
        <div className="gallery-press-answers">
          {isPassedOn ? (
            // Each is another thing than the one whose place it takes, and as high.
            <>
              <Answer
                key="yes"
                note="The answer stays as it is."
                onPress={() => {
                  say('yes, I said that')
                }}
              >
                Yes, I said that
              </Answer>
              <Answer
                key="no"
                note="The question is open again."
                onPress={() => {
                  say('that is not what I said')
                  later(() => {
                    setPassedOn(false)
                  })
                }}
              >
                That’s not what I said
              </Answer>
            </>
          ) : (
            <>
              <Answer
                key="keep"
                note="Nothing is lost for a day."
                onPress={() => {
                  say('keep them for a day')
                }}
              >
                Keep them for a day
              </Answer>
              <Answer
                key="remove"
                note="The folder is empty at once."
                onPress={() => {
                  say('remove them right away')
                }}
              >
                Remove them right away
              </Answer>
            </>
          )}
        </div>
      </Part>

      <Part name="What a press beside it closes">
        <Row name="Each opens something">
          <Button
            onPress={() => {
              say('opened a window')
              setOpened('by a press')
            }}
          >
            Open a window
          </Button>
          <Menu label="Things to do" button={<Button>Open a menu</Button>}>
            <MenuItem
              onAction={() => {
                say('did it')
              }}
            >
              Do it
            </MenuItem>
            <MenuItem
              onAction={() => {
                say('did something else')
              }}
            >
              Do something else
            </MenuItem>
          </Menu>
          <Popup label="A note" button={<Button>Open a note</Button>}>
            <Field label="A note" value={note} onChange={setNote} />
          </Popup>
        </Row>
        <Dialog
          title={opened === 'by itself' ? 'An agent asks something' : 'A window'}
          role={opened === 'by itself' ? 'alertdialog' : 'dialog'}
          width={320}
          isOpen={opened !== null}
          close="Close"
          onClose={() => {
            say('closed the window')
            setOpened(null)
          }}
        >
          It closes by a press beside it.
        </Dialog>
      </Part>

      <Part name="The same element is another line now">
        {/* As a list does that draws only what is in sight: the element stays, and is the next
            line. Only `data-key` says so. */}
        <Row name="The line takes the press">
          <div role="listbox" aria-label="Lines that are drawn anew" className="gallery-press-lines">
            {anew.map((name, i) => (
              <div
                // By its place on purpose: the element stays when the line before it goes.
                key={i}
                role="option"
                aria-selected={false}
                tabIndex={0}
                data-key={name}
                onClick={() => {
                  say(`took ${name}`)
                }}
                onKeyDown={({ key }) => {
                  if (key === 'Enter') say(`took ${name}`)
                }}
              >
                A line
              </div>
            ))}
          </div>
        </Row>
        <Row name="A button in the line does">
          <ul className="gallery-press-lines" aria-label="Lines with a button that are drawn anew">
            {anewWithButtons.map((name, i) => (
              <li key={i} data-key={name}>
                <span>A line</span>
                <Button
                  onPress={() => {
                    say(`took ${name} by its button`)
                  }}
                >
                  Take
                </Button>
              </li>
            ))}
          </ul>
        </Row>
      </Part>

      <Part name="A number that changes by itself">
        <Row name="It leads to the same">
          <TextLink href={leadsTo}>{`Waiting on you ${String(waiting)}`}</TextLink>
          <Button
            again
            onPress={() => {
              say('only what is stuck')
            }}
          >
            {`Stuck ${String(waiting)}`}
          </Button>
        </Row>
        <Row name="It is another thing">
          <Button
            onPress={() => {
              say(`stop run ${String(waiting)}`)
            }}
          >
            {`Stop run ${String(waiting)}`}
          </Button>
        </Row>
      </Part>

      <Part name="What is meant twice">
        <Row name="Pressed again and again">
          <Button
            again
            onPress={() => {
              setCount(count + 1)
              say(`one more: ${String(count + 1)}`)
            }}
          >
            One more
          </Button>
          <Button
            again
            label="Show more"
            onPress={() => {
              setCount(count + 1)
              say(`shown: ${String(count + 1)}`)
            }}
          >
            {`Show ${String(20 - count)} more`}
          </Button>
          <Button
            onPress={() => {
              say('once')
            }}
          >
            Only once
          </Button>
          <TextLink href="#on">A way on</TextLink>
          <Tick
            label="A box to tick"
            isSelected={isTicked}
            onChange={(now) => {
              setTicked(now)
              say(now ? 'ticked' : 'not ticked')
            }}
          />
        </Row>
        <Row name="A double press marks a word, also in a line that takes a press">
          <Field label="Words" hideLabel value={words} onChange={setWords} width={240} />
          <div data-takes-press>
            <Field label="Words in a line" hideLabel value={words} onChange={setWords} width={240} />
          </div>
        </Row>
      </Part>
    </main>
  )
}
