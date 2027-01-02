import { usePaneSize } from '../../parts/panes/active.ts'
import { use, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Around } from '../shell/around.ts'
import { Icon } from '../../icons/icon.tsx'
import { FromOutside } from '../../icons/marks.tsx'
import { When } from '../../parts/ago.tsx'
import { offToWrite } from '../../parts/away.ts'
import { useGoesAway } from '../../parts/hanging.ts'
import { Leads } from '../../parts/link.tsx'
import type { FocusEditor } from '../../parts/page/page-text.tsx'
import { LongList } from '../../parts/long-list.tsx'
import { Words } from '../../parts/long-words.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { Markdown } from '../../parts/markdown.tsx'
import { AllOff } from '../../parts/off.tsx'
import { answerOnItsWay, checkOnItsWay, commentOnItsWay } from '../../parts/on-its-way.ts'
import { answerDraft, askOfDraft, Question } from '../../parts/question.tsx'
import { useThrowAway } from '../../parts/thrown-away.ts'
import { useBelowToasts } from '../../parts/toast.tsx'
import { OnlyYou, Verdict } from '../../parts/verdict.tsx'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import type { IssueView } from '../../wire/IssueView.ts'
import { PullPanel, reviewHref } from './pulls.tsx'
import type { PullView } from '../../wire/PullView.ts'
import { DropFiles, mayAttach } from '../files/drop.tsx'
import { Files } from '../files/files.tsx'
import { ClaimQuestion } from '../issues/claim-question.tsx'
import { TrashQuestion } from '../issues/trash-question.tsx'
import { Beside } from '../plan/beside.tsx'
import { useNarrow } from '../usage/narrow.ts'
import { finished } from '../waiting/sort.ts'
import { useIssueSnooze } from '../yours/issue-snooze.tsx'
import { Activity, Under } from './activity.tsx'
import { asRow } from './as-row.ts'
import { Facts } from './facts.tsx'
import { goneFrom } from './gone.ts'
import { called, whatHappened } from './happened.ts'
import { finishedBy, Holder } from './holder.tsx'
import { TextInPlace, TitleInPlace } from './in-place.tsx'
import { Means } from './means.tsx'
import { IssueMenu } from './menu.tsx'
import { Attach, Face, quotedText } from './pieces.tsx'
import { checkPlace, isOnItsWay, sendingOf, type IssuePageProps } from './props.ts'
import { QuoteInComment } from './quote-button.tsx'
import { appendQuote } from './quote.ts'
import { between, placeAgain, SavingNote, ThrowAway } from './saving.tsx'
import { BelongsTo, FirstTies, Ties } from './ties.tsx'
import { Why } from './why.tsx'
import './issue.css'

/** The page of an issue: reading it, and changing it where it stands.

    It begins anew for another issue. Nothing is ever carried over: not an open field, not a
    question, not what was typed. What isn't saved stays a draft of the issue that it was
    written for. An issue that goes to another team is the same one, and its page goes on. */
export function IssuePage(props: IssuePageProps) {
  return <OneIssue key={props.name ?? props.issue.id} {...props} />
}

