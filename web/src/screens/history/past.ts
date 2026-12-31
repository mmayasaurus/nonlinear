import { dayAt } from '../../parts/days.ts'
import type { HistoryLine } from '../../wire/HistoryLine.ts'
import { counted } from '../said/said.ts'

/** A line of the history, as the server gives it. */
export type PastLine = HistoryLine

/** What goes back with a line. */
export interface GoesWith {
  /** How many other changes, as far as anybody can tell here. */
  others: number
  /** How many other issues they are about. */
  issues: number
  /** `others` is all of them. If not, nobody may say how many changes there are. */
  isAll: boolean
  /** Some of them surely aren't among the lines that are here. */
  isCut: boolean
}

/** Says of each of these lines what goes back with it. The first event of a call gives all of
    them its number, and they stand one after the other. So in the history of everything a call
    is here as a whole if its first line is. In the history of one issue the changes of other
    issues are missing. The server says how many issues those are (`together`), and not how
    many changes, nor whether something else was changed that is no issue. So there nobody can
    tell that they are all here, and an undo always asks first. */
export function goingBack(lines: readonly PastLine[], isEverything: boolean): (line: PastLine) => GoesWith {
  const steps = new Map<number, PastLine[]>()
  for (const line of lines) {
    if (line.step === null) continue
    const its = steps.get(line.step)
    if (its) its.push(line)
    else steps.set(line.step, [line])
  }
  return ({ event, step, together, can_undo }) => {
    if (step === null || !can_undo) return { others: 0, issues: 0, isAll: true, isCut: false }
    const its = steps.get(step) ?? []
    // What only came along, such as a claim that ended, is no change to take back.
    const others = its.filter((one) => one.can_undo && one.event !== event).length
    const isCut = !its.some((one) => one.event === step) || (!isEverything && together > 0)
    return { others, issues: together, isAll: !isCut && isEverything, isCut }
  }
}

/** Whether an undo of this line may take back more than the line says. */
export const goesWithOthers = ({ others, isAll }: GoesWith) => others > 0 || !isAll

/** Whether every change that goes back with this line is among those that are here. */
export function isAllHere(line: PastLine, lines: readonly PastLine[], goesWith: (line: PastLine) => GoesWith): boolean {
  const { others, isAll } = goesWith(line)
  return isAll && lines.filter((one) => one.step === line.step && one.can_undo).length === others + 1
}

/** What stands above the issues that several changes are about, or instead of them. `count` is
    how many issues are known. `isWhole`: no other one can be missing. If one can, nobody may
    say a number. `isOfOne`: it is the history of one issue, and nobody said which others. */
export function whichIssues(count: number, { isWhole, isOfOne }: { isWhole: boolean; isOfOne: boolean }): string {
  if (isOfOne) return isWhole ? '' : 'Some of them may be about other issues.'
  if (count === 0) return isWhole ? 'None of them is about an issue.' : 'None of those on this page is about an issue.'
  return isWhole ? `They are about ${counted(count, 'issue')}:` : 'On this page they are about:'
}

/** Keep a call together. A run of your edits on one canvas folds up for display only. */
export function inSteps(lines: readonly PastLine[]): PastLine[][] {
  const steps: PastLine[][] = []
  for (const line of lines) {
    const last = steps.at(-1)
    const first = last?.[0]
    const sameCall = line.step !== null && first?.step === line.step
    const drawing = line.by === 'owner' && line.what === 'canvas.change' && line.after !== null
      && first?.what === line.what && first.after === line.after
    if (last && first?.by === line.by && (sameCall || drawing)) last.push(line)
    else steps.push([line])
  }
  return steps
}

/** What to say when somebody else has taken it back while the owner was asked about it. */
export function takenBackBy({ undone_by: by }: Pick<PastLine, 'undone_by'>): string {
  return by === null ? 'These changes were taken back already.' : `${whoDid(by)} took these changes back already.`
}

/** The lines of each day together, in their order. A clock that goes back over midnight and on
    again brings a day twice, so the `key` says how often it came before, counted from the
    oldest line: what is new on top changes no other key. */
export function inDays<L extends { at: number }>(lines: readonly L[]): { key: string; lines: L[] }[] {
  const days: { day: string; lines: L[] }[] = []
  for (const line of lines) {
    // The day itself, which stays the same one when "Today" becomes "Yesterday".
    const day = dayAt(line.at)
    const last = days.at(-1)
    if (last?.day === day) last.lines.push(line)
    else days.push({ day, lines: [line] })
  }
  return days.map(({ day, lines: its }, i) => {
    const before = days.slice(i + 1).filter((one) => one.day === day).length
    return { key: before === 0 ? day : `${day} ${String(before)}`, lines: its }
  })
}

