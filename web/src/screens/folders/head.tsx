import type { ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Leads } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'

interface FolderHeadProps {
  /** The way from Docs to here. The last step is what is open. One without an address only says
      where one is. */
  steps: readonly { name: string; href?: string }[]
  /** At the right: what can be done here. */
  children?: ReactNode
}

/** The head of a folder: the way to it, and what can be done with it. */
export function FolderHead({ steps, children }: FolderHeadProps) {
  const last = steps.at(-1)?.name ?? ''
  return (
    <header className="folder-head" data-actions={children ? true : undefined}>
      <nav aria-label="Where you are">
        {steps.slice(0, -1).map(({ name, href }, i) => (
          <span key={i} className="folder-step">
            {href === undefined ? <span><Words>{name}</Words></span> : <Leads href={href} className="folder-way"><Words>{name}</Words></Leads>}
            <Icon name="chevron" size={14} color="mut" />
          </span>
        ))}
      </nav>
      <h1><Words>{last}</Words></h1>
      <span className="folder-acts">{children}</span>
    </header>
  )
}
