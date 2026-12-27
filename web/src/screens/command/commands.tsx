import type { ReactElement } from 'react'
import type { IconName } from '../../icons/icons.ts'
import { PriorityMark, StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { capsFor, type Does } from '../../keys.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'

/** One thing to do. */
export interface Command {
  /** One of its own in the whole menu. */
  id: string
  words: string
  icon: IconName | ReactElement
  /** Its shortcut, from `keys.ts`. */
  caps?: readonly string[]
  /** Why it can't be done now. */
  off?: string | undefined
  onDo: () => void
}

export interface CommandGroup {
  title: string
  commands: readonly Command[]
}

export type OnIssue = 'status' | 'priority' | 'label' | 'owner' | 'end-claim' | 'flag' | 'history' | 'copy' | 'trash'

/** What can be done with an issue, on its page or in a list. `off` is for what changes it. */
export function onIssue(
  issue: IssueRow,
  crew: readonly CrewView[],
  act: (what: OnIssue) => void,
  off?: string,
): CommandGroup {
  const { id, title, claim, status_kind, priority, flags } = issue
  const one = (what: OnIssue, words: string, icon: Command['icon'], more: Partial<Command> = {}): Command => ({
    id: `${what} of ${id}`, words, icon, off, ...more,
    onDo: () => {
      act(what)
    },
  })
  const byKey = (what: OnIssue & Does) => ({ caps: capsFor(what) })
  const who = claim && crew.find(({ name }) => name === claim.crew)
  return {
    title: `${id}, ${title}`,
    commands: [
      one('status', 'Change the status', <StatusMark kind={status_kind} size={17} silent />, byKey('status')),
      one('priority', 'Change the priority', <PriorityMark level={priority} silent />, byKey('priority')),
      one('label', 'Add a label', 'tag', byKey('label')),
      one('owner', 'Change the owner', 'person', byKey('owner')),
      ...(claim
        ? [one('end-claim', `End ${claim.crew}’s claim`, <Portrait name={claim.crew} face={who?.portrait} size={18} silent />)]
        : []),
      one('flag', flags.includes('flagged') ? 'Take your flag off' : 'Put your flag on it', 'flag'),
      one('history', 'Show the history', 'away', { off: undefined }),
      one('copy', 'Copy as Markdown', 'docs', { off: undefined }),
      one('trash', 'Put it in the trash', 'trash'),
    ],
  }
}

export type OnAnywhere = Extract<Does, 'new' | 'search' | 'undo' | 'waiting' | 'inbox' | 'mine' | 'all' | 'crew'> | 'trash'

/** What can be done on every screen. */
export function anywhere(act: (what: OnAnywhere) => void, off?: string): CommandGroup[] {
  const one = (what: OnAnywhere, words: string, icon: IconName): Command => ({
    id: what, words, icon, ...(what !== 'trash' && { caps: capsFor(what) }),
    onDo: () => {
      act(what)
    },
  })
  return [
    {
      title: 'Anywhere',
      commands: [
        one('new', 'New issue', 'write'),
        one('search', 'Search everything', 'search'),
        { ...one('undo', 'Undo the last change', 'undo'), off },
      ],
    },
    {
      title: 'Go to',
      commands: [
        one('waiting', 'Waiting on you', 'waiting'),
        one('inbox', 'Inbox', 'inbox'),
        one('mine', 'My issues', 'person'),
        one('all', 'All issues', 'list'),
        one('crew', 'Crew and accounts', 'crew'),
        one('trash', 'Trash', 'trash'),
      ],
    },
  ]
}

/** Every word that was typed is in it somewhere, in any order. */
export function hasWords(text: string, typed: string): boolean {
  const all = text.toLocaleLowerCase()
  return typed.toLocaleLowerCase().split(/\s+/).every((word) => all.includes(word))
}
