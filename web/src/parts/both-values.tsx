import { diffSentences } from 'diff'
import { useMemo, type ReactElement, type ReactNode } from 'react'
import type { IconName } from '../icons/icons.ts'
import { Button } from './button.tsx'
import { Answer } from './choices.tsx'
import { Dialog } from './dialog.tsx'
import './both-values.css'

interface Value {
  /** What its button says, such as "Keep High" or "Use mine". */
  press: string
  onPress: () => void
  /** Whose it is and since when, such as "agent-a set it 1 minute ago". */
  note: ReactNode
}

interface LongValue extends Value {
  /** Such as "There now" and "Yours". */
  title: string
  /** Whose it is: a `Portrait`, 32 pixels. */
  face: ReactElement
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
} & (
  | {
      /** Two texts, side by side: what is there, and the other one. */
      texts: readonly [LongValue, LongValue]
      sub?: ReactNode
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
export function BothValues({ title, sub, isOpen, onClose, ...values }: BothValuesProps) {
  const window = { title, isOpen, onClose, close: null, role: 'alertdialog', stays: true } as const
  const both = isOpen && 'texts' in values ? values.texts : undefined
  const pieces = useDiffering(both?.[0].text ?? '', both?.[1].text ?? '')
  if ('answers' in values) {
    return (
      <Dialog {...window} sub={sub} width={460}>
        <div className="both-answers">
          {values.answers.map(({ press, onPress, note, icon }) => (
            <Answer key={press} icon={icon} note={note} onPress={onPress}>
              {press}
            </Answer>
          ))}
        </div>
      </Dialog>
    )
  }
  const { texts, onBoth } = values
  const usual =
    'Both are safe. Pick the one that stays. What was there is kept in the history, and yours is kept as a draft.' +
    (pieces ? ' What differs is underlined.' : '')
  return (
    <Dialog {...window} sub={sub ?? usual} width={860}>
      <div className="both-texts">
        {texts.map(({ title: name, face, note, text, press, onPress }, side) => (
          <section key={press} className="both-text" aria-label={name}>
            <header>
              {face}
              <h3>
                {name}
                <small>{note}</small>
              </h3>
            </header>
            {/* A long text is scrolled, and the keys have to get there too. */}
            <div className="both-words" role="group" aria-label={`${name}, the text`} tabIndex={0}>
              {pieces?.[side as 0 | 1].map((piece, i) =>
                piece.differs ? <mark key={i}>{piece.text}</mark> : piece.text,
              ) ?? text}
            </div>
            <Button onPress={onPress}>{press}</Button>
          </section>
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
