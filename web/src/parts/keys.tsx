import './keys.css'

/** Keys to press, each on a cap of its own: `<Keys press={['⌘', 'K']} />`. */
export function Keys({ press }: { press: readonly string[] }) {
  return (
    <span className="keys">
      {press.map((key) => (
        <kbd key={key}>{key}</kbd>
      ))}
    </span>
  )
}
