/** What a notice on the Mac can be about, in the order of the page. */
export const tellings = [
  { id: 'asked', name: 'Agent question', usual: true },
  { id: 'finished', name: 'Issue completed', usual: false },
  { id: 'stuck', name: 'Agent stuck', usual: true },
  { id: 'pull_merged', name: 'Pull request merged', usual: false },
  { id: 'needs_your_check', name: 'Work needs your review', usual: true },
  { id: 'sent_back', name: 'Work sent back', usual: false },
  { id: 'from_nonlinear', name: 'Nonlinear problem', usual: true },
  { id: 'needs_somebody', name: 'An issue is unclaimed', usual: false },
  { id: 'reported', name: 'Answer relayed', usual: false },
  { id: 'new_folder', name: 'Agent in a new folder', usual: true },
  { id: 'named_you', name: 'Message for you in Rooms', usual: false },
  { id: 'went_in_circles', name: 'Agents need help in Rooms', usual: false },
  { id: 'triage', name: 'New issue in Triage', usual: false },
  { id: 'woke', name: 'Snoozed issue returned', usual: false },
  { id: 'reaction', name: 'Agent reaction', usual: false },
  { id: 'automation', name: 'Automation alerts', usual: false },
  { id: 'update_drafted', name: 'Project update drafts', usual: false },
  { id: 'page_note', name: 'Page notes and replies', usual: false },
] as const

export type Telling = (typeof tellings)[number]['id']

/** What happened while nobody looked at the window. `by` is an agent's name, or none. */
export interface Happened {
  what: Telling
  by: string | null
  /** UTC milliseconds. */
  at: number
}

/** The same as a sentence, without its end: "agent-a got stuck". A line of the Inbox says it with
    these words too. */
export function happenedInWords({ what, by }: Pick<Happened, 'what' | 'by'>): string {
  const who = by ?? 'Somebody'
  switch (what) {
    case 'asked':
      return `${who} asked you something`
    case 'finished':
      return `${who} finished an issue`
    case 'stuck':
      return `${who} got stuck`
    case 'woke': return 'A snoozed issue is back'
    case 'reaction': return 'An agent reacted'
    case 'triage':
      return 'A new issue arrived in Triage'
    case 'pull_merged':
      return 'A pull request was merged'
    case 'needs_your_check':
      return 'Work needed your review'
    case 'sent_back':
      return `${who} sent work back`
    case 'from_nonlinear':
      return 'Nonlinear reported a problem'
    case 'new_folder':
      return 'Nonlinear asked you about a new folder'
    case 'needs_somebody':
      return 'An issue was left unclaimed'
    case 'named_you':
      return `${who} sent you a message in Rooms`
    case 'went_in_circles':
      return 'Two agents need your help in Rooms'
    case 'reported':
      return `${who} relayed your answer`
    case 'automation':
      return 'An automation sent you an alert'
    case 'page_note':
      return `${who} left a note on a page`
    case 'update_drafted':
      return `${who} drafted a project update`
  }
}
