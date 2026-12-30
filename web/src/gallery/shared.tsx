import { useEffect, useRef, useState, type ReactNode } from 'react'
import { StatusMark } from '../icons/marks.tsx'
import { Portrait } from '../icons/portraits.tsx'
import { Button } from '../parts/button.tsx'
import { DayPick } from '../parts/day-pick.tsx'
import { Dialog } from '../parts/dialog.tsx'
import { draftAfter, type Draft, type Drafting, type Sending } from '../parts/drafts.ts'
import { Empty } from '../parts/empty.tsx'
import { Field } from '../parts/field.tsx'
import { flagWords } from '../parts/flag-words.ts'
import { useGoesAway } from '../parts/hanging.ts'
import { useNextLine } from '../parts/lines.ts'
import { AllOff } from '../parts/off.tsx'
import { TextLink } from '../parts/link.tsx'
import { Menu, MenuItem, MenuSection } from '../parts/menu.tsx'
import { PageHead } from '../parts/page-head.tsx'
import { Picker } from '../parts/picker.tsx'
import { askKey, askOfDraft, Question } from '../parts/question.tsx'
import { Settings, SettingsLine } from '../parts/settings.tsx'
import { Title } from '../parts/title.tsx'
import { toast, Toasts } from '../parts/toast.tsx'
import { checkKey, checkOfDraft, OnlyYou, Verdict } from '../parts/verdict.tsx'
import { YouWereWriting } from '../parts/you-were-writing.tsx'
import { Around } from '../screens/shell/around.ts'
import { useLook } from '../theme/look.ts'
import type { AskView } from '../wire/AskView.ts'
import type { DoneMeans } from '../wire/DoneMeans.ts'
import type { Flag } from '../wire/Flag.ts'
import { asked as askedLook, howMany } from './asked.ts'
import { Part, Row } from './part.tsx'
import './gallery.css'

const asked = Date.UTC(2026, 11, 26, 14, 0)
const ask: AskView = {
  id: 12,
  issue: 'TST-14',
  crew: 'agent-a',
  question: 'What should happen to finished issues?\n\nThere are two ways:\n\n1. They stay for a day.\n2. They go at once.',
  choices: ['Keep them for a day\nGreyed out at the bottom, then gone.', 'Remove them right away\nYou can still find them on their issue.'],
  pick: 'Keep them for a day',
  reason: 'Keeping them makes it easy to change your mind.',
  meanwhile: 'I go on with the board.',
  asked_at: asked,
  answer: null,
  answered_at: null,
  reported_by: null,
  reopened_at: null,
  closed_itself: false,
}
const next: AskView = { ...ask, id: 13, question: 'Merge it now?', choices: ['Yes, merge it', 'No, wait'], pick: null, reason: null }
const beside: AskView = { ...next, id: 14, crew: 'agent-b', question: 'Delete the old backups?', choices: ['Yes, delete them', 'No, keep them'] }
const line = (id: number, text: string, isShown: boolean): DoneMeans => ({
  id,
  text,
  met_at: isShown ? asked : null,
  proof: null,
  by: isShown ? 'agent-a' : null,
  attachment: null,
  gone_file: null,
})
const means = [line(1, 'Two agents can’t claim the same issue', true), line(2, 'A claim ends by itself', true), line(3, 'The board says who has it', false)]
const files = ['notes.md', 'board.png', 'claims.rs', 'film.mov']
const flags: Flag[] = ['stuck', { blocked: { by: ['TST-21'] } }, { blocked: { by: ['TST-21', 'TST-3', 'TST-9'] } }, { same_files: { with: ['TST-3'] } }]
const long = 'Nobody can say in one line what this is about, so they went on and on. '.repeat(8).trim()
const tabs = [
  { id: 'plans', name: 'AI plans', href: '#plans' },
  { id: 'work', name: 'Work', href: '#work' },
] as const

