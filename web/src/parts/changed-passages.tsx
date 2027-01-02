import { useMemo, useRef, useState, type ReactNode } from 'react'
import { Button } from './button.tsx'
import { wordsChanged, type ChangedPlace, type Run } from './changed.ts'
import { Words } from './long-words.tsx'
import './page/page.css'
import './changed-passages.css'

/** So long all of them together may be compared word by word, in milliseconds. After that, both texts
    of a passage are shown whole. */
const TIME = 200

/** What is new and what is gone, in one line of words. `isSuggested`: nothing of it is so yet. */
export function ChangedRuns({ runs, isSuggested = false }: { runs: readonly Run[]; isSuggested?: boolean }) {
  return runs.map(({ text, kind }, i) => (kind === 'same' ? <Words key={i}>{text}</Words> : kind === 'new'
    ? <mark key={i} className="changed-new"><span className="unseen">{isSuggested ? 'added ' : 'New: '}</span><Words>{text}</Words></mark>
    : <del key={i} className="changed-gone"><span className="unseen">{isSuggested ? 'removed ' : 'Gone: '}</span><Words>{text}</Words></del>))
}

/** So many letters that stayed are shown on each side of a change. */
const AROUND = 120
/** So many letters all passages show at first. A browser takes over a second for one very long line. */
const MOST = 12_000

interface Passage {
  line: number
  runs: readonly Run[]
  /** Without most of what stayed, and with the beginning of what is very long. */
  short: readonly Run[]
  /** Something new or gone isn't in `short`. */
  isCut: boolean
}

const start = (text: string, size: number) => [...new Intl.Segmenter().segment(text.slice(0, size + 40))].filter(({ index }) => index < size).map(({ segment }) => segment).join('')
const end = (text: string, size: number) => [...new Intl.Segmenter().segment(text.slice(-size - 40))].filter(({ index }) => index >= 40).map(({ segment }) => segment).join('')

function shortened(runs: readonly Run[], most: number): Pick<Passage, 'short' | 'isCut'> {
  let isCut = false
  const short = runs.map(({ text, kind }, i): Run => {
    if (kind !== 'same') {
      if (text.length <= most) return { text, kind }
      isCut = true
      return { text: `${start(text, most)}…`, kind }
    }
    const [before, after] = [i > 0 ? AROUND : 0, i < runs.length - 1 ? AROUND : 0]
    if (text.length <= before + after + AROUND) return { text, kind }
    return { text: `${before ? start(text, before) : ''}…${after ? end(text, after) : ''}`, kind }
  })
  return { short, isCut }
}

function passagesIn(places: readonly ChangedPlace[]): Passage[] {
  const ends = performance.now() + TIME
  const most = Math.max(200, Math.round(MOST / 2 / Math.max(1, places.length)))
  return places.map(({ line, was, now }) => {
    const whole: Run[] = [{ text: was ?? '', kind: 'gone' }, { text: now ?? '', kind: 'new' }]
    const runs = was === null || now === null || performance.now() > ends ? whole.filter(({ text }) => text !== '') : wordsChanged(was, now)
    return { line: line + 1, runs, ...shortened(runs, most) }
  })
}

interface ChangedPassagesProps {
  places: readonly ChangedPlace[]
  /** What stands beside a place, by its number from 1. */
  who?: ((place: number) => ReactNode) | undefined
}

/** What was changed in a text that can only be shown as it was written: each passage with its line.
    Nothing can be marked in a field, or in a text that is too long to be read. */
export function ChangedPassages({ places, who }: ChangedPassagesProps) {
  const all = useMemo(() => passagesIn(places), [places])
  return (
    // It scrolls by itself, so VoiceOver and the keys have to get there.
    <div className="changed-passages" role="group" aria-label="What changed" tabIndex={0}>
      {all.map((one, i) => <OnePassage key={i} {...one} place={i + 1}>{who?.(i + 1)}</OnePassage>)}
    </div>
  )
}

function OnePassage({ line, runs, short, isCut, place, children }: Passage & { place: number; children: ReactNode }) {
  const [isWhole, setWhole] = useState(false)
  const passage = useRef<HTMLDivElement>(null)
  const showWhole = () => {
    // The button goes. Without `preventScroll` its end would be in sight, and not where somebody was reading.
    passage.current?.focus({ preventScroll: true })
    setWhole(true)
  }
  return (
    <div ref={passage} role="group" aria-label={`Change on line ${String(line)}`} tabIndex={-1} className="changed-passage" data-changed={place} data-cut={isCut && !isWhole ? '' : undefined}>
      <small>Line {line}</small>
      <p>
        <ChangedRuns runs={isWhole ? runs : short} />
        {isCut && !isWhole && <> <Button look="text" onPress={showWhole}>Show full passage</Button></>}
      </p>
      {children}
    </div>
  )
}
