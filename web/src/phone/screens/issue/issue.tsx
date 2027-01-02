import { useCallback, useState, type ReactNode } from 'react'
import { Icon } from '../../../icons/icon.tsx'
import { FromOutside, PriorityMark, priorityName, ProjectMark, StatusMark } from '../../../icons/marks.tsx'
import { Ago, Lasting, When } from '../../../parts/ago.tsx'
import { textOf, type Drafting, type Sending } from '../../../parts/drafts.ts'
import { useNextLine } from '../../../parts/lines.ts'
import { Leads } from '../../../parts/link.tsx'
import { Words } from '../../../parts/long-words.tsx'
import { Markdown } from '../../../parts/markdown.tsx'
import { questionOf, quoted } from '../../../parts/question.tsx'
import { Refused } from '../../../parts/refused.tsx'
import { YouWereWriting } from '../../../parts/you-were-writing.tsx'
import { goneFrom } from '../../../screens/issue/gone.ts'
import { called, whatHappened, type Happened } from '../../../screens/issue/happened.ts'
import type { Choices } from '../../../screens/issue/props.ts'
import { finished } from '../../../screens/waiting/sort.ts'
import type { AttachmentView } from '../../../wire/AttachmentView.ts'
import type { DoneMeans } from '../../../wire/DoneMeans.ts'
import type { HistoryLine } from '../../../wire/HistoryLine.ts'
import type { IssueView } from '../../../wire/IssueView.ts'
import type { Around, Waits } from '../../around.ts'
import { Face, type Faces } from '../../parts/crew-face.tsx'
import { Goes } from '../../parts/goes.tsx'
import { Pill, Round, Say } from '../../parts/press.tsx'
import { Proof, type ProofState } from '../../parts/proof.tsx'
import { Back, Screen, Small } from '../../parts/screen.tsx'
import { Write } from '../../parts/write.tsx'
import { GONE_FILE, MeansLine } from '../waiting/one.tsx'
import { OnItsWay } from '../waiting/waiting.tsx'
import { ChangeSheet, type ChangePage, type Hears, type IssueChange } from './change.tsx'
import '../waiting/waiting.css'
import './issue.css'

/** The name of the draft of a new comment, among the drafts of its issue. The same as on the Mac. */
export const COMMENT = 'comment'

export interface IssueProps {
  around: Around
  issue: IssueView
  /** What `history` gives: the newest first. */
  history: readonly HistoryLine[]
  /** The phone holds only the last of what was said and done. */
  isMore?: boolean
  /** Its description was cut, because it is too long for the phone. */
  isCut?: boolean
  choices: Choices
  crew: Faces
  tell: Hears
  /** The drafts of this issue. Of the comment its `putAway` takes out only the words that were
      sent, as on the Mac (`restAfter` in src/parts/drafts.ts). */
  writing: Drafting
  sending: Sending
  onChange: (change: IssueChange) => void
  /** `then` puts away what was written, once it is safe on the phone. */
  onComment: (text: string, then: () => void) => void
  proof: (file: AttachmentView) => ProofState
  onFetch: (file: AttachmentView) => void
  onOpen: (file: AttachmentView, url: string) => void
}

/** One issue: what it is, who has it, what "done" means, and below that its talk. */
export function Issue(props: IssueProps) {
  // Another issue is another page: nothing is carried over.
  return <One key={props.issue.id} {...props} />
}

