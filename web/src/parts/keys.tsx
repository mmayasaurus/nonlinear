import { AnyWords } from './any-words.tsx'
import './keys.css'

/** Keys to press, each on a cap of its own: `<Keys press={['⌘', 'K']} />`. */
export function Keys({ press, silent = false }: { press: readonly string[]; silent?: boolean }) {
  return (
    <span className="keys" aria-hidden={silent || undefined}>
      {press.map((key) => (
        <kbd key={key}><AnyWords>{key}</AnyWords></kbd>
      ))}
    </span>
  )
}
