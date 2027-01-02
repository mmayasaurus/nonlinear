import type { ServiceForm } from '../../wire/ServiceForm.ts'
import type { WhichHosts } from '../../wire/WhichHosts.ts'
import type { LimitDraft } from './limit-control.tsx'

/** The name of the draft of an API key that isn't added yet, among those of the crew and its accounts. A
    form for one company has the company behind it. */
export const KEY_FORM = 'api key'

export type RetryId = '0' | '60' | '300' | 'forever'

/** The fields of the form for a new API key, as one draft keeps them. Never the key: the page doesn't
    get to see it. */
export interface KeptForm {
  companyId: string
  customName: string | null
  address: string
  serviceForm: ServiceForm
  needsKey: boolean
  priceKnown: boolean
  priceIn: string
  priceOut: string
  dayLimit: LimitDraft
  monthLimit: LimitDraft
  monthDay: number
  saveWork?: string
  remind?: boolean
  retryId: RetryId
  whichHosts: WhichHosts
  onlyHosts: string
  orderHosts: string
  allowFallbacks: boolean
}

/** What was kept. Nothing if it can't be read. */
export function keptIn(text: string): Partial<KeptForm> | undefined {
  try {
    const kept: unknown = JSON.parse(text)
    return typeof kept === 'object' && kept !== null && !Array.isArray(kept) ? kept : undefined
  } catch {
    return undefined
  }
}