/** A field that takes the focus in the moment it comes, before anything else can look. */
function takesFocus(one: HTMLInputElement | null) {
  one?.focus()
}

/** A server that is made up, with what `useSend` of the store gives. `?slow=300` makes it take
    that long, and `?refuse=1` makes it say no. What was sent to takes it away with its yes:
    `?over=with` in the very same turn, before the part has drawn anything, and `?over=before`
    halfway there, before the yes has come. */
function useMadeUp(say: (what: string) => void, goes?: () => void): Sending & { send: (what: string, then?: () => void) => void } {
  const asked = new URLSearchParams(window.location.search)
  const [slow, refuses, over] = [Number(asked.get('slow') ?? 0), asked.has('refuse'), asked.get('over')]
  const [state, setState] = useState<Sending>({ isSaving: false, refused: undefined })
  return {
    ...state,
    send: (what, then) => {
      setState({ isSaving: true, refused: undefined })
      const answer = () => {
        if (refuses) {
          setState({ isSaving: false, refused: 'Nonlinear stopped answering.' })
          return
        }
        if (over === 'with') goes?.()
        say(what)
        setState({ isSaving: false, refused: undefined })
        then?.()
      }
      if (over === 'before') setTimeout(() => goes?.(), slow / 2)
      if (slow === 0) answer()
      else setTimeout(answer, slow)
    },
  }
}

/** Words whose place has gone: `?lost=1` has two of them, and a draft of nothing but spaces,
    which is no draft. A number makes that many: `?lost=42`. `?lost=odd` has one with spaces
    around it, and one in two scripts. */
function lostDrafts(asked: string | null): Record<string, Draft> {
  const draft = (text: string): Draft => ({ from: '', text })
  const two = {
    'answer 7': draft('Only for an hour,\nand then for a day.'),
    'answer 8': draft('  \n '),
    'check 1766000000000': draft('The undo works on both'),
  }
  if (asked === 'odd') return { 'answer 5': draft('  It begins with two spaces,\n\nand ends with one. '), 'answer 6': draft('שלום עולם, זה מה שכתבתי (1) - 2.\nAnd this line is English (2).') }
  const count = howMany(asked)
  if (count === 0) return {}
  const more = Array.from({ length: Math.max(0, count - 2) }, (_, i) => [`answer ${String(100 + i)}`, draft(`Words number ${String(i + 3)}`)] as const)
  return { ...two, ...Object.fromEntries(more) }
}

type Server = ReturnType<typeof useMadeUp>

interface BoxProps {
  writing: Drafting
  off: string | undefined
  say: (what: string) => void
  /** The page shows that it is over. */
  onGone: () => void
  /** The one server of a page that does it wrong. */
  ofThePage: Server | undefined
}

/** A question as a screen puts it on a page: in a component of its own, which has its own
    `useSend()`. Where it is used it gets `key={askKey(ask)}`. So the no of the server to one
    answer never stands at another question, and two questions on one page don't turn each
    other off. */
function Asking({ ask, was, writing, off, say, onGone, ofThePage }: BoxProps & { ask: AskView; was: string | null }) {
  const own = useMadeUp(say, onGone)
  const sending = ofThePage ?? own
  return (
    <Question
      ask={ask}
      was={was}
      kept={new URLSearchParams(window.location.search).get('kept') === 'team' ? 'team' : 'project'}
      writing={writing}
      sending={sending}
      // Only here, where no store is. A screen asks its own: `answerOnItsWay(useUnsaved(), ask.id)`.
      onItsWay={undefined}
      off={off}
      face={<Portrait name={ask.crew ?? 'agent-a'} size={32} silent />}
      about={<TextLink href="#TST-14">TST-14, Two agents can’t claim the same issue</TextLink>}
      onAnswer={(answer, then) => {
        sending.send(`answer ${String(ask.id)}: ${answer}`, then)
      }}
    />
  )
}

