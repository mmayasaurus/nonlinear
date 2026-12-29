import type { ReactNode } from 'react'
import { TextLink } from '../parts/link.tsx'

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

interface NamesPageProps {
  /** The name that was asked for, if there is no page for it. */
  unknown?: string | null | undefined
  /** Where each one is, and what it shows if the name doesn't say it. */
  names: readonly { name: string; href: string; about?: string }[]
}

/** The names of all pages of one kind. Whoever asked for one that isn't there is told so. */
export function NamesPage({ unknown, names }: NamesPageProps) {
  return (
    <main className="gallery" tabIndex={-1}>
      <h1>Gallery</h1>
      {unknown != null && <p role="alert">{unknown === '' ? 'The address gives no name.' : `Nothing here is called “${unknown}”.`} These are the names:</p>}
      <ul>
        {names.map(({ name, href, about }) => (
          <li key={name}>
            <TextLink href={href}>{name}</TextLink>
            {about !== undefined && ` ${about}`}
          </li>
        ))}
      </ul>
    </main>
  )
}
