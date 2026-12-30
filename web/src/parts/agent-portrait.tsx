import type { ReactNode } from 'react'
import { Portrait } from '../icons/portraits.tsx'
import { useGoesAway } from './hanging.ts'
import { Leads, useLinks } from './link.tsx'

/** On a page without room for the strip, open it in the crew list. */
export function AgentPortrait({ name, face, size, plain = false }: { name: string; face: string | null | undefined; size: number; plain?: boolean }) {
  const href = useLinks()?.agent?.(name)
  const picture = <Portrait name={name} face={face} size={size} silent />
  if (plain || !href) return picture
  return <Opens href={href} name={name}>{picture}</Opens>
}

/** It becomes a mere picture if the agent leaves the crew meanwhile. Then the focus goes on to the screen. */
function Opens({ href, name, children }: { href: string; name: string; children: ReactNode }) {
  return <Leads ref={useGoesAway<HTMLAnchorElement>()} href={href} className="issue-face" label={`What ${name} is working on`}>{children}</Leads>
}
