import { useRef } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Flag, FlagMark, StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { daysOver, Overdue, useClock, When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { Field } from '../../parts/field.tsx'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { flagsToShow } from '../panes/flags.ts'
import { Opened, PaneList, Panes, Quiet, Quote, Screen, useStaysOpen, type PaneGroup, type PaneListRef } from '../panes/panes.tsx'
import { Problem, useSending, type Drafts } from '../panes/sending.tsx'
import { sayInbox, sortInbox, type InboxKind, type InboxLine } from './lines.ts'
import './inbox.css'

export interface InboxProps extends Drafts {
  lines: readonly InboxLine[]
  /** When the owner was here before. It has to stay the same for as long as this visit lasts,
      or the lines would go to another place while they are read. */
  since: number
  crew: readonly CrewView[]
  /** The issue as it is now. */
  row: (issue: string) => IssueRow | undefined
  hrefOf: (issue: string) => string
  /** The number of the line that is open. `null`: the first one. */
  open: number | null
  onOpen: (line: number) => void
  onRead: (lines: readonly number[] | 'all') => void
  /** A comment on the issue. */
  onWrite: (issue: string, text: string) => Promise<void>
  /** Opens the menu that gives the issue to somebody. Without it there is no button. */
  onGive?: (issue: string) => void
  waitingHref: string
  off?: string | undefined
}

/** "Inbox": what happened. Nothing in it needs an answer. */
export function Inbox(props: InboxProps) {
  const { lines, since, open, onOpen, onRead, off } = props
  const list = useRef<PaneListRef>(null)
  const sending = useSending()
  const { look, well, before } = sortInbox(lines, since)
  const all = [...look, ...well, ...before]
  const isOpen = useStaysOpen(open === null ? null : String(open), all[0] && String(all[0].id))
  const shown = all.find(({ id }) => String(id) === isOpen)
  const sub = 'What happened. Nothing here waits for an answer.'

  if (all.length === 0) {
    return (
      <Screen title="Inbox" sub={sub}>
        <Quiet>
          <Empty icon="inbox" title="Nothing has happened yet" actions={<Button href={props.waitingHref}>Go to Waiting on you</Button>}>
            When an agent finishes something, gets stuck or hands it back, you read it here. What needs an answer from you
            stands under Waiting on you.
          </Empty>
        </Quiet>
      </Screen>
    )
  }

  const group = (key: string, title: string, some: readonly InboxLine[], more: Partial<PaneGroup>): PaneGroup[] =>
    some.length === 0
      ? []
      : [{ key, title, note: some.length, ...more, items: some.map((line) => ({ key: String(line.id), said: lineSaid(line, props), content: <Line line={line} row={props.row(line.issue)} /> })) }]
  const awayPart = <>While you were away<small>Since <When at={since} /></small></>
  const groups = [
    ...group('look', 'May need a look', look, { part: awayPart }),
    ...group('well', 'Went well', well, look.length === 0 ? { part: awayPart } : {}),
    ...group('before', 'Before that', before, { note: undefined, isPart: true }),
  ]
  return (
    <Screen
      title="Inbox"
      sub={sub}
      right={
        <Button
          icon="check"
          off={off}
          onPress={() => {
            onRead('all')
          }}
        >
          Mark all as read
        </Button>
      }
    >
      <Panes>
        <div className="inbox-list">
          <PaneList
            ref={list}
            label="What happened"
            groups={groups}
            open={shown ? String(shown.id) : null}
            onOpen={(key) => {
              const next = Number(key)
              onOpen(next)
              // Whoever goes on has read the one before, also the first, which opened by itself.
              const read = all.filter(({ id, read_at: at }) => at === null && (id === next || id === shown?.id)).map(({ id }) => id)
              if (read.length > 0 && off === undefined) onRead(read)
            }}
          />
        </div>
        {shown ? <Shown {...props} {...sending} key={shown.id} line={shown} /> : (
          <Quiet><Empty title="This isn’t here any more.">Choose something else at the left.</Empty></Quiet>
        )}
      </Panes>
    </Screen>
  )
}

function lineSaid(line: InboxLine, { row }: InboxProps) {
  return [line.read_at === null ? 'New' : '', sayInbox(line), line.issue, row(line.issue)?.title].filter(Boolean).join(', ')
}

function Line({ line, row }: { line: InboxLine; row: IssueRow | undefined }) {
  const isNew = line.read_at === null
  return (
    <>
      <span className="news-mark"><NewsMark kind={line.kind} /></span>
      <span className="news-words">
        <span className="news-first">
          <span className={isNew ? 'news-what news-what-new' : 'news-what'}><Words>{sayInbox(line)}</Words></span>
          <span className="news-when"><When at={line.at} /></span>
        </span>
        <span className="news-second">
          <span><Words>{row ? `${line.issue}, ${row.title}` : line.issue}</Words></span>
          {isNew && <span className="news-dot" role="img" aria-label="New" />}
        </span>
      </span>
    </>
  )
}

function NewsMark({ kind }: { kind: InboxKind }) {
  switch (kind) {
    case 'finished': return <StatusMark kind="done" size={17} silent />
    case 'sent_back': return <Icon name="undo" size={17} color="prog" />
    case 'pull_merged': return <Icon name="pr" size={17} color="rev" />
    case 'needs_somebody': return <FlagMark kind="needs_owner" size={17} silent />
    default: return <FlagMark kind="stuck" size={17} silent />
  }
}

type Way = ReturnType<typeof useSending>

function Shown({
  line, crew, row: rowOf, hrefOf, drafts, onDraft, onWrite, onGive, off, send, stateOf,
}: InboxProps & Way & { line: InboxLine }) {
  const row = rowOf(line.issue)
  const isLate = useClock((now) => row?.due_on != null && row.finished_at === null && daysOver(row.due_on, now) > 0)
  const says = sayInbox(line)
  // Only who has the issue is told about a comment on it.
  const has = row?.claim?.crew
  const key = `write-${line.issue}`
  const draft = drafts[key] ?? ''
  const { isSending, problem } = stateOf(key)
  const write = () => {
    if (off !== undefined || draft.trim() === '') return
    send(key, () => onWrite(line.issue, draft.trim()), () => {
      onDraft(key, null)
    })
  }
  // What the line itself says needn't be said twice.
  const said = line.kind === 'stuck' ? 'stuck' : line.kind === 'needs_somebody' ? 'needs_owner' : undefined
  const flags = row ? flagsToShow(row, isLate).filter(({ kind }) => kind !== said) : []
  return (
    <Opened
      face={
        line.by === null
          ? <span className="news-face"><NewsMark kind={line.kind} /></span>
          : <span className="opened-face"><Portrait name={line.by} face={crew.find(({ name }) => name === line.by)?.portrait} size={52} silent /></span>
      }
      who={<h2><Words>{says}</Words></h2>}
      about={<TextLink href={hrefOf(line.issue)}><Words>{row ? `${line.issue}, ${row.title}` : line.issue}</Words></TextLink>}
    >
      {line.text && (
        <div className="news-said">
          <Quote text={line.text} />
          <p className="opened-note">{line.by && <><Words>{line.by}</Words>, </>}<When at={line.at} form="at" /></p>
        </div>
      )}
      {flags.length > 0 && (
        <div className="news-flags">
          {flags.map(({ kind, words }) => (
            <Flag key={kind} kind={kind}>{kind === 'overdue' && row?.due_on ? <Overdue on={row.due_on} /> : words}</Flag>
          ))}
        </div>
      )}
      {(has !== undefined || draft !== '') && (
        <div className="news-write">
          <Field
            label={`Write to ${has ?? 'whoever takes it'}`}
            hideLabel
            placeholder={`Write to ${has ?? 'whoever takes it'}`}
            lines={1}
            value={draft}
            isReadOnly={isSending}
            onChange={(text) => {
              onDraft(key, text)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && event.metaKey) write()
              else event.continuePropagation()
            }}
            end={<Button icon="send" isDisabled={draft.trim() === ''} isPending={isSending} off={off} onPress={write}>Send</Button>}
          />
          <Problem kept>{problem}</Problem>
          <p className="opened-note">
            <Words>
              {has === undefined ? 'Nobody has it now. It is kept on the issue as a comment.' : `${has} reads it at its next step. It is kept on the issue as a comment.`}
            </Words>
          </p>
        </div>
      )}
      <div className="opened-acts">
        <Button icon="mine" href={hrefOf(line.issue)}>{`Open ${line.issue}`}</Button>
        {onGive && row?.finished_at === null && (
          <Button
            icon="crew"
            off={off}
            onPress={() => {
              onGive(line.issue)
            }}
          >
            {has === undefined ? 'Give it to somebody' : 'Give it to somebody else'}
          </Button>
        )}
      </div>
    </Opened>
  )
}