function One(props: IssueProps) {
  const { around, issue, isCut = false, choices, crew, tell, writing, sending, onChange, onComment } = props
  const [page, setPage] = useState<ChangePage | null>(null)
  const [isTitleGone, setTitleGone] = useState(false)
  const means = useNextLine()
  // Once its title has gone out of sight, it stands above what scrolls.
  const watch = useCallback((title: HTMLElement | null) => {
    if (!title) return
    const seen = new IntersectionObserver(([entry]) => { if (entry) setTitleGone(!entry.isIntersecting && entry.boundingClientRect.top < (entry.rootBounds?.bottom ?? 0) / 2) })
    seen.observe(title)
    return () => { seen.disconnect() }
  }, [])
  const project = choices.projects.find(({ id }) => id === issue.project)
  const text = textOf(writing, COMMENT)
  const has = issue.claim?.crew
  const changes = around.waits.filter((one) => one.issue === issue.id && one.is !== 'comment')
  const shown = issue.done_means.filter(({ met_at }) => met_at !== null).length
  const { to } = around
  return (
    <>
      <Screen
        label={issue.title}
        head={
          <>
            <Back
              to={to.issues}
              right={
                <>
                  <span className="id-of-issue">{issue.id}</span>
                  <Round icon="more" size={26} label="Issue actions" onPress={() => { setPage('menu') }} />
                </>
              }
            >
              Issues
            </Back>
            {isTitleGone && <p className="title-above" aria-hidden="true"><Words>{issue.title}</Words></p>}
          </>
        }
        low={
          <Write
            label={has === undefined ? 'Write a comment' : `Write to ${has}`}
            value={text}
            onChange={(now) => { writing.write(COMMENT, now) }}
            sending={sending}
            onSend={() => { onComment(text.trim(), () => { writing.putAway(COMMENT, text) }) }}
          />
        }
      >
        <article className="one issue-page-of-phone">
          <h1 ref={watch}><Words>{issue.title}</Words></h1>
          {issue.outside && <FromOutside />}
          <div className="pills">
            <Pill icon={<StatusMark kind={issue.status_kind} size={20} silent />} label={`Status: ${issue.status}`} onPress={() => { setPage('status') }}>{issue.status}</Pill>
            <Pill icon={<PriorityMark level={issue.priority} size={19} silent />} label={`Priority: ${priorityName(issue.priority)}`} onPress={() => { setPage('priority') }}>{priorityName(issue.priority)}</Pill>
            <Pill icon={<ProjectMark color={project?.color} size={19} />} label={`Project: ${project?.name ?? 'No project'}`} onPress={() => { setPage('project') }}>{project?.name ?? 'No project'}</Pill>
          </div>
          {changes.length > 0 && <TheChanges changes={changes} around={around} />}
          <WhoHasIt issue={issue} crew={crew} around={around} />
          {issue.description.trim() !== '' && <Markdown text={issue.description} outside={issue.outside} />}
          {isCut && <Small>The rest is on your Mac.</Small>}
          {issue.done_means.length > 0 && (
            <section className="means-of-phone">
              <h2>Done means<span>{shown} of {issue.done_means.length} shown</span></h2>
              <ul ref={means}>
                {issue.done_means.map((line) => <MeansLine key={line.id} line={line}><ShownBy {...props} line={line} /></MeansLine>)}
              </ul>
            </section>
          )}
          <YouWereWriting {...writing} gone={(name) => goneFrom(issue, needsOwner(issue) ? finished(issue).finishedAt : null, name)} />
          <Talk {...props} />
        </article>
      </Screen>
      <ChangeSheet issue={issue} choices={choices} tell={tell} page={page} onPage={setPage} onChange={onChange} />
    </>
  )
}

/** Who showed a line of "Done means", and when. Below that, what they said and the file that shows it:
    unlike on the page of a check, that file may stand nowhere else. */
function ShownBy({ line: { met_at: at, by, proof: words, attachment: file, gone_file: gone }, around, proof, onFetch, onOpen }: IssueProps & { line: DoneMeans }) {
  if (at === null) return null
  return (
    <>
      <Small>Shown{by !== null && <> by <Words>{by === 'owner' ? 'you' : called(by)}</Words></>}, <Ago at={at} short /></Small>
      {words && <Small><Words>{quoted(words)}</Words></Small>}
      {gone && <Small>{GONE_FILE}</Small>}
      {file && <Proof look="line" name={file.name} state={proof(file)} mac={around.mac} onFetch={() => { onFetch(file) }} onOpen={(url) => { onOpen(file, url) }} />}
      {file?.outside && <FromOutside />}
    </>
  )
}

/** Only the owner can accept it, and it is finished. */
const needsOwner = ({ status_kind, owner_accepts }: IssueView) => status_kind === 'needs_check' && owner_accepts

