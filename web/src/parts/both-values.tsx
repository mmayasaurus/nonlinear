import { diffSentences } from 'diff'
import { memo, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react'
import type { IconName } from '../icons/icons.ts'
import { AnyWords } from './any-words.tsx'
import { Button, IconButton } from './button.tsx'
import { Answer } from './choices.tsx'
import { Dialog } from './dialog.tsx'
import type { ReturnTo } from './hanging.ts'
import { endOfPart } from './in-parts.ts'
import { Words } from './long-words.tsx'
import './both-values.css'

interface Value {
  /** What its button says, such as "Keep High" or "Use mine". */
  press: string
  onPress: () => void
  /** Whose it is and since when, such as "agent-a set it 1 minute ago". */
  note: ReactNode
  /** Why this answer can't be given now, such as "Not while Nonlinear doesn’t answer". */
  off?: string | undefined
  /** This answer is on its way. It keeps the focus, and can't be pressed again. */
  isPending?: boolean
  /** The other answer is on its way. */
  isDisabled?: boolean
}

interface LongValue extends Value {
  /** Such as "There now" and "Yours". */
  title: string
  /** Whose it is: a `Portrait`, 32 pixels. */
  face: ReactElement | null
  /** The whole text, as it was written. */
  text: string
}

interface ShortValue extends Value {
  icon?: IconName | ReactElement
}

type BothValuesProps = {
  /** What happened, such as "agent-a changed the priority just before you". */
  title: string
  isOpen: boolean
  /** Closed without an answer. Nothing may be lost then. */
  onClose: () => void
  /** Where the focus goes if what had it before is gone. Without it: the page itself. */
  returnTo?: ReturnTo | undefined
} & (
  | {
      /** Two texts, side by side: what is there, and the other one. */
      texts: readonly [LongValue, LongValue]
      /** Instead of the usual sentence. */
      sub?: ReactNode
      /** What this is about, such as the issue. It stands before the usual sentence, with a
          full stop of its own. */
      about?: ReactNode
      /** The third way: both in one, to be tidied up by hand. */
      onBoth?: () => void
    }
  | {
      /** Two short values. Each one is a button. */
      answers: readonly [ShortValue, ShortValue]
      sub: ReactNode
    }
)

/** Somebody changed what the owner is changing, or is undoing. Both values are shown, and
    neither goes without a word. No answer has the focus at first, so Enter picks none. */
export function BothValues({ title, sub, isOpen, onClose, returnTo, ...values }: BothValuesProps) {
  const window = { title, isOpen, onClose, close: null, role: 'alertdialog', stays: true, ...(returnTo && { returnTo }) } as const
  const both = isOpen && 'texts' in values ? values.texts : undefined
  const pieces = useDiffering(both?.[0].text ?? '', both?.[1].text ?? '')
  if ('answers' in values) {
    return (
      <Dialog {...window} sub={sub} width={460}>
        <div className="both-answers">
          {values.answers.map(({ press, onPress, note, icon, off, isPending, isDisabled }) => (
            <Answer key={press} icon={icon} note={note} onPress={onPress} off={off} isPending={isPending} isDisabled={isDisabled}>
              {press}
            </Answer>
          ))}
        </div>
      </Dialog>
    )
  }
  const { texts, onBoth, about } = values
  const usual =
    'Pick the one that stays. What was there is kept in the history. Yours is put away if you keep the other one.' + whatDiffers(pieces)
  return (
    <Dialog {...window} sub={sub ?? (about === undefined ? usual : <>{about} {usual}</>)} width={860}>
      <div className="both-texts">
        {texts.map((value, side) => (
          <BothText key={value.press} {...value} pieces={pieces?.[side as 0 | 1]} />
        ))}
      </div>
      {onBoth && (
        <div className="both-third">
          <Button look="quiet" icon="write" onPress={onBoth}>
            Put both in, and I’ll tidy it up
          </Button>
        </div>
      )}
    </Dialog>
  )
}

/** One side of a choice between two texts or a comparison in the history. */
export function BothText({ title, face, note, text, press, onPress, off, isPending, isDisabled, pieces, icon }: LongValue & {
  /** A small action in the heading, such as copying one side of a comparison. */
  icon?: IconName
  pieces: readonly Piece[] | undefined
}) {
  return (
    <section className="both-text" aria-label={title}>
      <header>
        {face}
        <h3>
          <Words>{title}</Words>
          {note && <small><AnyWords>{note}</AnyWords></small>}
        </h3>
        {icon && <IconButton icon={icon} label={press} size={26} onPress={onPress} />}
      </header>
      {text === '' ? (
        // An empty box would look as if something were missing on the screen.
        <p className="both-words both-nothing">Nothing</p>
      ) : (
        <InParts key={text} label={`${title}, the text`} text={text} pieces={pieces} />
      )}
      {!icon && (
        <Button onPress={onPress} off={off} isPending={isPending} isDisabled={isDisabled}>
          {press}
        </Button>
      )}
    </section>
  )
}

/** So much of each text is shown at first, and so much more each time. The window has to come up
    at once for every text, and nobody writes a description that is longer. */
const FIRST = { characters: 50_000, milliseconds: 50 }
const MORE = { characters: 1_000_000, milliseconds: 500 }

/** A long text is scrolled, and the keys have to get there too. All of it can be reached,
    because somebody picks between the two, or decides whether it may go. */
export const InParts = memo(function InParts({
  label,
  text,
  pieces = [{ text, differs: false }],
  className = 'both-words',
}: {
  label: string
  text: string
  /** The same text, with what differs from the other one. */
  pieces?: readonly Piece[] | undefined
  className?: string
}) {
  const [ends, setEnds] = useState(() => [endOfPart(text, 0, FIRST)])
  const box = useRef<HTMLDivElement>(null)
  const shown = ends.at(-1) ?? 0
  const rest = text.length - shown
  const next = rest > 0 ? endOfPart(text, shown, MORE) - shown : 0
  const say = (much: number) => much.toLocaleString('en-US')
  return (
    <div ref={box} className={className} role="group" aria-label={label} tabIndex={0}>
      {ends.map((end, i) => (
        <div key={end}>
          {between(pieces, ends[i - 1] ?? 0, end).map((piece, at) => {
            const words = <Words key={at}>{piece.text}</Words>
            return piece.differs ? <mark key={at}>{words}</mark> : words
          })}
        </div>
      ))}
      {rest > 0 && (
        <p className="both-more">
          This is only the beginning.
          {between(pieces, shown, text.length).some(({ differs }) => differs) && ' More of it differs further down.'}{' '}
          <Button
            look="text"
            again
            onPress={() => {
              setEnds([...ends, shown + next])
              // This button goes with the last part, and the keys stay at the text.
              if (next === rest) box.current?.focus({ preventScroll: true })
            }}
          >
            {next === rest ? `Show the other ${say(rest)} characters` : `Show ${say(next)} of the other ${say(rest)} characters`}
          </Button>
        </p>
      )}
    </div>
  )
})

/** What of these pieces stands between two places in the text. */
function between(pieces: readonly Piece[], from: number, to: number): Piece[] {
  let at = 0
  return pieces.flatMap(({ text, differs }) => {
    const part = text.slice(Math.max(from - at, 0), Math.max(to - at, 0))
    at += text.length
    return part === '' ? [] : [{ text: part, differs }]
  })
}

/** What the question says about the marks in the two texts. Nothing if there are none to be
    had. If only blanks between the words differ, no mark would show, so it says that. */
export function whatDiffers(pieces: readonly [readonly Piece[], readonly Piece[]] | undefined): string {
  if (!pieces) return ''
  return pieces.some((side) => side.some(({ differs }) => differs)) ? ' What differs is underlined.' : ' They differ only in spaces or line breaks.'
}

/** Once for the same two texts, because it takes a while if they are long. */
function useDiffering(one: string, other: string) {
  return useMemo(() => (one === '' || other === '' ? undefined : differing(one, other)), [one, other])
}

interface Piece {
  text: string
  differs: boolean
}

/** Both texts in pieces, sentence by sentence, with what only one of them has. Nothing if
    they have so little in common that everything would be marked, or if it takes too long. */
export function differing(one: string, other: string): readonly [Piece[], Piece[]] | undefined {
  const changes = diffSentences(one, other, { timeout: 200 })
  if (!changes?.some(({ added, removed, value }) => !added && !removed && value.trim() !== '')) {
    return undefined
  }
  const piece = ({ value, added, removed }: { value: string; added: boolean; removed: boolean }) => ({
    text: value,
    differs: (added || removed) && value.trim() !== '',
  })
  return [
    changes.filter(({ added }) => !added).map(piece),
    changes.filter(({ removed }) => !removed).map(piece),
  ]
}
