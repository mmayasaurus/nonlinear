import { use, useRef, type ReactNode, type RefObject } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { FromOutside } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { sendKeyCaps, sendKeyHint, sendsHere } from '../../keys.ts'
import { When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import type { FocusEditor } from '../../parts/page/page-text.tsx'
import { PageField } from '../../parts/page/page-field.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { Leads, TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Markdown } from '../../parts/markdown.tsx'
import { AllOff } from '../../parts/off.tsx'
import { useSendGuard, useSendWith } from '../../parts/send-with.ts'
import type { AskView } from '../../wire/AskView.ts'
import type { AttachmentView } from '../../wire/AttachmentView.ts'
import type { CommentView } from '../../wire/CommentView.ts'
import type { Handoff } from '../../wire/Handoff.ts'
import { NoFile } from '../files/no-file.tsx'
import { ShowTexts } from '../history/texts.tsx'
import { listed } from '../../parts/listed.ts'
import { roomExtras } from '../rooms/write.tsx'
import { PairHere } from '../rooms/pair-here.tsx'
import type { ReactsTo } from '../yours/made-of.ts'
import { Reactions } from '../yours/reactions.tsx'
import { called, type Happened, type OneDay } from './happened.ts'
import { TextInPlace } from './in-place.tsx'
import { Attach, Face, Part, useOwnDoing, type People } from './pieces.tsx'
import { isOnItsWay, placeOf, sentFrom, type IssuePageProps, type To, type Writing } from './props.ts'
import { forget, SavingNote } from './saving.tsx'

interface ActivityProps extends Pick<IssuePageProps, 'talkHref' | 'underReport' | 'underComment' | 'onComment' | 'onEditComment' | 'onTrashComment' | 'onOlder' | 'onShowTexts'> {
  onAttach: (files: File[]) => void
  underAnswer?: ((ask: AskView) => ReactNode) | undefined
  days: readonly OneDay[]
  commentIsGoing: boolean
  isMore: boolean
  people: People
  to: To
  writing: Writing
  commentField?: RefObject<HTMLTextAreaElement | null>
  commentEditor?: RefObject<FocusEditor | null> | undefined
  reactions?: NonNullable<IssuePageProps['yours']>['reactions']
}

/** What happened, the newest at the end, and what you have to say about it. */
export function Activity({ days, isMore, people, to, writing, commentField, commentEditor, ...does }: ActivityProps) {
  // A comment can go while somebody changes it: the next entry gets the focus, and the keys rest.
  /** Whether a comment was put in the trash from here. */
  const { did, isMine } = useOwnDoing(writing)
  const list = useNextLine(isMine)
  const onTrashComment = (id: number) => {
    did(placeOf('comment', id), placeOf('comment', id))
    does.onTrashComment(id)
  }
  return (
    <Part
      name="Activity"
      add={
        to.history !== null && (
          <Button look="quiet" size="small" icon="away" href={to.history}>
            Show history
          </Button>
        )
      }
    >
      {isMore && (
        <p className="issue-quiet">
          The oldest changes aren’t here.{' '}
          {does.onOlder && <Button look="text" again onPress={does.onOlder}>Show older changes</Button>}
          {!does.onOlder && to.history !== null && <TextLink href={to.history}>View full history</TextLink>}
        </p>
      )}
      <ol ref={list} className="issue-happened">
        {days.map(({ day, at, all }) => (
          <li key={day}>
            <h3 className="issue-day">
              <When at={at} form="day" />
            </h3>
            <ol>
              {all.map((one) => (
                <One key={one.key} one={one} people={people} to={to} writing={writing} {...does} onTrashComment={onTrashComment} />
              ))}
            </ol>
          </li>
        ))}
      </ol>
      <Say commentEditor={commentEditor} room={to.room} writing={writing} commentIsGoing={does.commentIsGoing} onComment={does.onComment} onAttach={does.onAttach} {...(commentField && { commentField })} />
    </Part>
  )
}

type OneProps = Omit<ActivityProps, 'days' | 'isMore'> & { one: Happened }

function One({ one, people, to, writing, reactions, talkHref, underReport, underAnswer, underComment, onEditComment, onTrashComment, onShowTexts }: OneProps) {
  const under = (about: string, what: ReactsTo) => reactions && <Under about={about} what={what} reactions={reactions} />
  const { at, by } = one
  if (one.is === 'talk') {
    return (
      <li data-key={one.key}>
        <PairHere talk={one.talk} faces={(name) => people.crew.find((agent) => agent.name === name)?.portrait} owner={people.owner} href={talkHref?.(one.talk) ?? ''} />
      </li>
    )
  }
  if (one.is === 'change') {
    return (
      <li data-key={one.key} className="issue-change">
        <Face of={by} people={people} plain={one.byPerson} />
        <span className="issue-change-says">
          <Words>{one.says}</Words>
          {one.outside && <FromOutside />}
          {one.texts !== undefined && onShowTexts && <ShowTexts event={one.texts} words={one.says} show={onShowTexts} />}
        </span>
        <span className="issue-note">
          <When at={at} form="time" />
        </span>
      </li>
    )
  }
  const said = (title: string, inner: ReactNode, outside = false, edited?: number) => (
    <li data-key={one.key} tabIndex={one.is === 'ask' ? -1 : undefined} className="issue-said">
      {/* Somebody outside can have the name of an agent, and doesn't get its face. */}
      {outside ? <Portrait name={by} size={22} silent /> : <Face of={by} people={people} plain={one.is === 'comment' && one.comment.author_is_person} />}
      <div className="issue-said-all">
        <div className="issue-said-head">
          <strong>
            <Words>{title}</Words>
          </strong>
          <span className="issue-note">
            <When at={at} form="time" />
            {edited !== undefined && <>, edited <When at={edited} form="near" /></>}
          </span>
          {outside && <FromOutside />}
        </div>
        {inner}
      </div>
    </li>
  )
  if (one.is === 'ask') return said(askTitle(one.ask), <><Asked ask={one.ask} people={people} />{one.ask.reported_by !== null ? underReport?.(one.ask) : one.ask.answer !== null && one.ask.crew !== null && underAnswer?.(one.ask)}</>)
  if (one.is === 'handoff') return said(one.title, <><Left handoff={one.handoff} />{!reactions?.onIssue && under(`the handoff by ${called(by)}`, { handoff: at })}</>)
  const { comment, title } = one
  const author = comment.outside ? by : called(by)
  return said(
    title ?? author,
    <>
      <Comment comment={comment} to={to} writing={writing} onEditComment={onEditComment} onTrashComment={onTrashComment} />
      {under(!comment.outside && by === 'owner' ? 'your comment' : `the comment by ${author}`, { comment: comment.id })}
      {underComment?.(comment)}
    </>,
    comment.outside,
    comment.edited_at,
  )
}

/** What you put under it. */
export function Under({ about, what, reactions }: { about: string; what: ReactsTo; reactions: NonNullable<ActivityProps['reactions']> }) {
  return (
    <Reactions
      about={about}
      marks={reactions.of(what)}
      all={reactions.all}
      refused={reactions.refused?.(what)}
      onReact={(emoji, then) => {
        reactions.onReact(what, emoji, then)
      }}
      onTakeBack={(emoji, then) => {
        reactions.onTakeBack(what, emoji, then)
      }}
    />
  )
}

export function askTitle({ crew, reported_by: teller }: AskView): string {
  if (teller !== null) return `${called(teller)} passed on an answer of yours`
  return `${called(crew ?? 'system')} asked you`
}

/** A question and what was answered. */
export function Asked({ ask, people }: { ask: AskView; people: People }) {
  const { question, answer, answered_at: at, reported_by: teller } = ask
  return (
    <div className="issue-well">
      <p>
        <strong>
          <Words>{question}</Words>
        </strong>
      </p>
      {answer === null ? (
        <p className="issue-open">Not answered yet</p>
      ) : ask.withdrawn_by !== undefined ? (
        <p className="issue-note">
          <Words>{`${called(ask.withdrawn_by)} closed the question because it was no longer needed`}</Words>
          {at !== null && <>, <When at={at} form="near" /></>}
        </p>
      ) : (
        <div className="issue-answer">
          <Face of="owner" people={people} size={20} />
          <span>
            <Words>{answer}</Words>
          </span>
          <span className="issue-note">
            {teller === null ? 'You' : `As ${called(teller)} tells it`}
            {at !== null && (
              <>
                , <When at={at} form={teller === null ? 'time' : 'near'} />
              </>
            )}
          </span>
        </div>
      )}
    </div>
  )
}

/** What somebody left for the next one. */
export function Left({ handoff: { tried, works, next, branch, reason } }: { handoff: Handoff }) {
  const rows = [
    ['Why', reason],
    ['Tried', tried],
    ['Works', works],
    ['Next', next],
  ].filter((row): row is [string, string] => Boolean(row[1]?.trim()))
  return (
    <div className="issue-well">
      <dl className="issue-handoff">
        {rows.map(([name, text]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>
              <Markdown text={text} />
            </dd>
          </div>
        ))}
        {branch && (
          <div>
            <dt>Branch</dt>
            <dd>
              <code>
                <Words>{branch}</Words>
              </code>
            </dd>
          </div>
        )}
      </dl>
      {rows.length === 0 && !branch && <p className="issue-quiet">No message.</p>}
    </div>
  )
}

type CommentProps = Pick<OneProps, 'to' | 'writing' | 'onEditComment' | 'onTrashComment'> & { comment: CommentView }

function Comment({ comment, to, writing, onEditComment, onTrashComment }: CommentProps) {
  const { id, author, body, outside, attachment, gone_file: gone } = comment
  const place = placeOf('comment', id)
  const isMine = !outside && author === 'owner'
  const whose = outside ? author : called(author)
  return (
    <>
      <TextInPlace
        place={place}
        label={isMine ? 'Comment' : `Comment by ${whose}`}
        text={body}
        outside={outside}
        writing={writing}
        onSave={(from, now, then) => {
          onEditComment(id, from, now, then)
        }}
        comment={{
          id, isMine,
          reply: to.reply,
          whose: isMine ? 'your' : `${whose}’s`,
          onTrash: () => {
            onTrashComment(id)
          },
        }}
      />
      {attachment && <OneFile file={attachment} href={to.file(attachment.id, attachment.version)} />}
      {gone && <p className="issue-note">
        It came with <NoFile file={gone} />
        {!gone.removed && <>. <TextLink href={to.file(gone.id, null)}>Restore file…</TextLink></>}
      </p>}
    </>
  )
}

const kinds: Record<string, 'table' | 'film' | 'proof' | 'text'> = {
  csv: 'table', tsv: 'table', xlsx: 'table', mov: 'film', mp4: 'film', m4v: 'film', webm: 'film',
  png: 'proof', jpg: 'proof', jpeg: 'proof', gif: 'proof', webp: 'proof', heic: 'proof', svg: 'proof', txt: 'text', md: 'text', log: 'text',
}

/** A file as a small box with its name. */
export function OneFile({ file: { name, outside }, note, href }: { file: Pick<AttachmentView, 'name' | 'outside'>; note?: ReactNode; href: string }) {
  const kind = kinds[name.split('.').at(-1)?.toLowerCase() ?? ''] ?? 'file'
  return (
    <span className="issue-file">
      <Leads href={href} className="issue-file-link">
        <Icon name={kind} color="acc" />
        <span>
          <strong>
            <Words>{name}</Words>
          </strong>
          {note && <span className="issue-note">{note}</span>}
        </span>
        {outside && <FromOutside />}
      </Leads>
    </span>
  )
}

/** The line to write a comment in. What is written stays until it is sent. */
function Say({ room, writing, commentIsGoing, onComment, onAttach, commentField, commentEditor }: Pick<ActivityProps, 'writing' | 'commentIsGoing' | 'onComment' | 'onAttach' | 'commentField' | 'commentEditor'> & { room: string | undefined }) {
  const ownField = useRef<HTMLTextAreaElement>(null)
  const field = commentField ?? ownField
  const ownEditor = useRef<FocusEditor>(null)
  const editor = commentEditor ?? ownEditor
  const draft = writing.drafts.comment?.text ?? ''
  const isSaving = commentIsGoing || isOnItsWay(writing, 'comment')
  const off = use(AllOff)
  const sendWith = useSendWith()
  const guard = useSendGuard(isSaving)
  const extras = Object.entries(roomExtras).flatMap(([name, label]) => writing.drafts[name]?.text ? [label] : [])
  if (extras.length) return (
    <p className="issue-quiet" role="status">
      Your draft includes {listed(extras)}. {room && <TextLink href={room}>Finish it in the room</TextLink>}
    </p>
  )
  const send = () => {
    // A key sends as little as the button does while nothing can be changed. And the same
    // words are never a second comment: while one is on its way nothing is sent, and after a
    // no the same words are tried again. Other words are another comment.
    if (draft.trim() === '' || isSaving || off !== undefined) return
    guard.run(() => {
      const started =
        sentFrom(writing, 'comment') === draft.trim()
          ? writing.onAgain('comment')
          : onComment(draft.trim(), () => {
              writing.takeOut('comment', draft)
            })
      // The button turns itself off when the field is empty again.
      if (started !== false) {
        if (editor.current) editor.current()
        else field.current?.focus()
      }
      return started
    })
  }
  return (
    <div
      className="issue-say"
      onKeyDownCapture={(event) => {
        if (!sendsHere(event, sendWith)) return
        event.preventDefault()
        event.stopPropagation()
        if (!event.repeat) send()
      }}
    >
      <PageField
        focusRef={editor}
        label="Comment"
        hideLabel
        placeholder="Add comment"
        hint={sendKeyHint(sendWith)}
        lines={1}
        inputRef={field}
        value={draft}
        onChange={(now) => {
          if (now === '') forget(writing, 'comment')
          else writing.write('comment', now)
        }}
        end={
          <>
            <Attach onAttach={onAttach} />
            <Button icon="send" isDisabled={draft.trim() === ''} isPending={isSaving} keys={sendKeyCaps(sendWith)} onPress={send}>
              Send
            </Button>
          </>
        }
      />
      <SavingNote place="comment" writing={writing} isWriting onAgain={send} />
    </div>
  )
}

