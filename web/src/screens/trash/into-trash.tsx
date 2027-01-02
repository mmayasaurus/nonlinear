import { RestOf } from '../../parts/long-list.tsx'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { Portrait } from '../../icons/portraits.tsx'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { TextLink } from '../../parts/link.tsx'
import { few } from '../../parts/listed.ts'
import { Words } from '../../parts/long-words.tsx'
import type { BeforeTrash } from '../../wire/BeforeTrash.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { HeldIssue } from '../../wire/HeldIssue.ts'
import { Refused } from '../said/refused.tsx'
import { counted } from '../said/said.ts'
import './into-trash.css'

export interface IntoTrashProps {
  /** What it is called while the server is still being asked. */
  name: string
  /** What the server says goes along, and who works there. It is new whenever that changes. */
  before: BeforeTrash | undefined
  /** Why nobody could say what goes along. */
  problem?: string | undefined
  crew: readonly CrewView[]
  /** The page of an issue, once there is one. */
  hrefOf: (issue: string) => string | undefined
  onYes: () => void
  onClose: () => void
  returnTo?: ReturnTo | undefined
  isSaving: boolean
  refused?: string | undefined
  off?: string | undefined
}

/** The question before a project, a team or a label goes into the trash, with all that goes
    along and the claims that will end. */
export function IntoTrash(props: IntoTrashProps) {
  const { name, before, problem, crew, hrefOf, onYes, onClose, returnTo, isSaving, refused, off } = props
  const held = before && (before.kind === 'project' || before.kind === 'team') ? before.held : []
  return (
    <Dialog
      title={`Move ${name} to Trash?`}
      sub={before && goesAlong(before).length > 0 ? (before.kind === 'label' ? 'It comes off these:' : 'This goes with it:') : undefined}
      width={500}
      isOpen
      onClose={onClose}
      {...(returnTo && { returnTo })}
      actions={
        <>
          <Button onPress={onClose}>{isSaving ? 'Close' : 'Cancel'}</Button>
          <Button look="primary" isDisabled={!before} isPending={isSaving} off={off} onPress={onYes}>
            {held.length ? 'End claims and move to Trash' : 'Move to Trash'}
          </Button>
        </>
      }
    >
      <div className="into-trash">
        {before ? <Along before={before} /> : <p role="status">{problem ?? 'Checking which items will move together…'}</p>}
        {held.length > 0 && <Held {...{ held, crew, hrefOf }} />}
        {refused !== undefined && <Refused what="Nothing was changed.">{refused}</Refused>}
      </div>
    </Dialog>
  )
}

/** Each thing that goes along: its icon, how many, and what they are. */
function goesAlong({ kind, holds }: BeforeTrash): [IconName, number, string][] {
  const { open_issues: open, finished_issues: finished, projects, pages, files, facts, labels } = holds
  const issues = open + finished
  const some = (count: number, one: string, several = `${one}s`) => (count === 1 ? one : several)
  const howFar = open === 0 ? 'finished' : finished === 0 ? 'open' : `${String(open)} open, ${String(finished)} finished`
  const all: [IconName, number, string][] = [
    ['text', pages, some(pages, kind === 'page' ? 'subpage' : 'page')],
    ['folder', projects, some(projects, 'project')],
    ['mine', issues, `${some(issues, 'issue')}: ${howFar}`],
    ['goal', holds.milestones, some(holds.milestones, 'milestone')],
    ['write', holds.updates, some(holds.updates, 'published update')],
    ['comment', holds.messages, some(holds.messages, 'room message')],
    ['file', files, `${some(files, 'file')} on them`],
    ['tag', labels, some(labels, 'label')],
    ['brain', facts, facts === 1 ? 'decision, rule or thing that an agent learned' : 'decisions, rules and things that agents learned'],
  ]
  // Of a label only who has it counts: the files of those stay where they are.
  return all.filter(([icon, count]) => count > 0 && (kind !== 'label' || icon === 'mine' || icon === 'folder'))
}

function Along({ before }: { before: BeforeTrash }) {
  const { kind, nowhere, decisions } = before
  const along = goesAlong(before)
  return (
    <>
      {along.length > 0 && (
        <ul className="into-trash-list">
          {along.map(([icon, count, what]) => (
            <li key={icon}>
              <Icon name={icon} size={18} color="mut" />
              <span><strong>{count.toLocaleString('en')}</strong> {what}</span>
            </li>
          ))}
        </ul>
      )}
      <p>
        {kind === 'label'
          ? along.length === 0
            ? 'No issues or projects use this label. You can restore it until you empty Trash.'
            : 'You can restore this label until you empty Trash. Restoring it puts it back on the issues and projects listed above.'
          : before.held.length
            ? 'Moving this to Trash ends the claims below. Restoring it won’t restart them.'
            : kind === 'status' ? 'You can restore this status until you empty Trash.' : 'No one is working on it now. You can restore everything until you empty Trash.'}
      </p>
      {decisions.length > 0 && (
        <p>{`${counted(decisions.length, 'decision')} of yours ${decisions.length === 1 ? 'stays' : 'stay'} in the shared brain, because others go by ${decisions.length === 1 ? 'it' : 'them'}.`}</p>
      )}
      {nowhere.length > 0 && (
        <p><Words>{`${few(nowhere)} ${nowhere.length === 1 ? 'works' : 'work'} only in this team, so ${nowhere.length === 1 ? 'it' : 'they'} can’t take any issue then.`}</Words></p>
      )}
      <RestOf names={nowhere} label="Agents" />
    </>
  )
}

function Held({ held, crew, hrefOf }: Pick<IntoTrashProps, 'crew' | 'hrefOf'> & { held: readonly HeldIssue[] }) {
  return (
    <ul className="into-trash-held">
      {held.map((one) => (
        <li key={one.id}>
          <Portrait name={one.crew} face={crew.find((its) => its.name === one.crew)?.portrait} size={24} silent />
          <strong><Words>{one.crew}</Words></strong>
          <span className="into-trash-issue"><Linked href={hrefOf(one.id)}>{one.id}</Linked> <Words>{one.title}</Words></span>
        </li>
      ))}
    </ul>
  )
}

function Linked({ href, children }: { href: string | undefined; children: string }) {
  return href === undefined ? <span className="into-trash-id">{children}</span> : <TextLink href={href}>{children}</TextLink>
}
