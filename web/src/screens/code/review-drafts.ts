import type { Drafting } from '../../parts/drafts.ts'

export const replyTo = (id: string) => `reply ${id}`
export const resolve = (id: string) => `resolve ${id}`
export const summary = 'review'
export const noteAt = (id: string) => `review note ${id}`
export const recipientAt = (id: string) => `review note for ${id}`
export const isReviewNote = (name: string) => name.startsWith(noteAt('')) && !name.startsWith(recipientAt(''))

/** On a partial refusal only the server knows which items went through. */
export function completed(detail: unknown): Set<string> {
  const names = new Set<string>()
  if (!detail || typeof detail !== 'object' || !('completed' in detail) || !Array.isArray(detail.completed)) return names
  for (const item of detail.completed as unknown[]) {
    if (!item || typeof item !== 'object' || !('kind' in item)) continue
    if (item.kind === 'comment') names.add(summary)
    if (!('thread' in item) || typeof item.thread !== 'string') continue
    if (item.kind === 'reply') names.add(replyTo(item.thread))
    if (item.kind === 'resolved') names.add(resolve(item.thread))
  }
  return names
}

/** Leave any edits or replacement drafts made in another pane while the Mac was asking. */
export function putAwaySent(writing: Drafting, now: Drafting['drafts'], included: readonly { name: string; text: string }[], sent?: Set<string>) {
  for (const { name, text } of included) {
    if (sent && !sent.has(name)) continue
    if (now[name]?.text === text && now[name].from === writing.drafts[name]?.from) writing.putAway(name, text)
  }
}
