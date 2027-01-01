import type { Part } from '../../wire/Part.ts'

/** Whether something that happens to a part has a line in the history. Each part has to be here, also
    a new one, or this doesn't compile. */
const hasLines: Readonly<Record<Part, boolean>> = {
  pulls: false,
  snooze: true,
  fields: true,
  views: true,
  canvases: true,
  notes: true,
  teams: true,
  projects: true,
  labels: true,
  crew: true,
  names: true,
  brain: true,
  pages: true,
  asks: true,
  inbox: true,
  backups: true,
  prefs: true,
  trash: true,
  usage: true,
  chats: true,
  rooms: true,
  looks: true,
  rules: true,
  // Drafts, recent pages and reports of running tasks have no history entries.
  running: false,
  drafts: false,
  lately: false,
  // A question of an agent to a window, which is over as soon as it is answered.
  canvas_asks: false,
}

/** Whatever happens has a line there, so everything makes the answer an old one. */
export const anything: readonly Part[] = (Object.keys(hasLines) as Part[]).filter((part) => hasLines[part])
