import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Ago, When } from '../../parts/ago.tsx'
import { BothValues } from '../../parts/both-values.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { Leads } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Markdown } from '../../parts/markdown.tsx'
import { AllOff } from '../../parts/off.tsx'
import { answerOnItsWay, checkOnItsWay, commentOnItsWay } from '../../parts/on-its-way.ts'
import { answerDraft, Question } from '../../parts/question.tsx'
import { useThrowAway } from '../../parts/thrown-away.ts'
import { toast } from '../../parts/toast.tsx'
import { OnlyYou, Verdict } from '../../parts/verdict.tsx'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import type { FileView } from '../../wire/FileView.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import { isTextPaste, pastedFiles, sayNoFolder, taken } from '../files/drop.tsx'
import { ClaimQuestion } from '../issues/claim-question.tsx'
import { Beside } from '../plan/beside.tsx'
import { finished } from '../waiting/sort.ts'
import { useIssueSnooze } from '../yours/issue-snooze.tsx'
import { Activity, OneFile } from './activity.tsx'
import { asRow } from './as-row.ts'
import { Facts } from './facts.tsx'
import { goneFrom } from './gone.ts'
import { called, whatHappened } from './happened.ts'
import { finishedBy, Holder } from './holder.tsx'
import { TextInPlace, TitleInPlace } from './in-place.tsx'
import { Means } from './means.tsx'
import { IssueMenu } from './menu.tsx'
import { Attach, Face, Part, quotedText, type People } from './pieces.tsx'
import { checkPlace, isOnItsWay, newest, sendingOf, type IssuePageProps, type To, type TwoTexts, type Writing } from './props.ts'
import { between, placeAgain, SavingNote, ThrowAway } from './saving.tsx'
import { BelongsTo, FirstTies, Ties } from './ties.tsx'
import { Why } from './why.tsx'
import './issue.css'

/** The page of an issue: reading it, and changing it where it stands.

    It begins anew for another issue. Nothing is ever carried over: not an open field, not a
    question, not what was typed. What isn't saved stays a draft of the issue that it was
    written for. */
export function IssuePage(props: IssuePageProps) {
  return <OneIssue key={props.issue.id} {...props} />
}

