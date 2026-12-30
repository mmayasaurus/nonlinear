import { use, useRef, useState } from 'react'
import { FromOutside, StatusMark } from '../../icons/marks.tsx'
import { whileAway } from '../../parts/away.ts'
import { AllOff } from '../../parts/off.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { useNextLine } from '../../parts/lines.ts'
import { Leads, TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuSection } from '../../parts/menu.tsx'
import type { IssueView } from '../../wire/IssueView.ts'
import type { NamedIn } from '../../wire/NamedIn.ts'
import type { Link } from '../../wire/Link.ts'
import type { StatusView } from '../../wire/StatusView.ts'
import { FoundLine, foundMark } from './found-line.tsx'
import { Goes, Part, useNeighbor, useOwnDoing } from './pieces.tsx'
import type { FoundIssue, IssuePageProps, TieKind, To, Writing } from './props.ts'
import { SavingNote } from './saving.tsx'

/** The window's own words for how two issues belong together. */
const ties: readonly { kind: TieKind; name: string; note: string }[] = [
  { kind: 'blocks', name: 'Blocks', note: 'The other one has to wait for this one.' },
  { kind: 'blocked_by', name: 'Is blocked by', note: 'This one has to wait for the other one.' },
  { kind: 'parent', name: 'Belongs to', note: 'It is a part of the other one, as a sub-issue.' },
  { kind: 'duplicate_of', name: 'Is the same as', note: 'One of the two is enough.' },
  { kind: 'related', name: 'Has to do with', note: 'Whoever works on one should know the other.' },
]
/** How an issue that was found is tied to this one already, said of that issue. */
const tiedAs: Record<string, string> = {
  child: 'A sub-issue of it',
  parent: 'It belongs to this',
  blocks: 'Blocked by it',
  blocked_by: 'Blocks it',
  related: 'Has to do with it',
  duplicate_of: 'The same as it',
  duplicated_by: 'The same as it',
}
const sameTie = (has: string, how: TieKind | null) => has === how || (has === 'duplicated_by' && how === 'duplicate_of')

const tieName = (kind: string) =>
  ties.find((one) => one.kind === (kind === 'duplicated_by' ? 'duplicate_of' : kind))?.name ?? 'Has to do with'

interface TiesProps {
  issue: IssueView
  statuses: readonly StatusView[]
  to: To
  writing: Writing
  found: readonly FoundIssue[] | null
  onSearch: (typed: string) => void
  onTie: (kind: TieKind, other: string) => void
  onUntie: (link: Link) => void
  onNotRelated: (from: string) => void
  onAllMentions?: (() => void) | undefined
  moreMentions?: IssuePageProps['moreMentions']
  onAddSubIssue?: (() => void) | undefined
}

/** The other issue's status is only a name here. A team can have named it as it likes. */
function kindOf({ status, open }: Link, statuses: readonly StatusView[]): string {
  return statuses.find(({ name }) => name === status)?.kind ?? (open ? 'todo' : 'done')
}

/** What it is a part of, above its title. */
export function BelongsTo({ issue, statuses, to, writing, onUntie }: Pick<TiesProps, 'issue' | 'statuses' | 'to' | 'writing' | 'onUntie'>) {
  const parent = issue.links.find(({ kind }) => kind === 'parent')
  if (!parent) return null
  return <Parent parent={parent} statuses={statuses} to={to} writing={writing} onUntie={onUntie} />
}

/** A tie by its kind and its other issue. */
const keyOf = (line: Link | NamedIn) => 'id' in line ? `named ${line.id}` : `${line.kind} ${line.issue}`

function Parent({ parent, statuses, to, writing, onUntie }: Pick<TiesProps, 'statuses' | 'to' | 'writing' | 'onUntie'> & { parent: Link }) {
  /** Whether it was taken away from here. Then the keys go on at once. */
  const { did, isMine } = useOwnDoing(writing)
  // It goes with its menu. The title below it is the nearest thing that stays.
  const title = () => document.querySelector<HTMLElement>('.issue-title-words, .issue-title input')
  const box = useGoesAway<HTMLDivElement>(title, () => isMine(keyOf(parent)))
  return (
    <div ref={box} className="issue-parent">
      <span>Belongs to</span>
      <StatusMark kind={kindOf(parent, statuses)} name={parent.status} size={15} />
      <TextLink href={to.issue(parent.issue)}>
        <Words>{`${parent.issue}, ${parent.title}`}</Words>
      </TextLink>
      {parent.outside && <FromOutside />}
      <Untie
        link={parent}
        returnTo={title}
        onUntie={(link) => {
          did('ties', keyOf(link))
          onUntie(link)
        }}
      />
    </div>
  )
}

function Untie({ link, onUntie, returnTo }: { link: Link; onUntie: (link: Link) => void; returnTo?: ReturnTo }) {
  return (
    <Menu
      label={link.issue}
      width={190}
      returnTo={returnTo}
      button={<IconButton icon="more" label={`More about the tie to ${link.issue}`} size={28} iconSize={17} />}
    >
      <MenuItem
        icon="close"
        onAction={() => {
          onUntie(link)
        }}
      >
        Take it away
      </MenuItem>
    </Menu>
  )
}

