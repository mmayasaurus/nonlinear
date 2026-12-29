/** The names of the drafts of the owner's own vote. Each round has its own, so that nothing that was
    written about one stands in the next. */
export const sizeDraft = (vote: number) => `vote ${String(vote)} size`
export const whyDraft = (vote: number) => `vote ${String(vote)} why`

/** To which vote a reason belongs, by the name of its draft. `null` if it is none. */
export function voteOfWhy(name: string): number | null {
  const [, vote] = /^vote (\d+) why$/.exec(name) ?? []
  return vote === undefined ? null : Number(vote)
}
