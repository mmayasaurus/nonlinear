import { Fragment, useLayoutEffect, useRef } from 'react'
import { restKeys, useSentIt } from '../../parts/hanging.ts'
import { WhileHere } from '../../parts/while-here.tsx'
import { Button } from '../../parts/button.tsx'
import { copyText } from '../../parts/copy-button.tsx'
import { LongList } from '../../parts/long-list.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Ask } from '../../parts/popup.tsx'
import { useAnswer } from '../../store/hooks.tsx'
import type { ReviewPage } from '../../wire/ReviewPage.ts'
import type { ReviewRound } from '../../wire/ReviewRound.ts'
import type { ReviewVerdict } from '../../wire/ReviewVerdict.ts'
import { Problem } from '../panes/sending.tsx'
import { counted } from '../said/said.ts'
import { useGitChange } from '../team/git-work.ts'
import { UnreadableFiles, useConfirmation } from './git.tsx'

const status = {
  waiting: 'Waiting for a reviewer',
  reading: 'Reading the change',
  mending: 'Waiting for the writer’s answers',
  checking: 'Checking the writer’s answers',
  open: 'Findings still open',
  passed: 'Review passed',
  bypassed: 'You skipped the remaining reviews',
}

const weight = { must: 'Must fix', should: 'Should fix', think: 'For consideration' }

function Commit({ hash }: { hash: string }) {
  return <Button look="text" label={`Copy commit ${hash}`} onPress={() => { copyText(hash) }}><code title={hash}>{hash.slice(0, 10)}</code></Button>
}

function Target({ target }: { target: ReviewRound['target'] }) {
  return <p><Words>{target.repo}</Words> · <Words>{target.branch}</Words> · <Commit hash={target.commit} /></p>
}

function result(verdict: ReviewVerdict) {
  if (verdict === 'mended') return 'Fixed'
  if (verdict === 'still_there') return 'Still open'
  return <>Doesn’t apply · <Words>{verdict.doesnt_apply}</Words></>
}

/** Who found how much, who has to do something about it, and who comes after that. */
function Now({ page }: { page: ReviewPage }) {
  const { state, by, effort, rounds, required, next = [] } = page
  const writer = page.writer ?? 'the writer'
  const last = rounds.at(-1)
  const found = last && `${last.by} found ${counted(last.findings.length, 'problem')}`
  const now = state === 'mending' && found ? `${found}. ${page.writer ?? 'The writer'} is fixing ${last.findings.length === 1 ? 'it' : 'them'}.`
    : state === 'checking' && by ? `${by} is checking how ${writer} addressed ${last?.findings.length === 1 ? 'the problem' : 'the problems'}.`
      : state === 'reading' && by ? `${by} is reading the change.` : undefined
  const isGoing = required > 0 && (now !== undefined || next.length > 0)
  return <>
    {now && <p className="review-now"><strong><Words>{now}</Words></strong>{effort && state !== 'mending' && <> · Effort: <Words>{effort}</Words></>}</p>}
    {isGoing && <p>Next: {next.length > 0
      ? next.map((one, i) => <Fragment key={i}>{i > 0 && ', then '}<Words>{one.name}</Words>{one.effort && <> (effort: <Words>{one.effort}</Words>)</>}</Fragment>)
      : page.number < required ? 'Another reviewer is needed' : 'Open or update the pull request if the review passes'}.</p>}
  </>
}

/** Nobody has settled it yet, so it never waits behind "Show more". */
const needsLook = (verdict: ReviewVerdict | null | undefined) => !verdict || verdict === 'still_there'
const isOpen = ({ findings, verdicts }: ReviewRound) => findings.some((_, id) => needsLook(verdicts[id]))

function Round({ round, current }: { round: ReviewRound; current: string | undefined }) {
  const rows = round.findings.map((finding, id) => ({ id, finding, answer: round.answers[id], verdict: round.verdicts[id] }))
  const open = rows.filter(({ verdict }) => verdict === 'still_there').length
  return (
    <div className="commit-round">
      <strong>Review {round.number} · <Words>{round.by}</Words></strong>{round.effort && <> · Effort: <Words>{round.effort}</Words></>}{rows.length > 0 && <> · {counted(rows.length, 'problem')} found</>}{open > 0 && <> · {open} still open</>}
      {round.target.commit !== current && <Target target={round.target} />}
      {rows.length ? <LongList label="Findings" rows={rows} keep={({ verdict }) => needsLook(verdict)}>
        {(shown) => shown.map(({ id, finding, answer, verdict }) => (
          <div className="commit-finding" key={id} data-key={id}>
            <strong>{weight[finding.weight]} · <Words>{finding.what}</Words></strong>
            <p>{finding.confidence === 'high' ? 'High' : finding.confidence === 'medium' ? 'Medium' : 'Low'} confidence{finding.place && <> · <code><Words>{finding.place}</Words></code></>}</p>
            <p><Words>{finding.why}</Words></p>
            {finding.example && <p>Example · <Words>{finding.example}</Words></p>}
            {answer && <p>Writer’s answer · <Words>{answer}</Words></p>}
            {verdict ? <p><strong>{result(verdict)}</strong></p> : <p className="review-unanswered">{answer ? 'Waiting for the reviewer’s verdict' : 'Not answered yet'}</p>}
          </div>
        ))}
      </LongList> : <p>No findings</p>}
      {round.checked && <p>{round.verdicts.length ? 'Checked' : 'Sent back'} at <Commit hash={round.checked.commit} /></p>}
    </div>
  )
}