const subsOf = ({ links }: IssueView) => links.filter(({ kind }) => kind === 'child')
const othersOf = ({ links, named_in }: IssueView) => [
  ...links.filter(({ kind }) => kind !== 'child' && kind !== 'parent'),
  ...named_in.filter((line) => line.related),
]

function AddSub({ onAddSubIssue }: Pick<TiesProps, 'onAddSubIssue'>) {
  if (!onAddSubIssue) return null
  return (
    <Button look="quiet" size="small" icon="plus" onPress={onAddSubIssue}>
      Add a sub-issue
    </Button>
  )
}

/** The sub-issues, and the other issues it is tied to. */
export function Ties(props: TiesProps) {
  const { issue, writing } = props
  const [subs, others] = [subsOf(issue), othersOf(issue)]
  const untied = issue.named_in.filter((line) => !line.related)
  const count = issue.named_in_total - issue.related_by_name
  const tied = others.filter((line) => 'kind' in line).length + issue.related_by_name
  return (
    <>
      {subs.length > 0 && (
        <Part name="Sub-issues" count={`${String(subs.filter(({ open }) => !open).length)} of ${String(subs.length)} done`} add={<AddSub {...props} />}>
          <Rows {...props} links={subs} />
        </Part>
      )}
      {others.length > 0 && (
        <Part name="Other issues" add={<Tie {...props}>Add another</Tie>}>
          <MentionRows {...props} links={others} count={tied} named />
          <SavingNote place="ties" writing={writing} />
        </Part>
      )}
      {count > 0 && (
        <Part name="Named in" count={String(count)}>
          <MentionRows {...props} links={untied} count={count} named={false} />
        </Part>
      )}
    </>
  )
}

/** What somebody tied stands there whole. Of what only names the issue, five to begin with. */
function MentionRows({ links, count, named, ...props }: TiesProps & { links: (Link | NamedIn)[]; count: number; named: boolean }) {
  const { moreMentions: more } = props
  const [all, setAll] = useState(false)
  const rows = useRef<HTMLDivElement>(null)
  const away = whileAway(use(AllOff))
  const first = links.filter((line) => 'kind' in line).length + 5
  const shown = all ? links : links.slice(0, first)
  const next = () => rows.current?.querySelector<HTMLElement>(`li:nth-child(${String(first + 1)}) a`) ?? rows.current?.querySelector<HTMLElement>('li:last-child a')
  return (
    <>
      <div ref={rows}>
        <Rows {...props} links={shown} named={named} />
      </div>
      <AllOff value={undefined}>
        {!all && count > first && (
          <Goes returnTo={next}>
            <Button look="quiet" size="small" off={links.length > first ? undefined : away} onPress={() => {
              setAll(true)
              props.onAllMentions?.()
            }}>{`Show all ${String(count)}`}</Button>
          </Goes>
        )}
        {all && (more?.problem ? (
          <Goes returnTo={next}>
            <span role="alert" className="issue-note">{more.problem}</span>
            <Button look="quiet" size="small" off={away} onPress={more.again}>Try again</Button>
          </Goes>
        ) : more?.loading ? (
          <span role="status" className="issue-note">Loading…</span>
        ) : links.length < count && (
          <span className="issue-note">{`${String(count - links.length)} more`}</span>
        ))}
      </AllOff>
    </>
  )
}

/** The ways to add the first one. They need no part of their own. */
export function FirstTies(props: TiesProps) {
  const { issue, writing } = props
  const [subs, others] = [subsOf(issue), othersOf(issue)]
  if (subs.length > 0 && others.length > 0) return null
  return (
    <div className="issue-more-ways">
      {subs.length === 0 && <AddSub {...props} />}
      {others.length === 0 && <Tie {...props}>Tie it to another issue</Tie>}
      {others.length === 0 && <SavingNote place="ties" writing={writing} />}
    </div>
  )
}

function Rows({ links, named = false, statuses, to, writing, onUntie, onNotRelated, onTie }: TiesProps & { links: readonly (Link | NamedIn)[]; named?: boolean }) {
  /** Whether a tie was taken away from here. Then the keys go on at once. */
  const { did, isMine } = useOwnDoing(writing)
  const list = useNextLine(isMine)
  return (
    <ul ref={list} className="issue-lines">
      {links.map((link) => (
        <Row
          key={keyOf(link)}
          name={keyOf(link)}
          link={link}
          named={named}
          statuses={statuses}
          to={to}
          onChange={() => {
            did('ties', keyOf(link))
            if ('issue' in link) onUntie(link)
            else if (link.related) onNotRelated(link.id)
            else onTie('related', link.id)
          }}
        />
      ))}
    </ul>
  )
}