/** Whose lines are shown. */
export type Whose = 'everyone' | 'agents' | 'you'

export function isOf(whose: Whose, { by, by_person }: HistoryLine): boolean {
  if (whose === 'everyone') return true
  return whose === 'you' ? by === 'owner' : !by_person && by !== 'owner' && by !== 'system'
}

/** Who did it, at the start of a sentence. */
export function whoDid(by: string): string {
  return by === 'owner' ? 'You' : by === 'system' ? 'Nonlinear' : by
}

/** Fields that are called what they are, after "changed the". */
const plain = [
  'title', 'description', 'type', 'area', 'status', 'priority', 'estimate', 'project', 'owners', 'labels', 'name',
  'goal', 'color', 'lead', 'health', 'orchestrator', 'state', 'group', 'label', 'strengths', 'account',
  'teams',
]
/** Those that are called something else. */
const others: Record<string, string> = {
  due_on: 'due date', parent: 'issue above it', proof_level: 'proof it needs', touches: 'files it touches',
  done_means: 'lines of “Done means”', order: 'place in the column', position: 'place', starts_on: 'first day',
  shown_name: 'name', rename: 'name', repos: 'repositories', portrait: 'face', family: 'AI', text: 'words',
  body: 'words', agreement: 'text “How to work here”',
}

/** What isn't an issue, as it is called after "of" or before "in the trash". */
const things: Record<string, string> = {
  project: 'a project', team: 'a team', status: 'a status', label: 'a label', crew: 'an agent',
  brain: 'an entry of the shared brain', fact: 'an entry of the shared brain', comment: 'a comment',
  attachment: 'a file', link: 'a link', chat: 'a chat', canvas: 'a canvas', note: 'a note',
}

/** What a line is about, in words: the field that it changed, "priority", and what that is a part
    of, if it is no issue: "a project". Nothing of what nobody here has words for. */
export function aboutWhat(what: string): { field: string | undefined; thing: string | undefined } {
  const [thing = '', deed = ''] = what.split('.')
  return { field: plain.includes(deed) ? deed : others[deed], thing: things[thing] }
}