function OneIssue(props: IssuePageProps) {
  const { issue, flags, history, choices, to, writing, off, onEdit } = props
  const { crew, owner, talks, uploads, planning } = props
  const people = useMemo(() => ({ crew, owner }), [crew, owner])
  const days = useMemo(() => whatHappened(issue, history, talks), [issue, history, talks])
  const { both, article, page, stacked, narrow, top, isDown } = useScrolled(!!props.panel)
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
  const more = useRef<HTMLSpanElement>(null)
  const commentField = useRef<HTMLTextAreaElement>(null)
  const commentEditor = useRef<FocusEditor>(null)
  useEffect(() => {
    if (props.question && /^\d+$/.test(props.question)) {
      const line = all.current?.querySelector<HTMLElement>(`[data-key="ask ${props.question}"]`)
      line?.scrollIntoView({ block: 'center' })
      if (!line?.closest('[data-background]')) line?.focus({ preventScroll: true })
    }
  }, [props.question, all])
  const pendingCaret = useRef<{ text: string; caret: number } | null>(null)
  const commentDraft = writing.drafts.comment?.text ?? ''
  const [isTrashAsked, setTrashAsked] = useState(false)

  useLayoutEffect(() => {
    const pending = pendingCaret.current
    if (!pending || pending.text !== commentDraft) return
    pendingCaret.current = null
    if (commentEditor.current) {
      commentEditor.current('after quote')
      return
    }
    const box = commentField.current
    if (!box) return
    box.scrollIntoView({ block: 'nearest' })
    box.focus()
    box.setSelectionRange(pending.caret, pending.caret)
  }, [commentDraft])

  const quoteInComment = (selected: string) => {
    const box = commentField.current
    if (!box || box.readOnly || box.disabled || offToWrite(off) !== undefined) return
    const next = appendQuote(commentDraft, selected)
    if (!next) return
    pendingCaret.current = next
    writing.write('comment', next.text)
    window.getSelection()?.removeAllRanges()
    // When triggered from ⌘K, React Aria's Dialog FocusScope restores focus on unmount; move
    // focus into the comment field on the next frame if it isn't already there.
    requestAnimationFrame(() => {
      const current = commentField.current
      if (!current || current.value !== next.text || document.activeElement === current) return
      if (commentEditor.current) {
        commentEditor.current()
        return
      }
      current.scrollIntoView({ block: 'nearest' })
      current.focus()
      current.setSelectionRange(next.caret, next.caret)
    })
  }
  const { rows, known } = useMemo(() => {
    const { row, known } = asRow(issue, flags, choices, crew)
    return { rows: [row], known }
  }, [issue, flags, choices, crew])
  const project = choices.projects.find(({ id }) => id === issue.project)
  const open = issue.asks.filter(({ answer }) => answer === null)
  /** The question whose answer is being changed. */
  const [again, setAgain] = useState<number | null>(null)
  const waitsForYou = issue.status_kind === 'needs_check' && issue.owner_accepts && issue.claim === null
  const finishedAt = checkedSince(issue)
  const nameOf = (kind: string) => choices.statuses.find((status) => status.kind === kind)?.name
  const isFlagged = flags.includes('flagged')
  const flag = (isOn: boolean) => {
    onEdit({ field: 'flagged', from: isFlagged, to: isOn }, nothing)
  }

  const snooze = useIssueSnooze({ issue, writing, snooze: props.yours?.snooze, off })
  const { found, onSearch, onTie, onUntie, onAddSubIssue } = props
  const ties = { onDuplicate: props.onDuplicate, onNotRelated: props.onNotRelated, onAllMentions: props.onAllMentions, moreMentions: props.moreMentions, issue, statuses: choices.statuses, people, subClaims: props.subClaims, to, writing, found, onSearch, onTie, onUntie, onAddSubIssue }

  const pane = usePaneSize()
  const projectInMenu = pane && pane.width < 560 && project && to.project !== null ? { name: project.name, href: to.project } : undefined
  const openPulls = issue.pulls.filter(inProgress)
  const attach = (files: File[]) => {
    if (mayAttach(files, 0, off)) uploads.onAttach(files)
  }
  return (
    <AllOff value={off}>
      <ThrowAway value={(place) => { throwAway(place === 'web link' ? ['web link', 'link title'] : place) }}>
        <DropFiles issue={issue.id} onAttach={uploads.onAttach} off={off}>
          <div ref={all} className="issue">
            <header data-actions className="issue-head">
              {!projectInMenu && project && to.project !== null && (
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
              {props.tabs}
              <span className="issue-head-more">
                {/* To look at the panel, nothing has to be saved. It says by itself what is off in it. */}
                <AllOff value={undefined}>{props.ask}</AllOff>
                {use(Around)?.favorite}
                {props.bell}
                <span ref={more} className="issue-head-menu">
                  <IssueMenu
                    projectLink={projectInMenu}
                    id={issue.id}
                    history={to.history}
                    isFlagged={isFlagged}
                    onFlag={flag}
                    onSnooze={snooze.open}
                    onWake={snooze.wake}
                    off={off}
                    onMoveTeam={props.onMoveTeam}
                    onSaveTemplate={props.onSaveTemplate}
                    onCopyMarkdown={props.onCopyMarkdown}
                    onCopyBrief={props.onCopyBrief}
                    onCopyBranch={props.onCopyBranch}
                    asksTrash={issue.claim !== null}
                    onTrash={() => {
                      // Whoever has it loses it by that, so that is asked, as in the list.
                      if (issue.claim) setTrashAsked(true)
                      else props.onTrash()
                    }}
                  />
                </span>
              </span>
              <TrashQuestion
                {...{ rows, known, off }}
                anchor={more}
                returnTo={() => more.current?.querySelector('button')}
                isOpen={isTrashAsked}
                onClose={() => {
                  setTrashAsked(false)
                }}
                onYes={props.onTrash}
              />
            </header>
            <SavingNote place="trash" writing={writing} />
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
            <Beside panel={props.panel && <AllOff value={undefined}>{props.panel}</AllOff>}>
              <div ref={both} className="issue-both" data-place={stacked ? 'issue-stack' : undefined}>
                <div className="issue-main">
                  <article ref={article} className="issue-page" data-place={stacked ? undefined : 'issue'} aria-label={issue.id}>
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
                    {planning?.top}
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
                        onNotNeeded={props.onNotNeeded && ((then) => {
                          props.onNotNeeded?.(ask.id, then)
                        })}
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
                      none="Add a description"
                      foot={<Attach onAttach={attach} />}
                      onSave={(from, now, then) => {
                        onEdit({ field: 'description', from, to: now }, then)
                      }}
                      onClosed={planning?.onDescriptionClosed}
                    />
                    {planning?.opinions}
                    {props.yours?.reactions?.onIssue && <Under about={issue.id} what={{ issue: true }} reactions={props.yours.reactions} />}
                    {props.git?.where}
                    {props.reviews}
                    {openPulls.length > 0 && <LongList label="Open pull requests" rows={openPulls} keep={needsOwner} active={(pull) => pull.state === 'open'}>
                      {(shown) => shown.map((pull) => <PullPanel key={pull.url} issue={props.tabs ? issue.id : undefined} pull={pull} actions={props.git?.actions} />)}
                    </LongList>}
                    {waitsForYou && <LastWords issue={issue} />}
                    {props.canvases}
                    <Means issue={issue} to={to} writing={writing} onMeans={props.onMeans} onRestoreFile={props.onRestoreFile} />
                    <Ties {...ties} />
                    {props.webLinks}
                    <Files
                      {...uploads}
                      issue={issue.id} files={issue.attachments}
                      fileHref={({ id }) => to.file(id, null)}
                      large={issue.status_kind === 'needs_check'}
                      picture={props.filePicture}
                      player={props.filePlayer}
                      off={off}
                    />
                    <FirstTies {...ties} />
                    <YouWereWriting {...writing} drop={throwAway} gone={(name) => askOfDraft(name) !== null && askOfDraft(name) === again ? null : goneFrom(issue, waitsForYou ? finishedAt : null, name, { vote: planning?.vote, request: planning?.request, fields: props.yours?.fields?.all })} />
                    <Activity
                      commentIsGoing={commentOnItsWay(writing.unsaved, issue.id)}
                      days={days}
                      isMore={props.isMoreHistory ?? false}
                      people={people}
                      to={to}
                      writing={writing}
                      commentField={commentField}
                      commentEditor={commentEditor}
                      talkHref={props.talkHref}
                      {...(props.underReport && { underReport: props.underReport })}
                      underAnswer={(ask) => props.underAnswer?.(ask, again === ask.id, (on) => { setAgain(on ? ask.id : null) })}
                      underComment={props.underComment}
                      onOlder={props.onOlder}
                      onShowTexts={props.onShowTexts}
                      onComment={props.onComment}
                      onEditComment={props.onEditComment}
                      onTrashComment={props.onTrashComment}
                      onAttach={attach}
                      reactions={props.yours?.reactions}
                    />
                  </article>
                  <QuoteInComment container={page} field={commentField} disabled={offToWrite(off) !== undefined} onQuote={quoteInComment} />
                  {(planning?.opinionActions || waitsForYou) && (
                    <Foot>
                      {planning?.opinionActions}
                      {waitsForYou && <Verdict
                        issue={issue}
                        finishedAt={finishedAt}
                        writing={writing}
                        sending={sendingOf(writing, checkPlace(finishedAt))}
                        onItsWay={checkOnItsWay(writing.unsaved, issue.id)}
                        off={off}
                        names={{ todo: nameOf('todo'), done: nameOf('done') }}
                        onAccept={props.onAccept}
                        onSendBack={props.onSendBack}
                      />}
                    </Foot>
                  )}
                </div>
                <aside ref={aside} className="issue-aside" data-place={narrow ? undefined : 'about'} aria-label="About it">
                  {planning?.beside}
                  <Holder issue={issue} people={people} statuses={choices.statuses} writing={writing} findsAgain={snooze.findsAgain} onEndClaim={props.onEndClaim} onLetAnybody={props.onLetAnybody} onGive={props.onGive} start={props.git ? props.git.start : null} />
                  <Facts issue={issue} choices={choices} people={people} spent={props.spent} statusTimes={props.statusTimes} to={to} writing={writing} onEdit={onEdit} snoozed={snooze.fact} yours={props.yours} planned={planning?.facts} openFact={props.openFact} onOpenFact={props.onOpenFact} />
                  <PullCards issue={props.tabs ? issue.id : undefined} pulls={issue.pulls} git={props.git} />
                  {props.git?.link}
                </aside>
              </div>
            </Beside>
            </ClaimQuestion>
            {snooze.hanging}
          </div>
        </DropFiles>
      </ThrowAway>
    </AllOff>
  )
}

/** What stays at the bottom of the page while the rest scrolls. */
function Foot({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  useBelowToasts(box)
  return <div ref={box} className="issue-foot">{children}</div>
}

/** For a change that has no words to put away. */
const nothing = () => undefined

/** The same check, and the same drafts, as under "Waiting on you". */
export function checkedSince(issue: IssueView): number {
  return finished(issue).finishedAt
}

/** Whether its title is out of sight above. Then the head of the page says it. */
function useScrolled(withChat: boolean) {
  const both = useRef<HTMLDivElement>(null)
  const article = useRef<HTMLElement>(null)
  const [narrow, measure] = useNarrow(640)
  useLayoutEffect(() => measure(both.current), [measure])
  // With the chat open the aside is hidden at this width. Only the article scrolls.
  const stacked = narrow && !withChat
  const page = stacked ? both : article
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
  }, [page])
  return { both, article, page, stacked, narrow, top, isDown }
}

const pullStateNames: Record<PullView['state'], string> = {
  draft: 'Draft',
  open: 'Open',
  merged: 'Merged',
  closed: 'Closed',
}

function inProgress({ state }: PullView) {
  return state === 'open' || state === 'draft'
}

function needsOwner({ state, status, work }: PullView) {
  return state === 'open' && (status?.verdict === 'blocked' || !!work?.approved ||
    (status?.verdict === 'clean' && work?.who === 'after_yes' && work.into_default && work.counts && !work.waiting))
}

/** Pull requests linked to this issue, at the bottom of the right sidebar. */
function PullCards({ issue, pulls, git }: { issue: string | undefined; pulls: readonly PullView[]; git: IssuePageProps['git'] }) {
  const list = useNextLine()
  if (pulls.length === 0) return null
  return (
    <LongList label="Pull requests" rows={pulls} keep={needsOwner} active={inProgress}>
      {(shown) => (
        <ul ref={list} className="issue-pulls" aria-label="Pull requests">
          {shown.map((pull) => (
            <li key={pull.url} data-key={pull.url}>
              <Leads href={issue && pull.work ? reviewHref(issue, pull.work.id) : pull.url} className="issue-pull-card">
                <Icon name="pr" size={16} color={pull.state === 'open' ? 'rev' : pull.state === 'merged' ? 'done' : 'mut'} />
                <span className="issue-pull-label">
                  <strong>Pull request {pull.number}</strong>
                  <Words>{pull.repo}</Words>
                  {pull.from_outside && <FromOutside />}
                </span>
                <span className="issue-pull-state">{pullStateNames[pull.state]}</span>
              </Leads>
              {git?.unlink(pull)}
            </li>
          ))}
        </ul>
      )}
    </LongList>
  )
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
      <Markdown text={last.outside ? last.body : quotedText(last.body)} outside={last.outside} comment={last.id} />
    </section>
  )
}
