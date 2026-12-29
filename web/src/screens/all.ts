import { CrewAndAccounts } from './crew/live.tsx'
import { crewPages } from './crew/settings-search.ts'
import { AllHistory, IssueHistory } from './history/live.tsx'
import { PreferencesScreen } from './preferences/live.tsx'
import { preferencesPages } from './preferences/settings-search.ts'
import type { Line } from './shell/screen.ts'
import { TrashScreen } from './trash/live.tsx'
import { Welcome } from './welcome/live.tsx'

// Every screen of the window, in one list: its address, its name, where its entry stands in the
// sidebar, the key that leads to it, and the screen itself.
//
// A line without `screen` is a screen that isn't built yet. Then the window has no entry for
// it, no key and no address. So whoever puts a screen in gives its line a `screen`, and
// brings it in at the top of this file. Nothing else has to change. AGENTS.md says more, and
// ./shell/screen.ts says what each word of a line means.

export const screens: readonly Line[] = [
  // Beside the team's name.
  { address: '/search', name: 'Search', place: 'head', icon: 'search', key: 'search' },
  { address: '/new', name: 'New issue', place: 'head', icon: 'write', key: 'new', over: true, makes: true },

  // What needs the owner, and what happened.
  { address: '/waiting', name: 'Waiting on you', place: 'news', icon: 'waiting', key: 'waiting' },
  { address: '/inbox', name: 'Inbox', place: 'news', icon: 'inbox', key: 'inbox' },
  { address: '/mine', name: 'My issues', place: 'news', icon: 'person', key: 'mine' },

  // The team that the window shows, and its projects.
  { address: '/team/:team/issues', name: 'All issues', place: 'team', icon: 'mine', key: 'all' },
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
    pages: { issues: 'Issues', brain: 'Shared brain' },
  },
  { address: '/project/:project/settings', name: ({ project }) => `Settings of ${project?.name ?? 'a project'}` },
  { address: '/projects/new', is: 'new-project', name: 'Add a project', over: true, makes: true },

  // One issue.
  { address: '/issue/:issue', name: ({ issue, row }) => (row ? `${row.id}, ${row.title}` : (issue ?? 'An issue')) },
  { address: '/issue/:issue/history', name: ({ issue }) => `History of ${issue ?? 'an issue'}`, screen: IssueHistory },
  { address: '/issue/:issue/file/:file', name: ({ issue }) => `A file of ${issue ?? 'an issue'}` },

  // At the bottom.
  { address: '/usage/:page?', name: 'Usage and stats', place: 'foot', icon: 'stats', pages: { plans: 'AI plans', work: 'Work' } },
  {
    address: '/crew/:page?',
    name: 'Crew and accounts',
    place: 'foot',
    icon: 'crew',
    key: 'crew',
    settings: true,
    pages: crewPages,
    screen: CrewAndAccounts,
  },
  { address: '/trash', name: 'Trash', place: 'foot', icon: 'trash', screen: TrashScreen },
  {
    address: '/preferences/:page?',
    name: 'Preferences',
    place: 'foot',
    icon: 'display',
    settings: true,
    // The backups are a third page here, `preferencesPages` as a whole, once they have real data.
    pages: { general: preferencesPages.general, look: preferencesPages.look },
    screen: PreferencesScreen,
  },

  // Reached from a menu or from another screen.
  { address: '/history', name: 'History', screen: AllHistory },
  { address: '/drafts', name: 'Drafts' },
  { address: '/welcome', is: 'first-start', name: 'Welcome to Nonlinear', alone: true, screen: Welcome },
]