/** A check, in the same way: its own `useSend()`, and `key={checkKey(issue, finishedAt)}`. */
function Checking({ issue, finishedAt, writing, off, say, onGone, ofThePage }: BoxProps & { issue: string; finishedAt: number }) {
  const own = useMadeUp(say, onGone)
  const sending = ofThePage ?? own
  return (
    <Verdict
      issue={{ id: issue, done_means: means }}
      finishedAt={finishedAt}
      writing={writing}
      sending={sending}
      // As above. A screen gives `checkOnItsWay(useUnsaved(), issue.id)`.
      onItsWay={undefined}
      off={off}
      onAccept={(text, then) => {
        sending.send(`accept ${issue}: ${text}`, then)
      }}
      onSendBack={(text, then) => {
        sending.send(`send back ${issue}: ${text}`, then)
      }}
    />
  )
}

/** What all screens share: `gallery.html?only=shared`. The question box and the verdict with a
    made-up server, words whose place has gone, where the focus goes when a line goes, keys of
    an input method, and the smaller parts.

    A question and a check each stand in a component of their own, with their own made-up
    server and a `key`, as a screen does it. `?two=1` puts a second question beside the first.
    `?plain=1` is a page that does it wrong, with one server and no `key`: the parts still
    begin anew by themselves. `gallery-all-off` turns everything off around both, as a window
    does that has lost Nonlinear. `?kept=team` is a question about an issue without a project.
    `?lines=never` is a list whose screen says that nobody here took a line away, and
    `?lines=stay` one that stays when its last line has gone.

    The tests say what an agent does with events: `gallery-ask-over`, `gallery-ask-next`
    (another question takes its place), `gallery-ask-again` (the same one is open again),
    `gallery-written` (something is written under the name of a draft), `gallery-changes` (an
    agent changes something, and a message with an Undo says so), `gallery-check-over`, `gallery-check-anew`, `gallery-check-other` (the check is about
    another issue), `gallery-file-goes` with the name of a file, `gallery-file-named` (a
    line goes, and a field for its new name comes in the same moment), and `gallery-box-goes`. */
