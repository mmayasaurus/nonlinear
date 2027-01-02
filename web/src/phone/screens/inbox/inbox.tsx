import { Link } from 'react-aria-components/Link'
import { Tab, TabList, TabPanel, Tabs } from 'react-aria-components/Tabs'
import { Icon } from '../../../icons/icon.tsx'
import { FlagMark, FromOutside, StatusMark } from '../../../icons/marks.tsx'
import { When } from '../../../parts/ago.tsx'
import { Empty } from '../../../parts/empty.tsx'
import { Title } from '../../../parts/title.tsx'
import { Words } from '../../../parts/long-words.tsx'
import type { IssueRow } from '../../../wire/IssueRow.ts'
import type { Around } from '../../around.ts'
import { Goes } from '../../parts/goes.tsx'
import { Round } from '../../parts/press.tsx'
import { Place, Rows } from '../../parts/screen.tsx'
import { WhileAway, type Away } from './away.tsx'
import { sayNews, type NewsLine } from './lines.ts'
import '../waiting/waiting.css'
import './inbox.css'

export type InboxPart = 'matters' | 'rest'

export interface InboxProps {
  around: Around
  /** Only after an hour away, or what is set, and only if there is something. */
  away: Away | null
  /** What is about the owner: answers to them, and issues that they follow. The newest first. */
  matters: readonly NewsLine[]
  rest: readonly NewsLine[]
  part: InboxPart
  onPart: (part: InboxPart) => void
  /** The issue of a line, for its title. */
  issueOf: (issue: string) => Pick<IssueRow, 'title' | 'outside'> | undefined
  /** It counts on the Mac too. */
  onRead: (lines: number[]) => void
}

/** What happened. Nothing here waits for an answer: that stands under Waiting. */
export function Inbox({ around, away, matters, rest, part, onPart, issueOf, onRead }: InboxProps) {
  const unread = [...(away ? [...away.look, ...away.well] : []), ...matters, ...rest].filter(({ read_at }) => read_at === null).map(({ id }) => id)
  const line = (one: NewsLine) => <li key={one.id} data-key={one.id}><News one={one} about={issueOf(one.issue)} href={around.to.issue(one.issue)} onRead={onRead} /></li>
  const parts = [{ id: 'matters', name: 'What matters', lines: matters }, { id: 'rest', name: 'The rest', lines: rest }] as const
  return (
    <Place
      name="Inbox"
      tab="inbox"
      around={around}
      // Once it is off it takes no focus, so that goes to the page.
      extra={<Goes key={String(unread.length === 0)}><Round icon="check" label="Mark all as read" isDisabled={unread.length === 0} onPress={() => { onRead(unread) }} /></Goes>}
    >
      {away && <WhileAway {...away} line={line} />}
      <Tabs className="parts" selectedKey={part} onSelectionChange={(id) => { onPart(id === 'rest' ? 'rest' : 'matters') }}>
        <TabList className="parts-list" aria-label="Which part">
          {parts.map(({ id, name, lines }) => <Tab key={id} id={id} className="part-tab">{name} {lines.length}</Tab>)}
        </TabList>
        {parts.map(({ id, lines }) => (
          <TabPanel key={id} id={id} className="part-panel">
            {lines.length === 0 ? (
              <Empty title={id === 'matters' ? 'No new activity for you' : 'No other activity'}>
                {id === 'matters' ? 'Replies and updates on items you follow appear here.' : 'Other activity from your agents appears here.'}
              </Empty>
            ) : (
              <>
                {away && <h2 className="before-that">Before that</h2>}
                <Rows>{lines.map(line)}</Rows>
              </>
            )}
          </TabPanel>
        ))}
      </Tabs>
    </Place>
  )
}

function News({ one, about, href, onRead }: { one: NewsLine; about: ReturnType<InboxProps['issueOf']>; href: string; onRead: (lines: number[]) => void }) {
  const isNew = one.read_at === null
  return (
    <Link className="row news" href={href} onPress={() => { if (isNew) onRead([one.id]) }}>
      <NewsMark kind={one.kind} />
      <span className="row-words">
        <span className="row-first">
          <span className={isNew ? 'row-what' : 'row-what row-what-read'}><Words>{sayNews(one)}</Words></span>
          <span className="row-when"><When at={one.at} /></span>
        </span>
        <span className="news-about small">
          <span className="news-title"><Title lines={1}>{about === undefined ? one.issue : `${one.issue}, ${about.title}`}</Title></span>
          {isNew && <span className="news-new" role="img" aria-label="New" />}
        </span>
        {about?.outside && <FromOutside />}
      </span>
    </Link>
  )
}

function NewsMark({ kind }: { kind: NewsLine['kind'] }) {
  switch (kind) {
    case 'answered_you': return <Icon name="comment" size={22} color="mut" />
    case 'finished': return <StatusMark kind="done" size={22} silent />
    case 'sent_back': return <Icon name="undo" size={22} color="prog" />
    case 'pull_merged': return <Icon name="pr" size={22} color="rev" />
    case 'vote_ended': return <Icon name="number" size={22} color="mut" />
    case 'opinions_ended': return <Icon name="comment" size={22} color="mut" />
    case 'needs_somebody': return <FlagMark kind="needs_owner" size={22} silent />
    default: return <FlagMark kind="stuck" size={22} silent />
  }
}
