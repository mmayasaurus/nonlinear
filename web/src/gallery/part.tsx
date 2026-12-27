import type { ReactNode } from 'react'

/** One part of ours with everything it can be. */
export function Part({ name, children }: { name: string; children: ReactNode }) {
  return (
    <section className="gallery-part" aria-label={name}>
      <h2>{name}</h2>
      {children}
    </section>
  )
}

export function Row({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="gallery-row">
      <small>{name}</small>
      {children}
    </div>
  )
}
