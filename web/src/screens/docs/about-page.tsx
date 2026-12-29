import type { ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { When } from '../../parts/ago.tsx'
import { Leads } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Title } from '../../parts/title.tsx'
import type { AboutPage } from './made-of.ts'
import { versionInWords, whoIs } from './words.ts'

/** So many of the versions stand here. */
const MOST = 5

interface AboutProps {
  about: AboutPage | undefined
  faceOf: (name: string) => string | null
}

/** What else there is to know about a page: who has it open, what has a link to it, and what
    became of it. It stands beside the page until its button is pressed again. */
export function About({ about, faceOf }: AboutProps) {
  return (
    <aside className="docs-about" aria-label="About this page" aria-busy={about === undefined}>
      <Scroller label="About this page" className="docs-about-scroll">
        {about === undefined ? (
          <p className="docs-about-note">Looking it up…</p>
        ) : (
          <>
            {about.here.length > 0 && (
              <Section name="Here now">
                {about.here.map(({ name, doing }) => (
                  <li key={name} className="docs-about-who">
                    <Portrait name={whoIs(name)} face={faceOf(name)} owner={name === 'owner'} size={26} silent />
                    <span>
                      <strong><Words>{whoIs(name)}</Words></strong>
                      {doing !== null && <small><Words>{doing}</Words></small>}
                    </span>
                  </li>
                ))}
              </Section>
            )}
            <Section name="Pages that link here">
              {about.links.length === 0 && <li className="docs-about-note">Nothing links here yet.</li>}
              {about.links.map(({ kind, name, href, status = 'todo' }) => (
                <li key={href}>
                  <Leads href={href} className="docs-about-link">
                    {kind === 'issue' ? <StatusMark kind={status} /> : <Icon name="file" />}
                    <Title>{name}</Title>
                  </Leads>
                </li>
              ))}
            </Section>
            <Section name="Earlier versions">
              {about.versions.length === 0 && <li className="docs-about-note">There is only this one.</li>}
              {about.versions.slice(0, MOST).map((one) => (
                <li key={one.version}>
                  <Words>{versionInWords(one)}</Words>
                  <small><When at={one.at} form="line" /></small>
                </li>
              ))}
            </Section>
          </>
        )}
      </Scroller>
    </aside>
  )
}

function Section({ name, children }: { name: string; children: ReactNode }) {
  return (
    <section>
      <h3>{name}</h3>
      <ul>{children}</ul>
    </section>
  )
}
