import type { ReactNode } from 'react'

/** What to do, one after the other. */
export function Steps({ children }: { children: readonly ReactNode[] }) {
  return (
    <ol className="steps">
      {children.map((step, i) => (
        <li key={i}><span className="steps-number" aria-hidden="true">{i + 1}</span><span>{step}</span></li>
      ))}
    </ol>
  )
}