export function Shared() {
  useLook(askedLook())
  const [did, setDid] = useState<readonly string[]>([])
  const say = (what: string) => {
    setDid((now) => [...now, what])
  }
  const given = new URLSearchParams(window.location.search)
  const off = given.has('off') ? 'Not while Nonlinear doesn’t answer' : undefined
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() => lostDrafts(given.get('lost')))
  /** As the store of the window keeps them: `putAway` asks what the draft says at that moment. */
  const keep = (name: string, to: (now: Draft | undefined) => Draft | null) => {
    setDrafts((now) => {
      const next = to(now[name])
      return { ...Object.fromEntries(Object.entries(now).filter(([key]) => key !== name)), ...(next && { [name]: next }) }
    })
  }
  const writing: Drafting = {
    drafts,
    write: (name, text) => {
      keep(name, (now) => ({ from: now?.from ?? '', text }))
    },
    putAway: (name, sent) => {
      keep(name, (now) => draftAfter(now, sent))
    },
    throwAway: (name) => {
      keep(name, () => null)
    },
  }
  const [isAsked, setAsked] = useState(true)
  const [asking, setAsking] = useState(ask)
  const [checked, setChecked] = useState('TST-14')
  const isPlain = given.has('plain')
  const [isAllOff, setAllOff] = useState(false)
  const changed = useRef(0)
  /** A change that has its Undo in a message. The undo of such a one is also in the history
      of its issue. */
  const change = () => {
    changed.current += 1
    toast({ text: `Change ${String(changed.current)} is done`, action: { name: 'Undo it', icon: 'undo', onPress: () => undefined } })
  }
  const [inWindow, setInWindow] = useState<readonly string[] | null>(null)
  const [isElsewhere, setElsewhere] = useState(false)
  const [again, setAgain] = useState<string | null>(null)
  const [finishedAt, setFinishedAt] = useState<number | null>(asked)
  const stopping = useMadeUp(say)
  const answering = useMadeUp(say)
  const checking = useMadeUp(say)
  const [left, setLeft] = useState(files)
  const [named, setNamed] = useState<string | null>(null)
  const [isWindow, setWindow] = useState(false)
  const [isBox, setBox] = useState(false)
  const [keys, setKeys] = useState<readonly string[]>([])
  const [has, setHas] = useState<number | null>(null)
  const [due, setDue] = useState<string | null>(null)
  const [isDue, setIsDue] = useState(false)
  const dueLine = useRef<HTMLDivElement>(null)
  const boxButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const listening = new AbortController()
    const on = (name: string, then: (detail: string) => void) => {
      window.addEventListener(name, (event) => {
        then((event as CustomEvent<string>).detail)
      }, listening)
    }
    on('gallery-ask-over', () => {
      setAsked(false)
    })
    on('gallery-changes', change)
    on('gallery-all-off', () => {
      setAllOff(true)
    })
    on('gallery-ask-next', () => {
      setAsking(next)
    })
    on('gallery-ask-again', () => {
      setAsking((now) => ({ ...now, reopened_at: asked + 60_000 }))
    })
    on('gallery-check-other', () => {
      setChecked('TST-15')
    })
    // "answer 7", or "answer 7: Other words" for words of the test's own.
    on('gallery-written', (said) => {
      const [name = '', text = 'New words in the same place'] = said.split(': ')
      keep(name, (now) => ({ from: now?.from ?? '', text }))
    })
    on('gallery-check-over', () => {
      setFinishedAt(null)
    })
    on('gallery-check-anew', () => {
      setFinishedAt(asked + 500_000_000)
    })
    on('gallery-file-goes', (name) => {
      setLeft((now) => now.filter((one) => one !== name))
    })
    on('gallery-file-named', (name) => {
      setLeft((now) => now.filter((one) => one !== name))
      setNamed(name)
    })
    on('gallery-box-goes', () => {
      setBox(false)
    })
    return () => {
      listening.abort()
    }
  }, [])

  const gone = (name: string) => {
    const question = askOfDraft(name)
    if (question !== null) return (question === asking.id && isAsked) || (question === beside.id && given.has('two')) ? null : 'as an answer to a question that is over'
    const check = checkOfDraft(name)
    if (check === null || check.finishedAt === finishedAt) return null
    return check.kind === 'check' ? 'what you saw, at a check that is over' : 'what is missing, at a check that is over'
  }

  return (
    <main
      className="gallery"
      tabIndex={-1}
      onKeyDown={({ key }) => {
        setKeys((now) => [...now, key])
      }}
    >
      <h1>Gallery: what all screens share</h1>
      <p className="gallery-heard">
        {keys.join(' ')}
      </p>
      <Part name="What was sent">
        <ol aria-label="What was sent" className="gallery-pressed">
          {did.map((what, i) => (
            // They only ever get more, so each stays where it is.
            <li key={i}>{what}</li>
          ))}
        </ol>
      </Part>

      <Part name="The head of a screen">
        <Around value={{ entry: 'gallery', instead: false, isBuilt: () => false, team: undefined, takeKeys: () => () => undefined, guide: { isOpen: false, toggle: () => undefined } }}>
          <PageHead title="Usage and stats" tabs={tabs} page="work">
            <Button look="primary" icon="plus">
              New issue
            </Button>
          </PageHead>
        </Around>
      </Part>

      <AllOff value={isAllOff ? 'Not while this window has lost Nonlinear' : undefined}>
      <Part name="An open question">
        {isElsewhere ? (
          <p>Something else is looked at meanwhile.</p>
        ) : isAsked ? (
          <div className="gallery-shared-box">
            {[again === null ? asking : { ...asking, answered_at: asked + 1 }, ...(given.has('two') ? [beside] : [])].map((one) => (
              <Asking
                key={isPlain ? one.crew : askKey(one)}
                ask={one}
                was={one.id === asking.id ? again : null}
                writing={writing}
                off={off}
                say={say}
                onGone={() => {
                  setAsked(false)
                }}
                ofThePage={isPlain ? answering : undefined}
              />
            ))}
          </div>
        ) : (
          <Empty title="This doesn’t wait for you any more." />
        )}
        <Row name="Otherwise">
          <Button
            onPress={() => {
              setAgain('Remove them right away')
            }}
          >
            Answer it again
          </Button>
          <Button
            onPress={() => {
              setAgain('Only for an hour')
            }}
          >
            Answer it again, after own words
          </Button>
          <Button
            onPress={() => {
              setElsewhere(!isElsewhere)
            }}
          >
            {isElsewhere ? 'Come back' : 'Look at something else'}
          </Button>
        </Row>
      </Part>

      <Part name="A check">
        {isElsewhere ? (
          <p>Something else is looked at meanwhile.</p>
        ) : finishedAt === null ? (
          <Empty title="This doesn’t wait for you any more." />
        ) : (
          <div className="gallery-shared-box">
            <OnlyYou issue={{ owner_accepts: true, own_proof_level: null, waiting_check_by: 'agent-b' }} />
            <Checking
              key={isPlain ? 'the same' : checkKey(checked, finishedAt)}
              issue={checked}
              finishedAt={finishedAt}
              writing={writing}
              off={off}
              say={say}
              onGone={() => {
                setFinishedAt(null)
              }}
              ofThePage={isPlain ? checking : undefined}
            />
          </div>
        )}
      </Part>
      </AllOff>

      <Part name="Words whose place has gone">
        {isElsewhere ? <p>Something else is looked at meanwhile.</p> : <YouWereWriting {...writing} gone={gone} />}
        <Row name="Other messages with an Undo">
          <Button
            again
            onPress={change}
          >
            A change with an Undo
          </Button>
        </Row>
      </Part>

      <Part name="A line goes, and the focus goes on">
        <FileLines left={left} how={given.get('lines')} onStop={(name) => {
          stopping.send(`stop ${name}`, () => {
            setLeft((now) => now.filter((one) => one !== name))
          })
        }} />
        {named !== null && <Field label={`A new name for ${named}`} inputRef={takesFocus} width={260} />}
        <Row name="A list in a window">
          <Button
            onPress={() => {
              setInWindow(['only.txt'])
            }}
          >
            Files in a window
          </Button>
        </Row>
        {/* No page is around a list in here: the window itself is the last way out. */}
        <Dialog
          title="Files on their way"
          width={380}
          isOpen={inWindow !== null}
          close="Close the files"
          onClose={() => {
            setInWindow(null)
          }}
        >
          <FileLines
            left={inWindow ?? []}
            how={null}
            onStop={(name) => {
              setInWindow((now) => now?.filter((one) => one !== name) ?? null)
            }}
          />
        </Dialog>
        <Row name="Something that closes">
          {isBox ? (
            <Closes
              returnTo={() => boxButton.current}
              onCancel={() => {
                setBox(false)
              }}
            />
          ) : (
            <Button
              ref={boxButton}
              onPress={() => {
                setBox(true)
              }}
            >
              Write something
            </Button>
          )}
        </Row>
      </Part>

      <Part name="Keys of an input method">
        <Field label="A name" width={260} />
        <Row name="A window and a menu">
          <Button
            onPress={() => {
              setWindow(true)
            }}
          >
            Open a window
          </Button>
          <Menu label="Give it to" search="Find somebody" width={260} button={<Button>Give it to…</Button>}>
            <MenuSection title="TST-14, Two agents can’t claim the same issue" icon={<StatusMark kind="progress" size={15} silent />}>
              {Array.from({ length: 30 }, (_, i) => (
                <MenuItem
                  key={i}
                  onAction={() => {
                    say(`give it to agent-${String(i + 1)}`)
                  }}
                >
                  {`agent-${String(i + 1)}`}
                </MenuItem>
              ))}
            </MenuSection>
          </Menu>
          <Picker
            label="Who has it"
            none="Nobody has it"
            search="Find an agent"
            choices={Array.from({ length: 30 }, (_, i) => ({ id: i + 1, name: `agent-${String(i + 1)}` }))}
            value={has}
            onChange={setHas}
          />
        </Row>
        <Dialog
          title="A new project"
          isOpen={isWindow}
          close="Close it"
          onClose={() => {
            setWindow(false)
          }}
        >
          <Field label="Its name" autoFocus />
        </Dialog>
      </Part>

      <Part name="Smaller parts">
        <div ref={dueLine} className="gallery-shared-line">
          <span>Check it again by {due ?? 'no day yet'}</span>
          <Button
            onPress={() => {
              setIsDue(true)
            }}
          >
            Choose a day
          </Button>
        </div>
        <DayPick
          label="Check it again by"
          value={due}
          onChange={setDue}
          today="2026-12-26"
          anchor={dueLine}
          isOpen={isDue}
          onOpenChange={setIsDue}
        />
        <Row name="A long title, in one, two and three lines">
          <Narrow><Title lines={1}>{long}</Title></Narrow>
          <Narrow><Title>{long}</Title></Narrow>
          <Narrow><Title lines={3}>{long}</Title></Narrow>
          <Narrow><Title>A short one</Title></Narrow>
        </Row>
        <Row name="What a flag says">
          <ul aria-label="What a flag says">
            {flags.map((flag) => (
              <li key={JSON.stringify(flag)}>{flagWords(flag)}</li>
            ))}
          </ul>
        </Row>
        <Empty icon="check" color="done" title="Nothing waits for you">
          When an agent has a question, it stands here.
        </Empty>
        <div className="gallery-shared-settings">
          <Settings intro="Where each program keeps its hooks, and whether Nonlinear is in there." label="Hooks" foot="Nonlinear changes nothing here without asking.">
            <SettingsLine mark={<StatusMark kind="done" size={18} silent />} name="Claude Code" state="Its hooks are in place" action={<Button size="small">Look again</Button>}>
              <p>Four lines in its settings.</p>
            </SettingsLine>
            <SettingsLine mark={<StatusMark kind="stuck" size={18} silent />} name="Codex" state="It has no hooks yet" tone="stuck" isNow action={<Button size="small">Add them…</Button>} />
          </Settings>
        </div>
      </Part>
      <Toasts />
    </main>
  )
}

