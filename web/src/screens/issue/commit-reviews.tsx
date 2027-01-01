import { useLayoutEffect, useRef } from 'react'
import { restKeys, useSentIt } from '../../parts/hanging.ts'
import { WhileHere } from '../../parts/while-here.tsx'
import { Button } from '../../parts/button.tsx'
import { LongList } from '../../parts/long-list.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Ask } from '../../parts/popup.tsx'
import { useAnswer } from '../../store/hooks.tsx'
import type { ReviewRound } from '../../wire/ReviewRound.ts'
import type { ReviewVerdict } from '../../wire/ReviewVerdict.ts'
import { Problem } from '../panes/sending.tsx'
import { useGitChange } from '../team/git-work.ts'
import { useConfirmation } from './git.tsx'

const status = {
  waiting: 'Waiting for a reviewer',
  reading: 'Reading the change',
  mending: 'Waiting for the writer’s answers',
  checking: 'Checking the writer’s answers',
  open: 'Findings still open',
  passed: 'All reviews are in',
  bypassed: 'You chose to go ahead without finishing the review',
}

const weight = { must: 'Must fix', should: 'Should fix', think: 'For consideration' }

function result(verdict: ReviewVerdict | undefined) {
  if (!verdict) return 'Awaiting a decision'
  if (verdict === 'mended') return 'Fixed'
  if (verdict === 'still_there') return 'Still open'
  return <>Doesn’t apply · <Words>{verdict.doesnt_apply}</Words></>
}

function Round({ round }: { round: ReviewRound }) {
  const rows = round.findings.map((finding, id) => ({ id, finding, answer: round.answers[id], verdict: round.verdicts[id] }))
  const open = rows.filter(({ verdict }) => verdict === 'still_there').length
  return (
    <div className="commit-round">
      <strong>Review {round.number} · <Words>{round.by}</Words></strong>{open > 0 && <> · {open} still open</>}
      <p><Words>{round.target.repo}</Words> · <Words>{round.target.branch}</Words> · <code>{round.target.commit}</code></p>
      {rows.length ? <LongList label="Findings" rows={rows} active={(row) => !row.verdict || row.verdict === 'still_there'}>
        {(shown) => shown.map(({ id, finding, answer, verdict }) => (
          <div className="commit-finding" key={id} data-key={id}>
            <strong>{weight[finding.weight]} · <Words>{finding.what}</Words></strong>
            <p>{finding.confidence === 'high' ? 'High' : finding.confidence === 'medium' ? 'Medium' : 'Low'} confidence{finding.place && <> · <code><Words>{finding.place}</Words></code></>}</p>
            <p><Words>{finding.why}</Words></p>
            {finding.example && <p>Example · <Words>{finding.example}</Words></p>}
            {answer && <p>Writer’s answer · <Words>{answer}</Words></p>}
            <p><strong>{result(verdict)}</strong></p>
          </div>
        ))}
      </LongList> : <p>No findings</p>}
      {round.checked && <p>{round.verdicts.length ? 'Checked' : 'Sent back'} at <code>{round.checked.commit}</code></p>}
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
  const { target, revision, required, state, by, skipped, rounds, number } = answer
  const waiting = target !== null && required > 0 && state !== 'passed' && state !== 'bypassed'
  const retry = revision > 0 && required > 0 && (state === 'waiting' || (state === 'open' && rounds.at(-1)?.checked && rounds.at(-1)?.verdicts.length === 0))
  const history = rounds.map((round, index) => ({ id: index, round })).reverse()
  return (
    <section className="pull-panel commit-reviews" aria-label="Review before pull requests">
      <div className="pull-report">
        <h3 tabIndex={-1}>Review before pull requests</h3>
        {target && <>
          <header><strong>{status[state]}</strong> {required > 0 && <span>Review {number} of {required}</span>} {by && (state === 'reading' || state === 'checking') && <Words>{by}</Words>}</header>
          <p><Words>{target.repo}</Words> · <Words>{target.branch}</Words> · <code>{target.commit}</code></p>
          {waiting && <p>The pull request is waiting for review.</p>}
        </>}
        {!!skipped.length && <LongList label="Unavailable reviewers" rows={skipped.map((line, id) => ({ line, id }))}>
          {(shown) => shown.map((row) => <p key={row.id} data-key={row.id}><Words>{row.line}</Words></p>)}
        </LongList>}
        {!!history.length && <LongList label="Review history" rows={history}>
          {(shown) => shown.map((row) => <div key={row.id} data-key={row.id}><Round round={row.round} /></div>)}
        </LongList>}
        {retry && <WhileHere isOwn={sent.isOwn} returnTo={(area) => area.querySelector('h3')}>
          <Button size="small" off={off} onPress={() => {
            sent.sent()
            change({ review: { id, change: { retry: { revision } } } }, sent.taken)
          }}>Ask again</Button>
        </WhileHere>}
        {waiting && <WhileHere className="pull-reason" isOwn={sent.isOwn} returnTo={(area) => area.querySelector('h3')}>
          <span ref={anchor}><Button size="small" off={off} onPress={ask}>Go ahead without</Button></span>
          <Ask title="Go ahead without finishing the review?" about={id} anchor={anchor} width={420} isOpen={open} onClose={close}
            answers={<>
              <Button onPress={close}>Cancel</Button>
              <Button look="primary" off={off} onPress={() => {
                close()
                sent.sent()
                change({ review: { id, change: { bypass: { target, revision } } } }, sent.taken)
              }}>Go ahead without</Button>
            </>}>
            <p>This applies only to <code><Words>{target.commit}</Words></code>. The pull request will say you skipped the review. Nothing is sent to GitHub now.</p>
          </Ask>
        </WhileHere>}
        <Problem>{refused}</Problem>
      </div>
    </section>
  )
}
