import { few, listed } from '../../parts/listed.ts'
import type { CrewName } from '../../wire/CrewName.ts'
import type { ShownInTrash } from '../../wire/ShownInTrash.ts'
import type { Trash } from '../../wire/Trash.ts'
import type { TrashItem } from '../../wire/TrashItem.ts'
import { counted } from '../said/said.ts'

/** The same thing has the same key as long as it isn't put back. The line of the history that put
    it there never comes a second time, and its time can. If other projects are shared now, that
    needs another tick. */
export function keyOf({ kind, id, event, shared_projects }: ShownInTrash): string {
  return `${kind} ${id} ${String(event)} ${JSON.stringify(shared_projects ?? [])}`
}

export interface DraftQuestion {
  these: ShownInTrash[]
  message: string
  shown: string
  changed: boolean
}

/** Another window can put something back, even while the answer is on its way. */
export function draftsFor(chosen: readonly ShownInTrash[], drafts?: DraftQuestion): DraftQuestion | undefined {
  if (!drafts || chosen.length !== drafts.these.length) return undefined
  const keys = chosen.map(keyOf)
  return drafts.these.every((item, i) => keyOf(item) === keys[i]) ? drafts : undefined
}

/** What it is called in the list. */
export function calledInTrash({ kind, id, title }: TrashItem): string {
  if (kind === 'issue') return `${id}, ${title}`
  return kind === 'comment' || kind === 'message' ? `“${title}”` : title
}

const who = (author: string | null) => (author === 'owner' ? 'you' : author)

/** What it is, what it holds and where it was: "Issue with 2 files and 14 comments". */
export function heldInWords({ kind, holds, on, author, fact, project, shared_projects }: TrashItem): string {
  const issues = holds.open_issues + holds.finished_issues
  const all = [
    holds.pages > 0 && counted(holds.pages, kind === 'page' ? 'subpage' : 'page'),
    holds.projects > 0 && counted(holds.projects, 'project'),
    issues > 0 && counted(issues, 'issue'),
    holds.milestones > 0 && counted(holds.milestones, 'milestone'),
    holds.updates > 0 && counted(holds.updates, 'published update'),
    holds.canvases > 0 && counted(holds.canvases, 'canvas', 'canvases'),
    holds.notes > 0 && counted(holds.notes, 'note'),
    holds.files > 0 && counted(holds.files, 'file'),
    holds.messages > 0 && counted(holds.messages, 'message'),
    holds.comments > 0 && counted(holds.comments, 'comment'),
    holds.labels > 0 && counted(holds.labels, 'label'),
    holds.facts > 0 && `${counted(holds.facts, 'entry', 'entries')} of the shared brain`,
  ].filter((one) => one !== false)
  const inside = all.length > 0 ? ` with ${listed(all)}` : ''
  const there = on === null ? '' : ` on ${on}`
  switch (kind) {
    case 'issue':
      return `Issue${inside}`
    case 'project':
      return `Project${inside}`
    case 'team': {
      const shared = shared_projects.map(({ title, teams }) =>
        `“${title}” goes only if you remove ${teams.length === 2 ? 'both ' : ''}${listed(teams)} together`,
      )
      return [`Team${inside}`, ...shared].join('. ')
    }
    case 'crew':
      return `Agent${inside}`
    case 'own_field': return 'Custom field'
    case 'view': return 'Saved view'
    case 'docs_folder':
      return 'Folder in Docs. Files on your Mac stay where they are.'
    case 'page':
      return `Page${inside}`
    case 'canvas':
      return `Canvas${there}${inside}`
    case 'note':
      return `Note${there}${inside}`
    case 'look':
      return 'Saved look'
    case 'font':
      return `Font${inside}`
    case 'chat':
      return `Chat${inside}`
    case 'link':
      return `Link${there}`
    case 'file':
      return `File${there}${holds.versions > 1 ? `, ${counted(holds.versions, 'version')}` : ''}`
    case 'message':
      return author === null ? 'Room message' : `Room message by ${who(author) ?? ''}`
    case 'comment':
      return `Comment${there}${author === null ? '' : `, by ${who(author) ?? ''}`}`
    case 'initiative': return 'Initiative'
    case 'automation': return 'Automation'
    case 'house_rule': return 'Rule for agents'
    case 'milestone': return 'Milestone'
    case 'template':
      return 'Issue template'
    case 'status': return 'Status'
    case 'label': {
      // Issues have it, and projects can have it too.
      const has = [issues > 0 && counted(issues, 'issue'), holds.projects > 0 && counted(holds.projects, 'project')].filter(
        (one) => one !== false,
      )
      return has.length > 0 ? `Label on ${listed(has)}` : 'Unused label'
    }
    case 'fact': {
      const by = author === null ? '' : ` by ${who(author) ?? ''}`
      const what = fact === 'learned' ? `Learned${by}` : fact === 'rule' ? `Rule${by}` : `Decision${by}`
      return `${what}, in the shared brain${project === null ? '' : ` of ${project}`}`
    }
  }
}

