import { Words } from '../../parts/long-words.tsx'

/** Lines above the body of a Markdown note. */
export function Properties({ properties }: { properties: readonly { name: string; value: string }[] }) {
  if (!properties.length) return null
  return (
    <dl className="docs-properties" aria-label="Properties">
      {properties.map((one, i) => (
        <div key={`${String(i)} ${one.name}`}>
          <dt className={one.name === '' ? 'unseen' : undefined}>{one.name === '' ? 'Line' : <Words>{one.name}</Words>}</dt>
          <dd><Words>{one.value}</Words></dd>
        </div>
      ))}
    </dl>
  )
}
