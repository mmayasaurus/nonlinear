import { Portrait } from '../icons/portraits.tsx'
import { Leads, useLinks } from './link.tsx'

/** On a page without room for the strip, open it in the crew list. */
export function AgentPortrait({ name, face, size, plain = false }: { name: string; face: string | null | undefined; size: number; plain?: boolean }) {
  const href = useLinks()?.agent?.(name)
  const picture = <Portrait name={name} face={face} size={size} silent />
  if (plain || !href) return picture
  return <Leads href={href} className="issue-face" label={`What ${name} is working on`}>{picture}</Leads>
}