export function CommitReviews({ id }: { id: string }) {
  const { answer, problem } = useAnswer({ reviews: { id } }, { issues: [id], parts: ['teams', 'crew'] })
  const { off, change, refused, isSaving } = useGitChange(id)
  const sent = useSentIt(isSaving)
  const anchor = useRef<HTMLSpanElement>(null)
  const { open, ask, close: dismiss } = useConfirmation(answer ? JSON.stringify([id, answer.revision, answer.target, answer.state]) : undefined)
  const asking = useRef(false)
  const close = () => {
    asking.current = false
    dismiss()
  }
  useLayoutEffect(() => {
    asking.current = open
    return () => { if (asking.current) restKeys() }
  }, [open])
  if (problem) return <Problem>{problem}</Problem>
  if (!answer || (!answer.target && !answer.rounds.length && !answer.skipped.length)) return null
  const { target, revision, required, state, skipped, rounds, number } = answer
  const waiting = target !== null && required > 0 && state !== 'passed' && state !== 'bypassed'
  const retry = revision > 0 && required > 0 && (state === 'waiting' || (state === 'open' && rounds.at(-1)?.checked && rounds.at(-1)?.verdicts.length === 0))
  const history = rounds.map((round, index) => ({ id: index, round })).reverse()
  return (
    <section className="pull-panel commit-reviews" aria-label="Review before pull requests">
      <div className="pull-report">
        <h3 tabIndex={-1}>Review before pull requests</h3>
        {target && <>
          <header><strong>{status[state]}</strong> {required > 0 && <span>Review {number} of {required}</span>}</header>
          <Now page={answer} />
          <Target target={target} />
          <UnreadableFiles names={answer.unreadable} protectedFiles={answer.protected} nothingShown={answer.nothing_shown} />
          {waiting && <p>The writer can’t open or update the pull request until the review passes or you skip it.</p>}
        </>}
        {!!skipped.length && <LongList label="Reviewer notes" rows={skipped.map((line, id) => ({ line, id }))}>
          {(shown) => shown.map((row) => <p key={row.id} data-key={row.id}><Words>{row.line}</Words></p>)}
        </LongList>}
        {!!history.length && <LongList label="Review history" rows={history} chosen={({ round }) => isOpen(round)}>
          {(shown) => shown.map((row) => <div key={row.id} data-key={row.id}><Round round={row.round} current={target?.commit} /></div>)}
        </LongList>}
        {retry && <WhileHere isOwn={sent.isOwn} returnTo={(area) => area.querySelector('h3')}>
          <Button size="small" off={off} onPress={() => {
            sent.sent()
            change({ review: { id, change: { retry: { revision } } } }, sent.taken)
          }}>Ask again</Button>
        </WhileHere>}
        {waiting && <WhileHere className="pull-reason" isOwn={sent.isOwn} returnTo={(area) => area.querySelector('h3')}>
          <span ref={anchor}><Button size="small" off={off} onPress={ask}>Skip remaining reviews…</Button></span>
          <Ask title="Skip the remaining reviews for this commit?" about={id} anchor={anchor} width={420} isOpen={open} onClose={close}
            answers={<>
              <Button onPress={close}>Cancel</Button>
              <Button look="primary" off={off} onPress={() => {
                close()
                sent.sent()
                change({ review: { id, change: { bypass: { target, revision } } } }, sent.taken)
              }}>Skip remaining reviews</Button>
            </>}>
            <p>This applies only to commit <Commit hash={target.commit} />. The pull request will say you skipped the remaining reviews. Nothing will be sent to GitHub now.</p>
            <UnreadableFiles names={answer.unreadable} protectedFiles={answer.protected} nothingShown={answer.nothing_shown} />
          </Ask>
        </WhileHere>}
        <Problem>{refused}</Problem>
      </div>
    </section>
  )
}