const deeds: Record<string, string> = {
  'issue.create': 'filed it',
  'issue.relate': 'tied it to another issue',
  'issue.unrelate': 'untied it from another issue',
  'issue.team': 'moved it to another team',
  'claim.start': 'claimed it',
  'claim.end': 'let it go',
  'claim.override': 'claimed it although it is blocked',
  'comment.add': 'wrote a comment',
  'check.pass': 'checked it, and it works',
  'check.wait': 'changed whether the check waits for you',
  'check.fail': 'sent it back',
  'proof.add': 'showed that this works',
  'handoff.add': 'handed it off',
  'ask.new': 'asked something',
  'ask.answer': 'answered',
  'ask.report': 'passed on an answer',
  'ask.reopen': 'opened the question again',
  'ask.over': 'closed the question',
  'attachment.add': 'added a file',
  'link.add': 'added a link',
  'import.page': 'saved a page from the source',
  'import.batch': 'imported a batch of records',
  'brain.add': 'added to the shared brain',
  'project.add': 'made a project',
  'status.add': 'made a status',
  'label.create': 'made a label',
  'label.join': 'joined two labels',
  'label.unjoin': 'took two joined labels apart again',
  'team.add': 'made a team',
  'account.add': 'added an AI account',
  'account.rename': 'gave an AI account another name',
  'account.remove': 'removed an AI account',
  'hooks.add': 'added the hooks',
  'hooks.take_away': 'took away the hooks',
  'crew.add': 'added an agent',
  'canvas.pick': 'picked a design on a canvas',
  'canvas.link': 'changed where a canvas is linked',
  'canvas.title': 'renamed a canvas',
  'note.issue': 'made an issue out of a note',
  'crew.rename': 'gave an agent another name',
  'crew.key': 'gave an agent a new key',
  'crew.retire': 'retired an agent',
  'crew.bring_back': 'brought an agent back',
  'inbox.read': 'marked Inbox lines as read',
  'owner.name': 'changed what the agents call you',
  'owner.waits_for_me': 'changed the limit on new work',
  'tokens.count': 'changed whether tokens are counted',
  'folder.name': 'said whether the name in a folder counts',
  'folders.ask': 'changed whether you are asked about new folders',
  'draft.set': 'changed a draft',
  'pull.new': 'saw a new pull request',
  'pull.change': 'saw that a pull request has changed',
  'repo.name': 'saw that a repository has another name',
  'backup.made': 'made a backup',
  'backup.failed': 'couldn’t make a backup',
  'backup.not_copied': 'couldn’t copy a backup to the second folder',
  'backup.second_folder': 'chose the second backup folder',
  'canvas.new': 'created a canvas',
  'canvas.change': 'edited a canvas',
  'note.add': 'added a note',
  'note.answer': 'replied to a note',
  'note.settle': 'changed the status of a note',
  'note.seen': 'received a note or reply',
  'chat.new': 'began a chat',
  'chat.say': 'wrote in a chat',
  'chat.answer': 'kept the answer in a chat',
  'chat.again': 'asked for another answer in a chat',
  'chat.model': 'went on with another AI model in a chat',
  'chat.tune': 'changed how a chat is answered',
  'tuning.usual': 'changed how new chats are answered',
  'mac_model.add': 'added a model of your own',
  'mac_model.change': 'changed a model of your own',
  'mac_model.open': 'opened something for a model of your own',
  'mac_model.away': 'put a model of your own away',
  'mac_model.back': 'took a model of your own back',
  'mac_engine.change': 'said where a program for models is',
  'trash.empty': 'emptied things out of the trash for good',
  'session.start': 'signed on',
  'session.continue': 'came back',
  'session.end': 'signed off',
  'clock.gap': 'saw the clock of this Mac jump',
  'requests.forget': 'cleared away its copies of old replies',
  // What is set on something that is no issue, where "the … of a …" would be no sentence.
  'status.hidden': 'changed whether a status is shown',
  'label.pick_one': 'changed how many labels of a group an issue can have',
  'brain.check_again_on': 'changed the day on which an entry of the shared brain is checked again',
  'brain.checked_by': 'changed who checked an entry of the shared brain',
  'team.related_by_name': 'changed whether issues that name each other count as tied',
  'team.who_checks': 'changed who checks an agent’s work in a team',
  'team.proof_rules': 'changed the proof that the work of a team needs',
}

/** The settings of the window, as the history calls them. The server gives the key that one is kept
    under, and that says nothing to anybody. */
const settingNames: Record<string, string> = {
  'look.theme': 'the theme', 'look.mode': 'whether the window is light or dark', 'look.font': 'the font',
  'look.rows': 'the height of a row', 'shell.sidebar': 'the width of the sidebar', 'shell.team': 'which team the sidebar shows',
  'shell.projects.folded': 'whether Projects is folded', 'shell.shift.folded': 'whether On shift now is folded',
}
const settingOf = (key: string) => settingNames[key] ?? (key.startsWith('view.') ? 'how a list of issues is shown' : 'a setting')

/** What happened, as a sentence without its end: "You changed the priority". */
export function pastInWords(line: Pick<PastLine, 'what' | 'by' | 'before' | 'after'> & { imported?: boolean }): string {
  // A newer server may know more. It is better to say little than something wrong.
  return knownInWords(line) ?? `${whoDid(line.by)} changed something`
}

