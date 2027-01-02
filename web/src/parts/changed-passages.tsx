import { useMemo, type ReactNode } from 'react'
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

function passagesIn(places: readonly ChangedPlace[]) {
  const ends = performance.now() + TIME
  return places.map(({ line, was, now }) => {
    const whole: Run[] = [{ text: was ?? '', kind: 'gone' }, { text: now ?? '', kind: 'new' }]
    const runs = was === null || now === null || performance.now() > ends ? whole.filter(({ text }) => text !== '') : wordsChanged(was, now)
    return { line: line + 1, runs }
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
      {all.map(({ line, runs }, i) => (
        <div key={i} className="changed-passage" data-changed={i + 1}>
          <small>Line {line}</small>
          <p><ChangedRuns runs={runs} /></p>
          {who?.(i + 1)}
        </div>
      ))}
    </div>
  )
}