/** What is in the trash by itself and still goes for good only together with something that was
    chosen: a sentence for each of those. The server refuses it as long as not all of them are
    chosen. Only what the list tells is in here: what is on an issue, and the issues of a team.
    That a project, a label or an entry of the shared brain belongs to a team or a project that
    goes, the list doesn't say. Then only the server's own no names it. */
export function goesOnlyWith(items: readonly TrashItem[], chosen: readonly TrashItem[], onNames?: (names: string[], key: string, where: string) => void): string[] {
  const selected = new Set(chosen)
  const left = items.filter((item) => !selected.has(item))
  if (left.length === 0) return []
  const issues = new Set(chosen.filter(({ kind }) => kind === 'issue').map(({ id }) => id))
  return chosen.flatMap((one) => {
    const isOfIt = (id: string | null) => id !== null && (one.kind === 'issue' ? id === one.id : id.startsWith(`${one.id}-`))
    const its = one.kind === 'issue' || one.kind === 'team'
      ? left.filter((item) => isOfIt(item.kind === 'issue' ? item.id : item.on))
      : []
    // An issue that is chosen with its team says itself what is on it.
    const own = one.kind === 'team' ? its.filter(({ on }) => on === null || !issues.has(on)) : its
    if (own.length === 0) return []
    const [is, goes, them] = own.length === 1 ? ['is', 'goes', 'it'] : ['are', 'go', 'them']
    const where = one.kind === 'issue' ? `on ${one.id}` : `in the team ${one.title}`
    const names = own.map(calledInTrash)
    if (names.length > 3) onNames?.(names, keyOf(one), where)
    return `${few(names)} ${is} ${where} and ${goes} only together with it. Tick ${them} too, or put ${them} back first.`
  })
}

/** Who still has the words of what is removed for good now. `until` is the day until which the
    last backup of today is kept, as it is said, or `null` if none was found. */
export function keptElsewhere(until: string | null, copies: number, hasFiles: boolean, unreadable: boolean): string {
  const others =
    copies > 0
      ? `${counted(copies, 'other copy', 'other copies')} of the database, from before a start or an upgrade, still ${copies === 1 ? 'has' : 'have'} them`
      : null
  let backups: string
  if (unreadable) backups = 'Nonlinear couldn’t read a backup folder. It may still contain copies.'
  else if (until === null) return others === null ? 'No backup has them.' : `No backup has them. But ${others}.`
  else backups = `Existing backups still contain copies. The last one keeps them until ${until}.`
  return [
    backups,
    others !== null && (unreadable ? `${others}.` : `${others} too.`),
    hasFiles && 'What was in files stays in the backup folder for as long as that is there.',
  ]
    .filter((one) => one !== false)
    .join(' ')
}

/** Why something of what was removed for good is still on this Mac, a sentence for each
    reason. Only one of them goes away by being tried again. What the server says of the backups
    can have words of the owner's in it, such as the name of a file. */
export function stillThere({ unfinished, files_that_stay: stay, files_may_stay_longer: longer }: Pick<Trash, 'unfinished' | 'files_that_stay' | 'files_may_stay_longer'>): string[] {
  const files = (count: number) => `${counted(count, 'file')} of what you removed for good`
  const [again, newer] = [stay.sent_again, stay.maybe_of_a_newer_copy]
  return [
    unfinished &&
      'Traces of permanently removed items may remain in Nonlinear’s files or chat folders. Nonlinear retries automatically.',
    again > 0 &&
      `${files(again)} ${again === 1 ? 'is' : 'are'} still there, because somebody sent the same file again and hasn’t attached it yet. If nobody does, ${again === 1 ? 'it goes by itself' : 'they go by themselves'} in a day or two.`,
    newer > 0 &&
      `${files(newer)} ${newer === 1 ? 'stays, because it' : 'stay, because they'} may belong to a newer copy of your data. Nonlinear never removes ${newer === 1 ? 'it' : 'them'} by itself.`,
    ...longer.map((why) => `Files may stay longer: ${why}`),
  ].filter((one) => one !== false)
}

/** What the owner has to do for those who are back in the crew, and whose account was removed
    meanwhile. */
export function withoutAccount(who: readonly CrewName[]): string | undefined {
  if (who.length === 0) return undefined
  return `${listed(who.map(({ name }) => name))} ${who.length === 1 ? 'has' : 'have'} no AI account. Choose one under Crew and accounts.`
}
