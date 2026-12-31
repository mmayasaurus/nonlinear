/** What a notice on the Mac can be about, in the order of the page. */
export const tellings = [
  { id: 'asked', name: 'An agent asks me something', usual: true },
  { id: 'finished', name: 'Somebody finished an issue', usual: false },
  { id: 'stuck', name: 'An agent is stuck', usual: true },
  { id: 'pull_merged', name: 'A pull request is merged', usual: false },
  { id: 'needs_your_check', name: 'Something needs my check', usual: true },
  { id: 'sent_back', name: 'Work was sent back', usual: false },
  { id: 'from_nonlinear', name: 'Nonlinear itself has trouble', usual: true },
  { id: 'needs_somebody', name: 'An issue needs somebody', usual: false },
  { id: 'reported', name: 'An agent passed on my answer', usual: false },
  { id: 'named_you', name: 'Someone mentions me in Rooms', usual: false },
  { id: 'went_in_circles', name: 'Two agents need my help in Rooms', usual: false },
  { id: 'new_folder', name: 'An agent is in a new folder', usual: true },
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
    case 'pull_merged':
      return 'A pull request was merged'
    case 'needs_your_check':
      return 'Something needed your check'
    case 'sent_back':
      return `${who} sent work back`
    case 'from_nonlinear':
      return 'Nonlinear itself had trouble'
    case 'named_you':
      return `${who} mentioned you in Rooms`
    case 'went_in_circles':
      return 'Two agents need your help in Rooms'
    case 'new_folder':
      return 'Nonlinear asked you about a new folder'
    case 'needs_somebody':
      return 'An issue needed somebody'
    case 'reported':
      return `${who} passed on your answer`
  }
}
