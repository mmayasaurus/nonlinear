import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Answer } from '../../parts/choices.tsx'
import { useGoesAway, useSentIt, type ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { askKey, choiceOf } from '../../parts/question.tsx'
import { Refused } from '../../parts/refused.tsx'
import { bringIntoSight } from '../../parts/scrolled.ts'
import type { AskView } from '../../wire/AskView.ts'
import type { NameFolder } from '../../wire/NameFolder.ts'
import { crewPages } from '../crew/settings-search.ts'
import { Opened } from '../panes/panes.tsx'
import type { FromStore } from '../panes/store.ts'
import { AsNamed, FolderFacts } from '../said/folder-name.tsx'
import { askingOnItsWay, folderOnItsWay, lastOf, NO, sayElsewhere, useFolderAnswer, useSaidElsewhere, WAYS, YES, type Stands } from '../said/folders.ts'
import './folder.css'

/** What is asked. The server's own text says it too, with the name and the folder below it. Here
    they stand on lines of their own, so nothing of that text is shown. */
export const ASKED = 'Is this one of your agents?'

/** A question about a folder. */
export type FolderAskView = AskView & { folder: NameFolder }

/** Whether a question is whether the name in the file of a folder counts. */
export const isAboutFolder = (ask: AskView): ask is FolderAskView => ask.folder !== undefined && ask.folder !== null

interface FolderAskProps extends Pick<FromStore, 'useSend' | 'useUnsaved'> {
  ask: FolderAskView
  face: ReactNode
  /** Where all folders are. Without it nothing leads there. */
  foldersHref?: string | undefined
  off: string | undefined
  /** Where the focus goes after an answer: to the next thing that waits. */
  returnTo: ReturnTo
  /** The server has the answer to this one. `words` say so. */
  onTaken: (key: string, words: string) => void
  /** It is over, and open for another answer. */
  isAgain: boolean
  setAgain: (key: string | null) => void
}

/** Nonlinear asks whether the name in the file of a folder is one of the owner's agents, and what
    they said once it is over. It stays the same component then: so it knows whether the answer
    came from here or from another window. */
export function FolderAsk(props: FolderAskProps) {
  const { ask, face, foldersHref, off, setAgain, returnTo } = props
  const { folder } = ask
  const isOpen = ask.answered_at === null
  const can = !isOpen && folder.counts === null ? 'still answer' : 'change your answer'
  const stands: Stands = isOpen ? 'open' : folder.counts
  const unsaved = props.useUnsaved()
  const going = folderOnItsWay(unsaved, folder)
  const other = useSaidElsewhere<Stands>(stands, going, askingOnItsWay(unsaved) === false)
  const elsewhere = sayElsewhere(other, stands)
  // Another window can have closed this question while the answer was on its way. Only what is open
  // here says what became of both, so the next one doesn't take its place then.
  const isFromHere = useRef(true)
  useLayoutEffect(() => {
    isFromHere.current = other === undefined
  })
  const onTaken: FolderAskProps['onTaken'] = (key, words) => {
    if (isFromHere.current) props.onTaken(key, words)
  }
  // Here, and not where the two answers are: those go when the question is over. If the server has
  // kept a newer answer, they come again below that.
  const sending = useFolderAnswer(folder, props.useSend)
  const isAgain = !isOpen && (props.isAgain || sending.refused !== undefined)
  const again = useRef<HTMLButtonElement>(null)
  // Asked when the question goes: the server's yes can come before a refusal from before it has left the page.
  const wasRefused = useRef(false)
  useLayoutEffect(() => {
    wasRefused.current = sending.refused !== undefined
  })
  // Whoever answers again can have gone down to the answers. The reason stands at the top.
  const top = useRef<HTMLDivElement>(null)
  const isRefused = sending.refused !== undefined
  useEffect(() => {
    if (isRefused && top.current) bringIntoSight(top.current)
  }, [isRefused])
  const leave = () => {
    sending.forget()
    setAgain(null)
  }
  return (
    <Opened face={face} who={isOpen ? 'Nonlinear asks you something' : 'Nonlinear asked you this'}>
      <div ref={top} className="opened-main">
        <h2>{ASKED}</h2>
        {/* Up here, where it is in sight also in a small window, and where it stays: VoiceOver only
            reads words that come into something that it knows already. */}
        <Refused what={sending.what}>{sending.refused}</Refused>
        <p className="folder-says">{isOpen ? WHY : whatItMeans(folder.counts)}</p>
      </div>
      {!isOpen && (
        <div className="passed-on folder-answered">
          <p className="opened-note">{folder.counts === null ? 'It closed' : 'You answered'} <When at={ask.answered_at ?? 0} form="at" /></p>
          <p className="folder-answer">{folder.counts === null ? 'You didn’t answer' : <Words>{`“${ask.answer ?? ''}”`}</Words>}</p>
        </div>
      )}
      {/* It is there before it says something, or VoiceOver wouldn't read it. */}
      <p className="folder-elsewhere" role="status">{sending.refused === undefined && elsewhere}</p>
      <FolderFacts folder={folder} />
      {isOpen && <Ways {...{ ask, off, onTaken, sending, going, isAgain, leave }} key={askKey(ask)} returnTo={() => (wasRefused.current ? again.current : returnTo())} />}
      {isOpen && <Meanwhile />}
      {!isOpen && (
        <div className="opened-acts">
          {/* One button that changes its words, or the focus would be lost. The answers open below
              it, so that Tab leads to them. */}
          <Button
            ref={again}
            // It doesn't stay as it is while another answer is on its way.
            isDisabled={isAgain && going !== undefined}
            off={off}
            onPress={() => {
              if (isAgain) leave()
              else setAgain(askKey(ask))
            }}
          >
            {isAgain ? 'Leave it as it is' : folder.counts === null ? 'Answer it' : 'Answer it again'}
          </Button>
          {foldersHref !== undefined && <Button icon="folder" href={foldersHref}>All folders</Button>}
        </div>
      )}
      {isAgain && <Ways {...{ ask, off, onTaken, sending, going, isAgain, leave }} key={`again ${askKey(ask)}`} returnTo={() => again.current} />}
      <p className="opened-note">
        {foldersHref === undefined
          ? `You can ${can} while this question is under “Over”.`
          : isOpen
            ? 'You can change your answer at any time, under Crew and accounts.'
            : `You can ${can} here at any time. All folders and what you said are under Crew and accounts, ${crewPages.crew}.`}
      </p>
    </Opened>
  )
}

const WHY = 'An agent has started in a new folder, and a file there says who it is. Such a file can come along with somebody else’s project. So Nonlinear asks you once.'

function whatItMeans(counts: boolean | null): string {
  if (counts === null) return 'You turned the question about new folders off, so this one needs no answer any more.'
  return counts
    ? 'The agent there goes on under this name by itself. You don’t have to do anything.'
    : 'Nobody works under this name there. The agent can still look at everything in Nonlinear.'
}

interface WaysProps extends Pick<FolderAskProps, 'ask' | 'off' | 'returnTo' | 'onTaken' | 'isAgain'> {
  sending: ReturnType<typeof useFolderAnswer>
  /** The answer that is on its way. */
  going: boolean | undefined
  /** It stays as it is. */
  leave: () => void
}

/** The two answers. */
function Ways({ ask, off, returnTo, onTaken, isAgain, sending, going, leave }: WaysProps) {
  // Until the page shows it, so nothing is pressed twice.
  const isGoing = sending.isSaving || going !== undefined
  const sentIt = useSentIt(isGoing)
  const box = useGoesAway<HTMLDivElement>(returnTo, sentIt.isOwn)
  const before = isAgain && ask.folder.counts !== null ? (ask.folder.counts ? YES : NO) : null
  // The page's own words. Those that came with the question can be from an older Nonlinear, and
  // nothing may be taken for a no that isn't one.
  const answers = WAYS.map(choiceOf)
  return (
    <div ref={box} className="folder-ways-around">
      <div className="question-ways folder-ways" role="group" aria-label="Your answer">
        {answers.map(({ answer, why }) => (
          <Answer
            key={answer}
            note={why === '' ? undefined : why}
            {...(answer === before && { pick: 'Your answer so far' })}
            off={off}
            isPending={isGoing}
            onPress={() => {
              // It says so already, and the server would do nothing.
              if (answer === before) {
                leave()
                return
              }
              sentIt.sent()
              sending.say(answer === YES, () => {
                sentIt.taken()
                if (!isAgain) onTaken(`ask-${String(ask.id)}`, `Your answer is sent. ${why}`.trimEnd())
              })
            }}
          >
            {answer}
          </Answer>
        ))}
      </div>
      {going !== undefined && <p className="question-note">On its way: “{going ? YES : NO}”</p>}
    </div>
  )
}

/** What the agent there can do until then, and what it can't. */
function Meanwhile() {
  return (
    <section className="folder-until">
      <h3>Until you answer</h3>
      <ul>
        <li><Icon name="check" size={17} color="done" /> The agent can look at everything in Nonlinear.</li>
        <li><Icon name="blocked" size={17} color="mut" /> It can’t claim an issue or change anything in Nonlinear.</li>
      </ul>
    </section>
  )
}

/** In the list, below the question: which name, and which folder. Several of these questions can
    stand there, and only this tells them apart. */
export function WhichFolder({ folder: { name, folder } }: { folder: NameFolder }) {
  return (
    <span className="waits-folder">
      <span><AsNamed>{name}</AsNamed></span>
      <span className="waits-folder-where">
        <Icon name="folder" size={14} />
        <span><AsNamed>{lastOf(folder)}</AsNamed></span>
      </span>
    </span>
  )
}