function OneIssue(props: IssuePageProps) {
  const { issue, flags, history, choices, to, writing, off, onEdit } = props
  const { crew, owner, talks } = props
  const people = useMemo(() => ({ crew, owner }), [crew, owner])
  const days = useMemo(() => whatHappened(issue, history, talks), [issue, history, talks])
  const { page, top, isDown } = useScrolled()
  // If it goes while somebody types in it, the rest of the word isn't for what comes instead.
  const all = useGoesAway<HTMLDivElement>()
  const throwAway = useThrowAway({
    ...writing,
    write: writing.writeOver,
    between,
    isOnItsWay: (place) => isOnItsWay(writing, place),
    placeAgain: (place, taken) => placeAgain(writing, place, taken),
  })
  const aside = useRef<HTMLElement>(null)
  const { rows, known } = useMemo(() => {
    const { row, known } = asRow(issue, flags, choices, crew)
    return { rows: [row], known }
  }, [issue, flags, choices, crew])
  const project = choices.projects.find(({ id }) => id === issue.project)
  const open = issue.asks.filter(({ answer }) => answer === null)
  const waitsForYou = issue.status_kind === 'needs_check' && issue.owner_accepts && issue.claim === null
  const finishedAt = checkedSince(issue)
  const nameOf = (kind: string) => choices.statuses.find((status) => status.kind === kind)?.name
  const isFlagged = flags.includes('flagged')
  const flag = (isOn: boolean) => {
    onEdit({ field: 'flagged', from: isFlagged, to: isOn }, nothing)
  }

  const snooze = useIssueSnooze({ issue, people, writing, snooze: props.yours?.snooze, off })
  const { found, onSearch, onTie, onUntie, onAddSubIssue } = props
  const ties = { issue, statuses: choices.statuses, to, writing, found, onSearch, onTie, onUntie, onAddSubIssue }

  const attach = (files: File[], folders = 0) => {
    if (off !== undefined) {
      toast({ text: files.length + folders === 1 ? 'The file wasn’t added' : 'The files weren’t added', note: off, wrong: true })
      return
    }
    if (folders > 0) sayNoFolder()
    if (files.length > 0) props.onAttach(files)
  }
  const dropped = {
    onDragOver: (event: DragEvent) => {
      if (event.dataTransfer.types.includes('Files')) event.preventDefault()
    },
    onDrop: (event: DragEvent) => {
      const { files, folders } = taken(event.dataTransfer)
      if (files.length + folders === 0) return
      event.preventDefault()
      attach(files, folders)
    },
    onPaste: (event: ClipboardEvent) => {
      const { files, folders } = taken(event.clipboardData)
      if (files.length + folders === 0 || isTextPaste(event.target, event.clipboardData)) return
      event.preventDefault()
      attach(pastedFiles(files), folders)
    },
  }

  return (
    <AllOff value={off}>
      <ThrowAway value={throwAway}>
        <div ref={all} className="issue" {...dropped}>
          <header className="issue-head">
            {project && to.project !== null && (
              <>
                <Leads href={to.project} className="issue-crumb">
                  <Words>{project.name}</Words>
                </Leads>
                <Icon name="chevron" size={14} color="mut" />
              </>
            )}
            <span className={isDown ? 'issue-id' : 'issue-id issue-id-alone'}>{issue.id}</span>
            {/* It stands below as well, so nobody needs to hear it twice. */}
            {isDown && (
              <span className="issue-head-title" aria-hidden="true">
                <Words>{issue.title}</Words>
              </span>
            )}
            <span className="issue-head-more">
              {/* To look at the panel, nothing has to be saved. It says by itself what is off in it. */}
              <AllOff value={undefined}>{props.ask}</AllOff>
              <IssueMenu
                id={issue.id}
                history={to.history}
                isFlagged={isFlagged}
                onFlag={flag}
                onSnooze={snooze.open}
                off={off}
                onMoveTeam={props.onMoveTeam}
                onCopyMarkdown={props.onCopyMarkdown}
                onCopyBranch={props.onCopyBranch}
                onTrash={props.onTrash}
              />
            </span>
          </header>
          <SavingNote place="trash" writing={writing} />
          <Beside panel={props.panel && <AllOff value={undefined}>{props.panel}</AllOff>}>
          <div className="issue-both">
            <div className="issue-main">
              <article ref={page} className="issue-page" data-place="issue" aria-label={issue.id}>
                <div className="issue-top" ref={top}>
                  <BelongsTo issue={issue} statuses={choices.statuses} to={to} writing={writing} onUntie={props.onUntie} />
                  <TitleInPlace
                    title={issue.title}
                    outside={issue.outside}
                    writing={writing}
                    onSave={(from, now, then) => {
                      onEdit({ field: 'title', from, to: now }, then)
                    }}
                  />
                  {waitsForYou && <OnlyYou issue={issue} />}
                </div>
                {open.map((ask) => (
                  <Question
                    key={ask.id}
                    ask={ask}
                    face={<Face of={ask.crew ?? 'system'} people={people} size={32} />}
                    kept={issue.project === null ? 'team' : 'project'}
                    // What is written after an answer was sent is no part of that answer.
                    writing={{ ...writing, putAway: writing.takeOut }}
                    sending={sendingOf(writing, answerDraft(ask.id))}
                    onItsWay={answerOnItsWay(writing.unsaved, ask.id)}
                    beside
                    off={off}
                    onAnswer={(answer, then) => {
                      props.onAnswer(ask.id, answer, then)
                    }}
                  />
                ))}
                <Why
                  issue={issue}
                  flags={flags}
                  history={history}
                  writing={writing}
                  onNotStuck={props.onNotStuck}
                  onUnflag={() => {
                    flag(false)
                  }}
                />
                {snooze.bar}
                <TextInPlace
                  place="description"
                  label="Description"
                  text={issue.description}
                  outside={issue.outside}
                  writing={writing}
                  none="Say what it is about"
                  foot={<Attach onAttach={attach} />}
                  onSave={(from, now, then) => {
                    onEdit({ field: 'description', from, to: now }, then)
                  }}
                />
                {waitsForYou && <LastWords issue={issue} />}
                <Means issue={issue} to={to} writing={writing} onMeans={props.onMeans} />
                <Ties {...ties} />
                <Files files={issue.attachments} to={to} writing={writing} onAttach={attach} />
                <FirstTies {...ties} />
                <YouWereWriting {...writing} drop={throwAway} gone={(name) => goneFrom(issue, waitsForYou ? finishedAt : null, name, props.yours?.fields?.all)} />
                <Activity
                  commentIsGoing={commentOnItsWay(writing.unsaved, issue.id)}
                  days={days}
                  isMore={props.isMoreHistory ?? false}
                  people={people}
                  to={to}
                  writing={writing}
                  talkHref={props.talkHref}
                  underComment={props.underComment}
                  onComment={props.onComment}
                  onEditComment={props.onEditComment}
                  onTrashComment={props.onTrashComment}
                  onAttach={attach}
                  reactions={props.yours?.reactions}
                />
              </article>
              {waitsForYou && (
                <div className="issue-foot">
                  <Verdict
                    issue={issue}
                    finishedAt={finishedAt}
                    writing={writing}
                    sending={sendingOf(writing, checkPlace(finishedAt))}
                    onItsWay={checkOnItsWay(writing.unsaved, issue.id)}
                    off={off}
                    names={{ todo: nameOf('todo'), done: nameOf('done') }}
                    onAccept={props.onAccept}
                    onSendBack={props.onSendBack}
                  />
                </div>
              )}
            </div>
            <aside ref={aside} className="issue-aside" data-place="about" aria-label="About it">
              <Holder issue={issue} people={people} statuses={choices.statuses} writing={writing} findsAgain={snooze.findsAgain} onEndClaim={props.onEndClaim} onGive={props.onGive} />
              <ClaimQuestion
                rows={rows}
                shown={rows}
                known={known}
                off={off}
                returnTo={() => aside.current?.querySelector<HTMLElement>('[data-fact=status] button')}
                onEdit={(edits) => {
                  for (const { changes } of edits) for (const change of changes) onEdit(change, nothing)
                }}
              >
                <Facts issue={issue} choices={choices} people={people} spent={props.spent} to={to} writing={writing} onEdit={onEdit} snoozed={snooze.fact} yours={props.yours} />
              </ClaimQuestion>
            </aside>
          </div>
          </Beside>
          {snooze.hanging}
        </div>
      </ThrowAway>
      {props.two && <Two two={props.two} people={people} onTwo={props.onTwo} />}
    </AllOff>
  )
}

