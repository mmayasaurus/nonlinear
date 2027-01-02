import { Switch } from '../../parts/tick.tsx'
import { useWordCount, WORD_COUNT } from '../docs/word-count.ts'
import { Setting } from '../settings/section.tsx'

/** The same switch as in the menu of the editor. */
export function WordCount({ off }: { off?: string | undefined }) {
  const [on, set] = useWordCount()
  return <Setting id="word-count" name={WORD_COUNT}><Switch label={WORD_COUNT} isSelected={on} onChange={set} off={off}>{' '}</Switch></Setting>
}
