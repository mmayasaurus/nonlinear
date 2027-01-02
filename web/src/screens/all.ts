import { CanvasScreen } from './canvas/live.tsx'
import { Cycles } from './cycles/screen.tsx'
import { LiveRoadmap } from './initiatives/screen.tsx'
import { LiveTriage, useTriageCount } from './triage/live.tsx'
import { ChatsScreen, OwnChatScreen } from './chats/live.tsx'
import { LiveCommandMenu } from './command/live.tsx'
import { LiveRooms, useUnreadRooms } from './rooms/live.tsx'
import { LiveCrew } from './crew/live-crew.tsx'
import { LiveWorktrees } from './crew/worktrees.tsx'
import { LiveDocs } from './docs/live.tsx'
import { FileScreen, PageFileScreen } from './files/live-file.tsx'
import { LiveSearch } from './find/live.tsx'
import { AllHistory, IssueHistory } from './history/live.tsx'
import { useHowManyUnread, WhatHappened } from './inbox/live.tsx'
import { IssueScreen } from './issue/screen.tsx'
import { SavedIssues, TeamIssues } from './issues/screen.tsx'
import { Mine } from './mine/live.tsx'
import { LiveQuick } from './quick/live.tsx'
import { LiveDrafts } from './new/live-drafts.tsx'
import { LiveNewIssue, SaysFiled } from './new/live.tsx'
import { LiveProjects } from './projects/screen.tsx'
import { NewProject, Project, SettingsOfProject } from './project/live.tsx'
import { SettingsScreen } from './settings/live.tsx'
import { SETTINGS, settingsPageNames, teamSettingsPageNames } from './settings/table.ts'
import type { Line } from './shell/screen.ts'
import { LiveShortcuts } from './shortcuts/live.tsx'
import { NewTeam, SettingsOfTeam } from './team/live.tsx'
import { TrashScreen } from './trash/live.tsx'
import { UsageScreen } from './usage/live.tsx'
import { WaitingOnYou } from './waiting/live.tsx'
import { useHowManyWait } from './waiting/summary.ts'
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
  { address: '/search', name: 'Search', place: 'head', icon: 'search', key: 'search', screen: LiveSearch },
  { address: '/new', name: 'New issue', place: 'head', icon: 'write', key: 'new', over: true, makes: true, screen: LiveNewIssue },

  // What needs the owner, and what happened.
  { address: '/waiting', name: 'Waiting on you', place: 'news', icon: 'waiting', key: 'waiting', useCount: useHowManyWait, loud: true, screen: WaitingOnYou },
  { address: '/inbox', name: 'Inbox', place: 'news', icon: 'inbox', key: 'inbox', useCount: useHowManyUnread, screen: WhatHappened },
  { address: '/rooms', name: 'Rooms', place: 'news', icon: 'rooms', useCount: useUnreadRooms, screen: LiveRooms },
  { address: '/mine', name: 'My issues', place: 'news', icon: 'person', key: 'mine', screen: Mine },
  { address: '/chats', name: 'Chats', place: 'news', icon: 'comment', key: 'chats', screen: ChatsScreen },

  { address: '/docs', name: 'Docs', place: 'news', icon: 'docs', screen: LiveDocs },

  { address: '/triage', name: 'Triage', place: 'news', icon: 'triage', useCount: useTriageCount, screen: LiveTriage },
  // The team that the window shows, and its projects.
  { address: '/view/:view', name: 'Saved view', screen: SavedIssues },
  { address: '/projects', name: 'Projects', icon: 'list', key: 'projects', screen: LiveProjects },
  { address: '/roadmap', name: 'Roadmap', place: 'news', icon: 'goal', screen: LiveRoadmap },
  { address: '/team/:team/issues', name: 'All issues', place: 'team', icon: 'mine', key: 'all', screen: TeamIssues },
  { address: '/team/:team/cycles', name: 'Cycles', place: 'team', icon: 'cycle', screen: Cycles },
  {
    address: '/team/:team/settings/:page?',
    is: 'team-settings',
    name: ({ team }) => team ? `${team.name} settings` : 'Settings of a team',
    settings: true,
    pages: teamSettingsPageNames,
    screen: SettingsOfTeam,
  },
  { address: '/teams/new', is: 'new-team', name: 'Add a team', over: true, makes: true, screen: NewTeam },
  {
    address: '/project/:project/:page?',
    name: ({ project }) => project?.name ?? 'A project',
    place: 'project',
    pages: { plan: 'Plan', issues: 'Issues', room: 'Room', brain: 'Shared brain', pages: 'Pages', canvases: 'Canvases' },
    screen: Project,
  },
  { address: '/project/:project/settings', name: ({ project }) => `${project?.name ?? 'Project'} settings`, screen: SettingsOfProject },
  { address: '/projects/new', is: 'new-project', name: 'Add a project', over: true, makes: true, screen: NewProject },

  // One issue.
  { address: '/issue/:issue', name: ({ issue, row }) => (row ? `${row.id}, ${row.title}` : (issue ?? 'An issue')), screen: IssueScreen },
  { address: '/issue/:issue/history', name: ({ issue }) => issue ? `History for ${issue}` : 'History of an issue', screen: IssueHistory },
  { address: '/issue/:issue/file/:file', name: ({ issue }) => `Attachment on ${issue ?? 'this issue'}`, screen: FileScreen },
  { address: '/file/:file', name: 'File on a page', screen: PageFileScreen },

  // A page to sketch on, of a project or an issue.
  { address: '/canvas/:canvas', name: 'Canvas', screen: CanvasScreen },

  // At the bottom.
  { address: '/usage/:page?', name: 'Usage and stats', place: 'foot', icon: 'stats', pages: { plans: 'AI plans', work: 'Work' }, screen: UsageScreen },
  { address: '/crew', name: 'Crew', place: 'foot', icon: 'crew', key: 'crew', screen: LiveCrew },
  { address: '/trash', name: 'Trash', place: 'foot', icon: 'trash', screen: TrashScreen },
  {
    address: SETTINGS,
    name: 'Settings',
    place: 'foot',
    icon: 'display',
    key: 'settings',
    settings: true,
    pages: settingsPageNames,
    screen: SettingsScreen,
  },

  // Reached from a menu or from another screen.
  { address: '/history', name: 'History', screen: AllHistory },
  { address: '/drafts', name: 'Drafts', screen: LiveDrafts },
  { address: '/worktrees', name: 'Worktrees', screen: LiveWorktrees },
  { address: '/quick', name: 'Quick Add', alone: true, screen: LiveQuick },
  { address: '/chat/:chat', name: ({ words }) => (words['chat'] ? `Chat ${words['chat']}` : 'A chat'), alone: true, screen: OwnChatScreen },
  { address: '/welcome', is: 'first-start', name: 'Welcome to Nonlinear', alone: true, screen: Welcome },

  // Always there, over whatever screen is open.
  { name: 'Command menu', key: 'command', always: LiveCommandMenu },
  { name: 'Shortcuts', key: 'shortcuts', always: LiveShortcuts },
  { name: 'What was filed', always: SaysFiled },
]