/** Changes of this issue that aren't on the Mac yet, or that the Mac didn't take. */
function TheChanges({ changes, around }: { changes: readonly Waits[]; around: Around }) {
  return <ul ref={useNextLine()} className="changes-of-phone">{changes.map((one) => <OneChange key={one.id} one={one} around={around} />)}</ul>
}

function OneChange({ one, around }: { one: Waits; around: Around }) {
  return (
    <li className={one.refused === undefined ? 'told told-end' : 'told told-no'} data-key={one.id}>
      <span>
        <strong><Words>{one.says}</Words></strong>
        {one.refused === undefined ? <OnItsWay waits={one} around={around} /> : <Refused what="Not accepted.">{one.refused}</Refused>}
      </span>
      {one.takeBack && <Goes><Say isStrong label={`Undo: ${one.says}`} onPress={one.takeBack}>Undo</Say></Goes>}
      {(one.again ?? one.letGo) && (
        <span className="bubble-acts">
          {one.again && <Goes><Say isStrong label={`Try again: ${one.says}`} onPress={one.again}>Try again</Say></Goes>}
          {one.letGo && <Goes><Say label={`Discard: ${one.says}`} onPress={one.letGo}>Discard</Say></Goes>}
        </span>
      )}
    </li>
  )
}

/** Who has it, and what of it waits for the owner: that leads to where it is answered. */
function WhoHasIt({ issue, crew, around: { to } }: { issue: IssueView; crew: Faces; around: Around }) {
  const { claim, status_kind: kind, stuck } = issue
  const open = issue.asks.filter(({ answered_at }) => answered_at === null)
  const needsMe = needsOwner(issue)
  const isOver = ['done', 'canceled', 'duplicate'].includes(kind)
  return (
    <div className="holds">
      <div className="who">
        {claim ? <Face name={claim.crew} crew={crew} size={42} /> : <span className="nobody"><Icon name="nobody" size={26} color="mut" /></span>}
        <div>
          <p className="who-says"><Words>{claim ? `${claim.crew} is ${claim.kind === 'check' ? 'checking it' : 'working on it'}` : 'Unclaimed'}</Words></p>
          <p className="small">
            {claim ? <>for <Lasting since={claim.since} />, last heard <Ago at={claim.last_heard} short /></>
              : isOver ? 'Closed' : needsMe ? 'Waiting on you' : kind === 'needs_check' ? 'Needs a check' : 'An agent can claim it'}
          </p>
        </div>
      </div>
      {stuck !== null && <p className="holds-stuck"><StatusMark kind="stuck" size={20} /><span><Words>{stuck}</Words></span></p>}
      {open.map((ask) => (
        <Goes key={ask.id}>
          <Leads href={to.thing(`ask-${String(ask.id)}`)} className="line holds-line">
            <Icon name="waiting" size={22} color="ask" />
            <span className="line-words"><Words>{`${ask.crew ?? 'An agent'} has a question for you`}</Words></span>
            <span className="line-now">Answer</span>
            <Icon name="chevron" size={18} color="mut" />
          </Leads>
        </Goes>
      ))}
      {needsMe && (
        <Goes>
          <Leads href={to.thing(`check-${issue.id}`)} className="line holds-line">
            <Icon name="seal" size={22} color="check" />
            <span className="line-words">Needs your review</span>
            <span className="line-now">Look</span>
            <Icon name="chevron" size={18} color="mut" />
          </Leads>
        </Goes>
      )}
    </div>
  )
}

// ---------- Talk and history ----------