function Narrow({ children }: { children: ReactNode }) {
  return <div className="gallery-shared-narrow">{children}</div>
}

/** A plain list whose lines go: by a press in the line, or because an agent took one. */
function FileLines({ left, how, onStop }: { left: readonly string[]; how: string | null; onStop: (name: string) => void }) {
  const list = useNextLine(how === 'never' ? () => false : undefined)
  if (left.length === 0 && how !== 'stay') return <p>No file is on its way.</p>
  return (
    <ul ref={list} className="gallery-press-lines" aria-label="Files on their way">
      {left.map((name) => (
        <li key={name} data-key={name} aria-label={name}>
          <span>{name}</span>
          <Button
            size="small"
            label={`Stop ${name}`}
            onPress={() => {
              onStop(name)
            }}
          >
            Stop
          </Button>
        </li>
      ))}
    </ul>
  )
}

/** Something with a field in it that goes away: by "Cancel", or by itself. */
function Closes({ returnTo, onCancel }: { returnTo: () => HTMLElement | null; onCancel: () => void }) {
  const box = useGoesAway<HTMLDivElement>(returnTo)
  return (
    <div ref={box} className="gallery-press-step">
      <Field label="Words that close" hideLabel autoFocus width={220} />
      <Button onPress={onCancel}>Cancel</Button>
    </div>
  )
}
