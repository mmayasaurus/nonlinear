import type { ReactNode } from 'react'
import { Button } from 'react-aria-components/Button'
import { Disclosure, DisclosurePanel } from 'react-aria-components/Disclosure'
import { Heading } from 'react-aria-components/Heading'
import { Icon } from '../../icons/icon.tsx'
import { Words } from '../../parts/long-words.tsx'

interface FoldProps {
  name: string
  /** How many things are in it. */
  count: number
  /** What is in it, so that nobody has to open it to know. */
  about: string
  children: ReactNode
}

/** What most people never need, behind one line that says what it is. */
export function Fold({ name, count, about, children }: FoldProps) {
  return (
    <Disclosure className="folder-fold">
      <Heading level={3}>
        <Button slot="trigger" className="folder-fold-line">
          <Icon name="chevron" size={13} color="mut" />
          <strong><Words>{name}</Words></strong>
          <span className="folder-fold-count" aria-hidden="true">{count}</span>
          <span><Words>{about}</Words></span>
        </Button>
      </Heading>
      <DisclosurePanel className="folder-fold-inside">{children}</DisclosurePanel>
    </Disclosure>
  )
}