/** What was said and done, the newest at the end, where one writes. */
function Talk({ around, issue, history, isMore = false, crew, proof, onFetch, onOpen }: IssueProps) {
  const all = whatHappened(issue, history).flatMap((day) => day.all)
  const mine = around.waits.filter((one) => one.issue === issue.id && one.is === 'comment')
  const lines = useNextLine()
  return (
    <section className="talk">
      <h2>Comments and history</h2>
      {isMore && <Small>See older activity on your Mac.</Small>}
      {all.length + mine.length === 0 && <Small>No comments yet.</Small>}
      <ol ref={lines}>
        {all.map((one) => (
          <li key={one.key} data-key={one.key} data-mine={(one.is === 'comment' && one.by === 'owner') || undefined}>
            <Entry one={one} crew={crew} around={around} proof={proof} onFetch={onFetch} onOpen={onOpen} />
          </li>
        ))}
        {mine.map((one) => (
          <li key={one.id} data-key={one.id} data-mine>
            <You />
            <div className="bubble"><Words>{one.says}</Words></div>
            {one.refused === undefined ? <OnItsWay waits={one} around={around} /> : <Refused what="Not accepted.">{one.refused}</Refused>}
            {(one.takeBack ?? one.again ?? one.letGo) && (
              <span className="bubble-acts">
                {one.takeBack && <Goes><Say isStrong label={`Undo: ${one.says}`} onPress={one.takeBack}>Undo</Say></Goes>}
                {one.again && <Goes><Say isStrong label={`Try again: ${one.says}`} onPress={one.again}>Try again</Say></Goes>}
                {one.letGo && <Goes><Say label={`Discard: ${one.says}`} onPress={one.letGo}>Discard</Say></Goes>}
              </span>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}

/** One's own words are told apart by their side and their color. Whoever hears the page needs a
    word for it. */
const You = () => <span className="unseen">You: </span>

function Entry({ one, crew, around, proof, onFetch, onOpen }: { one: Happened; crew: Faces } & Pick<IssueProps, 'around' | 'proof' | 'onFetch' | 'onOpen'>) {
  const { at, by } = one
  const face = (size: number) => <Face name={by} crew={crew} owner={around.owner} size={size} />
  if (one.is === 'change') {
    return <div className="did">{face(26)}<span><Words>{one.says}</Words>{one.outside && <FromOutside />}</span><When at={at} /></div>
  }
  const said = (more: string | null, inner: ReactNode, isOutside = false) => (
    <div className="said">
      {face(34)}
      <div>
        <p className="said-who"><strong><Words>{called(by)}</Words></strong> <span className="small"><When at={at} />{more !== null && <>, <Words>{more}</Words></>}</span></p>
        {isOutside && <FromOutside />}
        {inner}
      </div>
    </div>
  )
  if (one.is === 'handoff') {
    const { tried, works, next, reason, automatic } = one.handoff
    return said(automatic ? 'its claim ended' : 'left a handoff', (
      <>
        {tried !== '' && <Markdown text={tried} />}
        {(works !== '' || next !== '') && (
          <div className="left">
            {works !== '' && <p><strong>Works:</strong> <Words>{works}</Words></p>}
            {next !== '' && <p><strong>Next:</strong> <Words>{next}</Words></p>}
          </div>
        )}
        {reason !== null && reason !== '' && <Small><Words>{reason}</Words></Small>}
      </>
    ))
  }
  if (one.is === 'ask') {
    const { question, answer, id } = one.ask
    return said('asked you', (
      <>
        <p><Words>{questionOf(question).asked}</Words></p>
        <div className="left">
          {answer === null
            ? <Goes><Leads href={around.to.thing(`ask-${String(id)}`)} className="say say-strong">Answer it</Leads></Goes>
            : one.ask.withdrawn_by === undefined ? <p><strong>You:</strong> <Words>{answer}</Words></p> : <p>Closed because the question was no longer needed</p>}
        </div>
      </>
    ))
  }
  // The phone isn't given what two agents said to each other about it.
  if (one.is === 'talk') return null
  const { body, attachment, outside, kind } = one.comment
  const file = attachment && <Proof name={attachment.name} state={proof(attachment)} mac={around.mac} onFetch={() => { onFetch(attachment) }} onOpen={(url) => { onOpen(attachment, url) }} look="small" />
  if (by === 'owner') {
    return (
      <>
        <You />
        {body !== '' && <div className="bubble"><Words>{body}</Words></div>}
        {file}
        <span className="small"><When at={at} /></span>
      </>
    )
  }
  return said(kind === 'resolution' ? 'finished it' : kind === 'proof' ? 'showed that it works' : null, <>{body !== '' && <Markdown text={body} outside={outside} />}{file}</>, outside)
}
