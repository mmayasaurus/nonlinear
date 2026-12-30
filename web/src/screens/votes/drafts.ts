/** The names of the drafts of the owner's own vote. Each round has its own, so that nothing that was
    written about one stands in the next. */
export const sizeDraft = (vote: number) => `vote ${String(vote)} size`
export const whyDraft = (vote: number) => `vote ${String(vote)} why`

/** Which vote and which part of the owner's vote a draft belongs to. `null` if it is none. */
export function voteOfDraft(name: string): { vote: number; kind: 'size' | 'why' } | null {
  const [, vote, kind] = /^vote (\d+) (size|why)$/.exec(name) ?? []
  return vote === undefined || (kind !== 'size' && kind !== 'why') ? null : { vote: Number(vote), kind }
}
