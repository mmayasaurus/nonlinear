import { LiveCommandMenu } from './command/live.tsx'
import { crewPages } from './crew/settings-search.ts'
import { FileScreen } from './files/live-file.tsx'
import { LiveSearch } from './find/live.tsx'
import { IssueScreen } from './issue/screen.tsx'
import { ProjectIssues, TeamIssues } from './issues/screen.tsx'
import { LiveDrafts } from './new/live-drafts.tsx'
import { LiveNewIssue, SaysFiled } from './new/live.tsx'
import { preferencesPages } from './preferences/settings-search.ts'
import type { Line } from './shell/screen.ts'
import { LiveShortcuts } from './shortcuts/live.tsx'
import { UsageScreen } from './usage/live.tsx'

// Every screen of the window, in one list: its address, its name, where its entry stands in the
// sidebar, the key that leads to it, and the screen itself.
//
// A line without `screen` is a screen that isn't built yet. Then the window has no entry for
// it, no key and no address. So whoever puts a screen in gives its line a `screen`, and
// brings it in at the top of this file. Nothing else has to change. AGENTS.md says more, and
// ./shell/screen.ts says what each word of a line means.

export const screens: readonly Line[] = [
  // Beside the team's name.
  { address: '/search', name: 'Search', place: 'head', icon: 'search', key: 'search', screen: LiveSearch },
  { address: '/new', name: 'New issue', place: 'head', icon: 'write', key: 'new', over: true, makes: true, screen: LiveNewIssue },

  // What needs the owner, and what happened.
  { address: '/waiting', name: 'Waiting on you', place: 'news', icon: 'waiting', key: 'waiting' },
  { address: '/inbox', name: 'Inbox', place: 'news', icon: 'inbox', key: 'inbox' },
  { address: '/mine', name: 'My issues', place: 'news', icon: 'person', key: 'mine' },

  // The team that the window shows, and its projects.
  { address: '/team/:team/issues', name: 'All issues', place: 'team', icon: 'mine', key: 'all', screen: TeamIssues },
  {
    address: '/team/:team/settings/:page?',
    is: 'team-settings',
    name: ({ team }) => `Settings of ${team?.name ?? 'a team'}`,
    pages: { general: 'General', statuses: 'Statuses', labels: 'Labels', proof: 'Proof', github: 'GitHub' },
  },
  { address: '/teams/new', is: 'new-team', name: 'Add a team', over: true, makes: true },
  {
    address: '/project/:project/:page?',
    name: ({ project }) => project?.name ?? 'A project',
    place: 'project',
    // The shared brain is a second page here, `brain: 'Shared brain'`, once it is built.
    pages: { issues: 'Issues' },
    screen: ProjectIssues,
  },
  { address: '/project/:project/settings', name: ({ project }) => `Settings of ${project?.name ?? 'a project'}` },
  { address: '/projects/new', is: 'new-project', name: 'Add a project', over: true, makes: true },

  // One issue.
  { address: '/issue/:issue', name: ({ issue, row }) => (row ? `${row.id}, ${row.title}` : (issue ?? 'An issue')), screen: IssueScreen },
  { address: '/issue/:issue/history', name: ({ issue }) => `History of ${issue ?? 'an issue'}` },
  { address: '/issue/:issue/file/:file', name: ({ issue }) => `A file of ${issue ?? 'an issue'}`, screen: FileScreen },

  // At the bottom.
  { address: '/usage/:page?', name: 'Usage and stats', place: 'foot', icon: 'stats', pages: { plans: 'AI plans', work: 'Work' }, screen: UsageScreen },
  {
    address: '/crew/:page?',
    name: 'Crew and accounts',
    place: 'foot',
    icon: 'crew',
    key: 'crew',
    settings: true,
    pages: crewPages,
  },
  {
    address: '/preferences/:page?',
    name: 'Preferences',
    place: 'foot',
    icon: 'display',
    settings: true,
    pages: preferencesPages,
  },

  // Reached from a menu or from another screen. The trash has no entry in the sidebar.
  { address: '/history', name: 'History' },
  { address: '/trash', name: 'Trash' },
  { address: '/drafts', name: 'Drafts', screen: LiveDrafts },
  { address: '/welcome', name: 'Welcome to Nonlinear', alone: true },

  // Always there, over whatever screen is open.
  { name: 'Command menu', key: 'command', always: LiveCommandMenu },
  { name: 'Shortcuts', key: 'shortcuts', always: LiveShortcuts },
  { name: 'What was filed', always: SaysFiled },
]