function Row({ name, link, named, statuses, to, onChange }: Pick<TiesProps, 'statuses' | 'to'> & { name: string; link: Link | NamedIn; named: boolean; onChange: () => void }) {
  const row = useRef<HTMLLIElement>(null)
  const neighbor = useNeighbor()
  const id = 'id' in link ? link.id : link.issue
  const change = () => {
    neighbor.note(row.current)
    onChange()
  }
  return (
    <li ref={row} data-key={name} className="issue-other">
      <Leads href={to.issue(id)} className="issue-other-link">
        {named && <span className="issue-other-tie">{tieName('kind' in link ? link.kind : 'related')}</span>}
        <StatusMark kind={'id' in link ? link.status_kind : kindOf(link, statuses)} name={link.status} />
        <span className="issue-other-id">{id}</span>
        <span className="issue-other-title">
          <Words>{link.title}</Words>
        </span>
        {link.outside && <FromOutside />}
        {'times' in link && (link.related || link.times > 1) && (
          <span className="issue-note">{[link.related && 'named there', link.times > 1 && `${String(link.times)} times`].filter(Boolean).join(' ')}</span>
        )}
      </Leads>
      {'id' in link ? (
        <Menu
          label={id}
          width={190}
          returnTo={neighbor.returnTo}
          button={<IconButton icon="more" label={`More about the mention in ${id}`} size={28} iconSize={17} />}
        >
          <MenuItem onAction={change}>{link.related ? 'Take it away' : 'Tie it to this issue'}</MenuItem>
          <MenuItem href={to.issue(id)}>Open</MenuItem>
        </Menu>
      ) : (
        <Untie link={link} returnTo={neighbor.returnTo} onUntie={change} />
      )}
    </li>
  )
}

/** First how the two belong together, then which one it is. */
function Tie({ issue, writing, found, onSearch, onTie, children }: TiesProps & { children: string }) {
  const [how, setHow] = useState<TieKind | null>(null)
  const [isChoosing, setChoosing] = useState(false)
  const [typed, setTyped] = useState('')
  const at = useRef<HTMLSpanElement>(null)
  const tied = new Map(issue.links.map((link) => [link.issue, link.kind]))
  const parent = issue.links.find(({ kind }) => kind === 'parent')
  const button = () => at.current?.querySelector('button')
  return (
    <span ref={at} className="issue-tie">
      <Menu
        label={`How ${issue.id} belongs to another issue`}
        width={330}
        isOpen={isChoosing}
        onOpenChange={setChoosing}
        button={
          <Button look="quiet" size="small" icon="plus" isPending={writing.saving.ties?.state === 'saving'}>
            {children}
          </Button>
        }
      >
        <MenuSection title={`${issue.id}…`}>
          {ties.map(({ kind, name, note }) => (
            <MenuItem
              key={kind}
              note={note}
              onAction={() => {
                setTyped('')
                setHow(kind)
              }}
            >
              {name}
            </MenuItem>
          ))}
        </MenuSection>
      </Menu>
      <Menu
        label={`${issue.id} ${how ? tieName(how).toLowerCase() : ''}`}
        width={470}
        anchor={at}
        isOpen={how !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setHow(null)
        }}
        returnTo={button}
        head={
          <div className="issue-tie-head">
            <span className="issue-tie-back">
              <IconButton
                icon="chevron"
                label="Back to how they belong together"
                size={26}
                iconSize={14}
                onPress={() => {
                  setHow(null)
                  setChoosing(true)
                }}
              />
            </span>
            <strong>{`${issue.id} ${how ? tieName(how).toLowerCase() : ''}…`}</strong>
            {/* An issue belongs to one other issue only. So this is said before one is chosen. */}
            {how === 'parent' && parent && <span className="issue-note">{`It belongs to ${parent.issue} now. The one that you choose takes its place.`}</span>}
          </div>
        }
        search="Find an issue"
        searchNote={<span className="issue-note">Number or words</span>}
        onSearch={(now) => {
          setTyped(now)
          onSearch(now)
        }}
        filter={false}
        nothing={found === null ? 'Searching…' : 'No issue has this number or these words.'}
      >
        {(found ?? [])
          .filter(({ id }) => id !== issue.id)
          .map((one) => {
            const has = tied.get(one.id)
            // Tied in this way already, it can't be tied so again. Tied in another way, it can:
            // a sub-issue can also block it.
            const isSame = has !== undefined && sameTie(has, how)
            const words = isSame ? 'Tied already' : has === undefined ? null : (tiedAs[has] ?? 'Tied already')
            return (
            <MenuItem
              key={one.id}
              text={`${one.id} ${one.title}`}
              icon={foundMark(one)}
              isDisabled={isSame}
              right={
                words === null && !one.outside ? undefined : (
                  <>
                    {words}
                    {one.outside && <FromOutside />}
                  </>
                )
              }
              onAction={() => {
                if (how) onTie(how, one.id)
              }}
            >
              <FoundLine issue={one} typed={typed} />
            </MenuItem>
            )
          })}
      </Menu>
    </span>
  )
}