/** For a change that has no words to put away. */
const nothing = () => undefined

/** The same check, and the same drafts, as under "Waiting on you". */
export function checkedSince(issue: IssueView): number {
  return finished(issue).finishedAt
}

/** Whether its title is out of sight above. Then the head of the page says it. */
function useScrolled() {
  const page = useRef<HTMLElement>(null)
  const top = useRef<HTMLDivElement>(null)
  const [isDown, setDown] = useState(false)
  useEffect(() => {
    if (!top.current) return
    const seen = new IntersectionObserver(
      ([one]) => {
        if (one) setDown(!one.isIntersecting)
      },
      { root: page.current },
    )
    seen.observe(top.current)
    return () => {
      seen.disconnect()
    }
  }, [])
  return { page, top, isDown }
}

/** What somebody said when they finished it. */
function LastWords({ issue }: { issue: IssueView }) {
  const last = finishedBy(issue)
  if (!last) return null
  return (
    <section className="issue-last-words" aria-label="What was said about it">
      <p className="issue-note">
        What {called(last.author)} said when it finished, <When at={last.at} form="on" />
      </p>
      <Markdown text={last.outside ? last.body : quotedText(last.body)} outside={last.outside} />
    </section>
  )
}

function Files({ files, to, writing, onAttach }: { files: readonly FileView[]; to: To; writing: Writing; onAttach: (files: File[]) => void }) {
  return (
    <Part name="Files" add={<Attach onAttach={onAttach} />}>
      {files.length === 0 ? (
        <p className="issue-quiet">None yet. Drop or paste them anywhere on this page.</p>
      ) : (
        <div className="issue-files">
          {files.map((file) => {
            const last = newest(file)
            const version = last && last.version > 1 ? `Version ${String(last.version)}, ` : ''
            const note = last && (
              <>
                {version}
                {called(last.author)}, <Ago at={last.at} short />
              </>
            )
            return <OneFile key={file.id} file={file} note={note} href={to.file(file.id, null)} />
          })}
        </div>
      )}
      <SavingNote place="files" writing={writing} />
    </Part>
  )
}

/** In milliseconds. Whoever is in the middle of a sentence doesn't stop for that long. */
const PAUSE = 1_000

/** Says yes once nobody is writing: at once, or as soon as no key came for a moment. */
function usePause(): boolean {
  const [isPaused, setPaused] = useState(() => {
    const has = document.activeElement
    return !(has instanceof HTMLInputElement || has instanceof HTMLTextAreaElement)
  })
  useEffect(() => {
    if (isPaused) return
    const done = () => {
      setPaused(true)
    }
    let timer = setTimeout(done, PAUSE)
    const onKey = () => {
      clearTimeout(timer)
      timer = setTimeout(done, PAUSE)
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [isPaused])
  return isPaused
}

/** Two people changed the same text. Both are shown, and none is lost. */
function Two({ two, people, onTwo }: { two: TwoTexts; people: People; onTwo: IssuePageProps['onTwo'] }) {
  const { place, there, by, at, mine } = two
  const pick = (stays: 'theirs' | 'mine' | 'both' | null) => () => onTwo?.(stays)
  // It would take the keys of whoever is writing somewhere else. So it waits for a pause.
  const isPaused = usePause()
  return (
    <BothValues
      title={`${called(by)} changed the ${place} while you were writing`}
      isOpen={isPaused}
      onClose={pick(null)}
      {...(place === 'description' && { onBoth: pick('both') })}
      texts={[
        {
          title: 'There now',
          face: <Face of={by} people={people} size={32} />,
          note: <>{called(by)}, <Ago at={at} /></>,
          text: there,
          press: 'Keep this one',
          onPress: pick('theirs'),
        },
        {
          title: 'Yours',
          face: <Face of="owner" people={people} size={32} />,
          note: 'Not saved yet',
          text: mine,
          press: 'Use mine',
          onPress: pick('mine'),
        },
      ]}
    />
  )
}
