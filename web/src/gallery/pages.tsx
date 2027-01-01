import type { ReactNode } from 'react'
import { useLook } from '../theme/look.ts'
import { AnyBoth } from './any-both.tsx'
import { AnyParts } from './any-parts.tsx'
import { AnyTexts } from './any-texts.tsx'
import { asked } from './asked.ts'
import { CanvasPage } from './canvas.tsx'
import { ChatScreens } from './chats.tsx'
import { CodeScreens } from './code.tsx'
import { CrewScreens } from './crew.tsx'
import { DocsScreens } from './docs.tsx'
import { FolderScreens } from './folders.tsx'
import { Gallery } from './gallery.tsx'
import { GuideArticles } from './guide.tsx'
import { IconSets } from './icon-sets.tsx'
import { IssueGallery } from './issue.tsx'
import { Issues } from './issues.tsx'
import { KeysGallery } from './keys.tsx'
import { LeadScreens } from './lead.tsx'
import { LongLists } from './long-lists.tsx'
import { Lines } from './lines.tsx'
import { MapPage } from './map.tsx'
import { NewAndFindAlone } from './new-and-find.tsx'
import { NewListGallery } from './new-list.tsx'
import { NamesPage } from './part.tsx'
import { PhoneScreens } from './phone.tsx'
import { PlanCalendar, PlanTimeline } from './plan.tsx'
import { Planning } from './planning.tsx'
import { PrefsScreens } from './prefs.tsx'
import { Presses } from './presses.tsx'
import { OneScreen, screens, WaitingList } from './screens-waiting.tsx'
import { SettingsSideGallery } from './settings-side.tsx'
import { RoomsGallery } from './rooms.tsx'
import { Shared } from './shared.tsx'
import { TablePage } from './table.tsx'
import { teamSteps } from './team-steps.tsx'
import { triageScreens } from './triage.tsx'
import { Screens as UsageAndFiles } from './usage.tsx'
import { WalkGallery } from './walk.tsx'
import { ThereGallery } from './who-is-there.tsx'
import { Yours } from './yours.tsx'

/** Everything that the gallery can show alone, by its name: `gallery.html?only=crew`. This is the
    one list of them. Whoever adds a page adds its name here. */
export const pages: Readonly<Record<string, { about: string; show: () => ReactNode }>> = {
  issues: { about: 'All issues: the list and the board', show: () => <Issues /> },
  table: { about: 'All issues: the table, with fields of the owner’s own', show: () => <TablePage /> },
  calendar: { about: 'The issues on the days that they are due', show: () => <PlanCalendar /> },
  timeline: { about: 'Projects and issues as bars from their beginning to their end', show: () => <PlanTimeline /> },
  map: { about: 'What waits for what, as boxes with lines between them', show: () => <MapPage /> },
  canvas: { about: 'A canvas: drawing, notes, the list of things, and all canvases', show: () => <CanvasPage /> },
  issue: { about: 'The page of one issue', show: () => <IssueGallery /> },
  code: { about: 'The Code tab of an issue: its changed files and one of them', show: () => <CodeScreens /> },
  crew: { about: 'Crew, one agent, adding one, AI accounts and hooks', show: () => <CrewScreens /> },
  keys: { about: 'API keys, spending limits, models and chats on a key', show: () => <KeysGallery /> },
  rooms: { about: 'Rooms: the list, what was said, and who hears it', show: () => <RoomsGallery /> },
  there: { about: 'Who is there, pausing, talk between agents, and taking back', show: () => <ThereGallery /> },
  docs: { about: 'The pages of a project, one page with what an agent changed, and Docs', show: () => <DocsScreens /> },
  folders: { about: 'A folder of the Mac in Docs, its files, adding one, and the way back', show: () => <FolderScreens /> },
  chats: { about: 'Chats: one or several, a new one, finding one, and how a model is set', show: () => <ChatScreens /> },
  lead: { about: 'A project’s orchestrator: talking with it, its plan and its goals', show: () => <LeadScreens /> },
  settings: { about: 'The settings left list, search, and pages', show: () => <SettingsSideGallery /> },
  usage: { about: 'Usage and stats, and the files of an issue', show: () => <UsageAndFiles /> },
  planning: { about: 'A project’s overview, a cycle and the roadmap', show: () => <Planning /> },
  prefs: { about: 'Preferences, history, backups, trash and the first start', show: () => <PrefsScreens /> },
  guide: { about: 'Articles of the guide', show: () => <GuideArticles /> },
  walk: { about: 'The guided way to whatever gets connected', show: () => <WalkGallery /> },
  waiting: { about: 'Waiting on you, Inbox, My issues, Shared brain, teams and projects', show: () => <WaitingList /> },
  ...Object.fromEntries(Object.keys(screens).map((name) => [name, { about: 'One of “waiting”', show: () => <OneScreen name={name} /> }])),
  ...Object.fromEntries(Object.entries(triageScreens).map(([name, show]) => [name, { about: 'Triage: what waits for a yes', show: () => <OneScreen name={name} show={show} /> }])),
  ...Object.fromEntries(Object.entries(teamSteps).map(([name, show]) => [name, { about: 'Settings of a team: rules, templates and forms', show: () => <OneScreen name={name} show={show} /> }])),
  phone: { about: 'The phone’s pages, each in a frame as big as an iPhone', show: () => <PhoneScreens /> },
  yours: { about: 'Snoozing, reactions, sidebar pins, own fields, looks, and the small window', show: () => <Yours /> },
  new: { about: 'New issue, the command menu, Search and the shortcuts', show: () => <NewAndFindAlone /> },
  'new-list': { about: 'Pasted list in New issue: loading, empty, refused, added before, away, long word, 220 lines', show: () => <NewListGallery /> },
  icons: { about: 'Every icon in every set', show: () => <IconSets /> },
  shared: { about: 'What all screens share', show: () => <Shared /> },
  parts: { about: 'Every place where somebody’s text can stand', show: () => <AnyParts /> },
  texts: { about: 'Any text, as an agent may write it', show: () => <AnyTexts /> },
  both: { about: 'Any two texts beside each other', show: () => <AnyBoth /> },
  'long-lists': { about: 'Long lists, choices and confirmations', show: () => <LongLists /> },
  lines: { about: 'Lists that draw only what is in sight', show: () => <Lines /> },
  press: { about: 'Presses that are held back', show: () => <Presses /> },
}

/** What `?only=` asks for. Without it the whole gallery, and for a name that nobody knows a page
    that says so. */
export function Page({ only }: { only: string | null }) {
  if (only === null) return <Gallery />
  return Object.hasOwn(pages, only) ? pages[only]?.show() : <NoSuchPage name={only} />
}

function NoSuchPage({ name }: { name: string }) {
  useLook(asked())
  return <NamesPage unknown={name} names={Object.entries(pages).map(([one, { about }]) => ({ name: one, href: `/gallery.html?only=${one}`, about }))} />
}