/** The same, and nothing for a kind of change that nobody here has words for. */
export function knownInWords({ what, by, before, after, imported }: Pick<PastLine, 'what' | 'by' | 'before' | 'after'> & { imported?: boolean }): string | undefined {
  const who = whoDid(by)
  if (imported) {
    if (what.startsWith('check.')) return `The import records a check by ${by === 'owner' ? 'you' : who}`
    if (what === 'assigned') return by === 'system' ? 'Assigned before the import' : `${who} assigned it`
    if (!what.includes('.')) {
      const knownField = plain.includes(what) ? what : others[what]
      if (knownField !== undefined) return `${who} changed the ${knownField}`
      if (what.trim() !== '') return by === 'system' ? what : `${who}: ${what}`
    }
  }
  const [thing = '', deed = ''] = what.split('.')
  if (what === 'issue.not_related') {
    return after ? `${who} took away the tie to ${after}` : `${who} put the tie to ${before ?? 'the other issue'} back`
  }
  if (what === 'claim.end' && (by === 'owner' || by === 'system')) return `${who} ended the claim`
  if (what === 'pref.set') return `${who} changed ${settingOf(after ?? before ?? '')}`
  const known = deeds[what]
  if (known !== undefined) return `${who} ${known}`
  const it = thing === 'issue' ? 'it' : things[thing]
  if (it !== undefined && deed === 'trash') return `${who} put ${it} in the trash`
  if (it !== undefined && deed === 'put_back') return `${who} took ${it} out of the trash`
  if (what === 'issue.flag') return after === null ? `${who} took the flag off` : `${who} flagged it`
  if (what === 'issue.stuck') return after === null ? `${who} said that it isn’t stuck any more` : `${who} said that it is stuck`
  if (what === 'issue.outside') {
    return after === null
      ? `${who} took off the mark that it includes text from outside the crew`
      : `${who} marked that it includes text from outside the crew`
  }
  if (what === 'issue.project') {
    if (after === null) return `${who} took it out of its project`
    return before === null ? `${who} put it into a project` : `${who} moved it to another project`
  }
  if (what === 'issue.label' && (before === null) !== (after === null)) {
    const several = (after ?? before ?? '').includes(', ')
    return after === null
      ? `${who} took off ${several ? 'labels' : 'a label'}`
      : `${who} added ${several ? 'labels' : 'a label'}`
  }
  const field = plain.includes(deed) ? deed : others[deed]
  if (field === undefined || it === undefined) return undefined
  return thing === 'issue' ? `${who} changed the ${field}` : `${who} changed the ${field} of ${it}`
}

/** Whether a line shows what was there and what is there since. Where something went into the
    trash or came out of it, its words say all of it: "nothing" isn't what is there since. */
export function hasValues({ what, before, after }: Pick<PastLine, 'what' | 'before' | 'after'>): boolean {
  // Of a draft and of a setting the server gives only the key that it is kept under, which says nothing to anybody.
  if (what === 'draft.set' || what === 'pref.set') return false
  // The sentence says all of it.
  if (what === 'issue.outside' || what === 'issue.not_related') return false
  const deed = what.split('.')[1] ?? ''
  return deed !== 'trash' && deed !== 'put_back' && (before !== null || after !== null)
}

/** Texts of several sentences. They stand below their line, and not in it. */
export function isLong({ what, after, imported }: PastLine): boolean {
  const deed = what.split('.')[1] ?? (imported ? what : '')
  return after !== null && (['description', 'body', 'goal', 'agreement', 'text'].includes(deed) || after.length > 120)
}

const wentOn = 'Claims, answers, deciding checks and proof can’t be undone, because an agent went on from there.'
const isNew = 'What is new can’t be undone. Put it in the trash instead.'
const settings = 'Settings can’t be undone here. Set them back in Preferences.'
const gone = 'What was emptied out of the trash for good can’t be undone.'
const fromImport = 'An import can’t be undone. Check the original and make another copy.'
const account = 'A new account can’t be undone. Remove it on the page “AI accounts” instead.'
const removed = 'A removed account can’t be undone. Add it again on the page “AI accounts”.'
const hooks = 'Hooks can’t be undone here, because they are in the settings of another program. Add them or take them away on the page “Hooks”.'
const folder = 'What you said about a folder can’t be undone. Give the folder the other answer instead.'
const reasons: [RegExp, string][] = [
  [/^(?:claim|ask|check|proof|handoff)\./, wentOn],
  [/^(?:issue|label)\.create$|^(?:comment|attachment|link|brain|project|team)\.add$/, isNew],
  [/^pref\.|^folders\.ask$|^backup\.second_folder$/, settings],
  [/^folder\.name$/, folder],
  [/^trash\.empty$/, gone],
  [/^import\./, fromImport],
  [/^account\.add$/, account],
  [/^account\.remove$/, removed],
  [/^hooks\./, hooks],
]

/** Why some of these can't be undone, each reason once. */
export function whyNotUndone(lines: readonly PastLine[]): string[] {
  const said = lines
    .filter((line) => !line.can_undo && !line.undone)
    .flatMap(({ what, why_not, imported }) => {
      if (imported) return fromImport
      if (why_not?.startsWith('This only came with another change.')) return []
      if (why_not?.endsWith('removed for good.')) return gone
      if (why_not?.endsWith(' is in the trash.') && (what.startsWith('check.') || what === 'comment.trash' || what === 'comment.put_back')) {
        return why_not
      }
      return reasons.find(([kind]) => kind.test(what))?.[1] ?? []
    })
  return [...new Set(said)]
}
