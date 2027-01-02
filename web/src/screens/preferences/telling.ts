interface TellingShape { id: string; name: string; usual: boolean; about: string; words?: readonly string[] }

/** What a notice on the Mac can be about. `usual`: it is on until somebody turns it off. */
const all = [
  { id: 'asked', name: 'Agent question', usual: true, about: 'An agent asks a question and may need your answer to continue.', words: ['an agent asks me something', 'asks', 'question'] },
  { id: 'finished', name: 'Issue completed', usual: false, about: 'An agent marks an issue as done.', words: ['somebody finished an issue', 'finished'] },
  { id: 'stuck', name: 'Agent stuck', usual: true, about: 'An agent says it can’t make progress on an issue.', words: ['an agent is stuck', 'stuck'] },
  { id: 'pull_merged', name: 'Pull request merged', usual: false, about: 'A pull request linked to your work was merged.', words: ['a pull request is merged', 'pull request'] },
  { id: 'needs_your_check', name: 'Work needs your review', usual: true, about: 'Review the work and accept it or send it back.', words: ['something needs my check', 'check'] },
  { id: 'sent_back', name: 'Work sent back', usual: false, about: 'A reviewer asks for more work on an issue.', words: ['work was sent back'] },
  { id: 'from_nonlinear', name: 'Problem with Nonlinear', usual: true, about: 'Nonlinear needs your attention, for example when a backup fails.', words: ['nonlinear problem', 'nonlinear itself has trouble', 'backup fails'] },
  { id: 'needs_somebody', name: 'Issue left unclaimed', usual: false, about: 'A claim ended and the issue still needs work.', words: ['an issue is unclaimed', 'an issue needs somebody'] },
  { id: 'reported', name: 'Answer relayed', usual: false, about: 'An agent recorded an answer on your behalf. Check that it matches what you said.', words: ['an agent passed on my answer'] },
  { id: 'new_folder', name: 'Agent in a new folder', usual: true, about: 'Nonlinear asks you to confirm an agent’s name in a new folder.', words: ['an agent is in a new folder'] },
  { id: 'named_you', name: 'Message for you in Rooms', usual: false, about: 'An agent sends you a direct message or includes you as a recipient of a message or comment.' },
  { id: 'went_in_circles', name: 'Agents need help in Rooms', usual: false, about: 'After three rounds of messages, notifications between the two agents pause. Send a message in the room to resume them.' },
  { id: 'triage', name: 'New issue in Triage', usual: false, about: 'An issue arrived in Triage for you to accept or decline.' },
  { id: 'woke', name: 'Snoozed issue returned', usual: false, about: 'A snoozed issue returns when the time is up or sooner if there’s new activity.' },
  { id: 'reaction', name: 'Agent reaction', usual: false, about: 'An agent added an emoji to an issue or comment.' },
  { id: 'automation', name: 'Automation alerts', usual: false, about: 'An automation sends you a message or Nonlinear turns it off after a problem.' },
  { id: 'activity', name: 'Issue activity', usual: false, about: 'New issues, comments, claims, and handoffs. Settings for individual issues and projects override this preference.' },
  { id: 'in_view', name: 'Saved view notifications', usual: false, about: 'Get Mac notifications when issues appear in a saved view or are completed, based on that view’s settings.' },
  { id: 'update_drafted', name: 'Project update drafts and edits', usual: false, about: 'An agent drafted a project update for you to review or edited one you published.' },
  { id: 'page_note', name: 'Page notes and replies', usual: false, about: 'An agent leaves a note on a page or replies to one.' },
  { id: 'vote_ended', name: 'Estimate vote ended', usual: false, about: 'Voting ended. Open the issue to review the results.' },
  { id: 'canvas_note', name: 'Replies on a canvas', usual: false, about: 'An agent replies to a canvas note you started, received or replied to, or can’t make a screen you requested.' },
  { id: 'opinions_ended', name: 'Opinion round ended', usual: false, about: 'The last round ended. Open the issue to see who answered.' },
  { id: 'page_suggested', name: 'Suggested changes', usual: false, about: 'An agent suggests changes to a page.' },
  { id: 'pull_comments', name: 'New pull request comments', usual: false, about: 'Notify me in my Inbox and on my Mac when someone comments on a pull request by one of my agents.', words: ['GitHub', 'review'] },
  { id: 'pull_failed', name: 'Failed pull request checks', usual: false, about: 'Notify me in my Inbox and on my Mac when a check fails on a pull request by one of my agents.', words: ['GitHub', 'checks'] },
] as const satisfies readonly TellingShape[]

export type Telling = (typeof all)[number]['id']
export const tellings: readonly (TellingShape & { id: Telling })[] = all

/** The groups on the page. `first` are always in sight, `more` stand under "More options". */
export const groupsOfTellings: readonly { name: string; about: string; first: readonly Telling[]; more: readonly Telling[] }[] = [
  {
    name: 'When an agent needs you',
    about: 'New folders and relayed answers',
    first: ['asked', 'stuck', 'needs_your_check'],
    more: ['new_folder', 'reported'],
  },
  {
    name: 'Issues and projects',
    about: 'Triage, snoozed issues, saved views, project updates and votes',
    first: ['finished', 'pull_merged', 'activity', 'pull_comments', 'pull_failed'],
    more: ['sent_back', 'needs_somebody', 'triage', 'woke', 'in_view', 'update_drafted', 'vote_ended', 'opinions_ended'],
  },
  {
    name: 'Everything else',
    about: 'Help in Rooms, reactions, page and canvas notes, suggested changes',
    first: ['from_nonlinear', 'named_you', 'automation'],
    more: ['went_in_circles', 'reaction', 'page_note', 'canvas_note', 'page_suggested'],
  },
]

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
      return `${who} completed an issue`
    case 'stuck':
      return `${who} got stuck`
    case 'woke': return 'A snoozed issue is back'
    case 'reaction': return 'An agent reacted'
    case 'triage':
      return 'A new issue arrived in Triage'
    case 'pull_comments': return 'New comments on a pull request'
    case 'pull_failed': return 'A pull request check failed'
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
      return `${who} added a note or reply on a page`
    case 'opinions_ended': return 'The last round of opinions ended'
    case 'vote_ended':
      return 'A vote on an estimate ended'
    case 'activity': return `${who} updated an issue`
    case 'in_view': return 'Issues added to a saved view'
    case 'canvas_note':
      return `${who} replied on a canvas`
    case 'page_suggested':
      return `${who} suggested changes to a page`
    case 'update_drafted':
      return `${who} drafted a project update`
  }
}
