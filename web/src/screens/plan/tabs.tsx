import { Leads } from '../../parts/link.tsx'
import type { PageTab } from '../../parts/page-head.tsx'

export type { PageTab }

/** The pages beside the plan: its chat, its log, and what it may do. Only those that are there. */
export function PageHeadTabs({ label, tabs, tab }: { label: string; tabs: readonly PageTab[]; tab: string | undefined }) {
  if (tabs.length === 0) return null
  return (
    <nav aria-label={label} className="lead-tabs">
      {tabs.map(({ id, name, href }) => (
        <Leads key={id} href={href} className="page-tab" current={id === tab}>{name}</Leads>
      ))}
    </nav>
  )
}
