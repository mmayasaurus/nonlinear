import { useLayoutEffect, useRef, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button } from '../../parts/button.tsx'
import { restKeys, useGoesAway, useSentIt } from '../../parts/hanging.ts'
import { Field } from '../../parts/field.tsx'
import { LongList, More } from '../../parts/long-list.tsx'
import { Menu, MenuItem } from '../../parts/menu.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Ask } from '../../parts/popup.tsx'
import { toast } from '../../parts/toast.tsx'
import { WhileHere } from '../../parts/while-here.tsx'
import { useAnswer, useStore } from '../../store/hooks.tsx'
import type { GitWork } from '../../wire/GitWork.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import type { PullChoice } from '../../wire/PullChoice.ts'
import type { PullKind } from '../../wire/PullKind.ts'
import type { PullView } from '../../wire/PullView.ts'
import type { PullWork } from '../../wire/PullWork.ts'
import type { StartPlace } from '../../wire/StartPlace.ts'
import { copyLater } from '../copying.ts'
import { Problem } from '../panes/sending.tsx'
import { counted } from '../said/said.ts'
import { AsNamed, FolderPath } from '../said/folder-name.tsx'
import { useGitChange, useGitPage } from '../team/git-work.ts'
import { SameFiles } from './same-files.tsx'
import type { IssuePageProps } from './props.ts'

export function useGitOnIssue(issue: IssueView, linked: boolean): IssuePageProps['git'] {
  const { answer, problem } = useAnswer(linked ? { window: { where_it_would_start: { issue: issue.id } } } : undefined, { issues: [issue.id], parts: ['teams'] })
  if (!linked && !issue.pulls.some(({ work }) => work)) return undefined
  return {
    start: !linked || problem ? null : answer,
    where: problem ? <Problem>{problem}</Problem> : answer?.started && <Where issue={issue.id} place={answer} />,
    link: linked && (
      <>
        {(issue.claim || issue.pulls.length > 0) && <SameFiles issue={issue} />}
        <LinkPull key={issue.id} issue={issue} />
      </>
    ),
    unlink: (pull) => <Unlink issue={issue.id} pull={pull} />,
    actions: (pull, clean) => pull.work && (
      <Decisions
        key={JSON.stringify([issue.id, pull.work.id, pull.work.commit, issue.claim?.crew, issue.claim?.since])}
        issue={issue} pull={pull} work={pull.work} clean={clean}
      />
    ),
  }
}

const meaning = { finishes: 'Finishes this issue', part: 'Part of this issue', related: 'Related to this issue', not: 'Unlinked' }
const pullName = ({ repo, number }: Pick<PullChoice, 'repo' | 'number'>) => `${repo} #${String(number)}`

function Unlink({ issue, pull }: { issue: string; pull: PullView }) {
  const { off, change, refused } = useGitChange(issue)
  const { repo, number, work } = pull
  return (
    <>
      <div className="issue-pull-change">
        <span>{work && meaning[work.kind]}</span>
        <Button label={`Unlink ${pullName(pull)}`} off={off} size="small"
          onPress={() => { change({ link_pull: { issue, repo, number, kind: 'not' } }) }}>Unlink</Button>
      </div>
      <Problem>{refused}</Problem>
    </>
  )
}

const choicesOf = (answer: GitWork) => answer.pulls
const linksOf = (answer: GitWork) => answer.links

/** The choices come from the team's linked repositories. A title from GitHub is never a command. */
function LinkPull({ issue }: { issue: IssueView }) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [count, setCount] = useState(100)
  const { lines, total, isLoading, problem } = useGitPage(issue.team, issue.id, null, search, open ? count : 0, choicesOf)
  const { off, change, refused, isSaving } = useGitChange(issue.id)
  const sent = useSentIt(isSaving)
  const [chosen, setChosen] = useState<PullChoice>()
  const [kind, setKind] = useState<Exclude<PullKind, 'not'>>('part')
  if (chosen && issue.pulls.some((pull) => pullName(pull) === pullName(chosen))) setChosen(undefined)
  const add = () => {
    if (!chosen) return
    const { repo, number } = chosen
    sent.sent()
    change({ link_pull: { issue: issue.id, repo, number, kind } }, () => {
      sent.taken()
      setChosen(undefined)
    })
  }
  return (
    <section className="issue-pull-link" tabIndex={-1}>
      <h2>Link a pull request by hand</h2>
      <Menu
        label="Pull request" search="Repository or number" width={360}
        button={<Button off={off} icon="chevron">{chosen ? pullName(chosen) : 'Choose a pull request'}</Button>}
        isOpen={open} onOpenChange={(next) => { setOpen(next); setCount(100); setSearch('') }}
        filter={false} onSearch={(text) => { setSearch(text); setCount(100) }}
        nothing={problem ?? (isLoading ? 'Looking for pull requests…' : search ? 'No matches.' : 'No other pull requests to link.')}
        searchNote={total > 0 && `${String(lines.length)} of ${String(total)}`}
        foot={lines.length < total && <More count={Math.min(100, total - lines.length)} isLoading={isLoading}
          onPress={() => { setCount(lines.length + 100) }} />}
      >
        {lines.map((one) => (
          <MenuItem key={pullName(one)} text={pullName(one)} onAction={() => { sent.typed(); setChosen(one) }}>{pullName(one)}</MenuItem>
        ))}
      </Menu>
      {chosen && (
        <>
          <div className="pull-outside"><AsNamed>{chosen.title || 'Title unavailable'}</AsNamed><p>Outside text from GitHub</p></div>
          <WhileHere className="issue-pull-change" isOwn={sent.isOwn} returnTo={(section) => section.querySelector('button') ?? section}>
            <Picker
              label="How it’s linked" none="Choose a link" value={kind} off={off} onChange={setKind}
              choices={[{ id: 'finishes', name: 'Finishes it' }, { id: 'part', name: 'Part of it' }, { id: 'related', name: 'Related' }]}
            />
            <Button look="primary" off={off} onPress={add}>Link</Button>
          </WhileHere>
        </>
      )}
      <Problem>{problem}</Problem>
      <Problem>{refused}</Problem>
      {issue.pulls.length > 0 && <p>Unlinking keeps a pull request off this issue even if its text still names {issue.id}.</p>}
    </section>
  )
}

interface OnPull {
  issue: IssueView
  pull: PullView
  work: PullWork
  clean: boolean
}

function Decisions({ issue, pull, work, clean }: OnPull) {
  const { claim } = issue
  const { author_id, login, counts, trusted, viewer, who, approved } = work
  const crew = claim?.kind === 'work' ? claim.crew : undefined
  return (
    <>
      {!counts && (
        <div className="pull-outside">
          <strong>From outside</strong>
          <div>This pull request doesn’t move {issue.id}.</div>
          <AsNamed>{pull.title || 'Title unavailable'}</AsNamed>
          <FolderPath>{pull.branch}</FolderPath>
          {login && <AsNamed>{login}</AsNamed>}
        </div>
      )}
      {!viewer && login && author_id && (
        <Trust key={JSON.stringify([author_id, login])} pull={work.id} repo={pull.repo} author={author_id} login={login} trusted={trusted} />
      )}
      {work.waiting && counts && <p>Another pull request goes first. See the blocking issue.</p>}
      {!work.waiting && clean && counts && who === 'owner' && <p>Your team’s rules leave this merge to you on GitHub.</p>}
      {pull.state === 'open' && work.target && work.into_default && !pull.from_outside && (work.kind === 'finishes' || work.kind === 'part') && counts && who === 'after_yes' && (approved || (!work.waiting && clean && crew)) && (
        <Permit target={work.target} issue={issue} pull={pull} work={work} crew={crew} />
      )}
    </>
  )
}

// A question belongs to what the owner saw when they opened it. An external
// change closes it for good, even if the other window then chooses Undo.
export function useConfirmation(subject: string | undefined) {
  // null means it closed from outside. An ordinary close leaves it undefined.
  const [asking, setAsking] = useState<string | null>()
  if (typeof asking === 'string' && asking !== subject) setAsking(null)
  useLayoutEffect(() => {
    if (asking === null) restKeys()
  }, [asking])
  return {
    open: typeof asking === 'string' && asking === subject,
    ask: () => { setAsking(subject) },
    close: () => { setAsking(undefined) },
  }
}

function Trust({ pull, repo, author, login, trusted }: { pull: number; repo: string; author: string; login: string; trusted: boolean }) {
  const { off, change, refused } = useGitChange()
  const { open, ask, close } = useConfirmation(JSON.stringify([pull, repo, author, trusted]))
  const anchor = useRef<HTMLSpanElement>(null)
  return (
    <div className="pull-decision">
      <span ref={anchor}>
        <Button size="small" off={off} onPress={ask}>
          {trusted ? `Stop trusting ${login}…` : `Trust ${login}…`}
        </Button>
      </span>
      <Ask
        title={trusted ? 'Stop trusting this author?' : 'Trust this author?'} about={repo} anchor={anchor} width={420}
        isOpen={open} onClose={close}
        answers={
          <>
            <Button onPress={close}>Cancel</Button>
            <Button look="primary" off={off} onPress={() => {
              close()
              change({ trust_author: { repo, author_id: author, pull: trusted ? null : pull } })
            }}>{trusted ? 'Stop trusting' : 'Trust this author'}</Button>
          </>
        }
      >
        <strong><AsNamed>{login}</AsNamed></strong>
        <p>{trusted ? 'This author will leave the repository’s list of people you trust.'
          : 'This account’s pull requests can move issues. Anyone who takes over the account can do that too.'}</p>
      </Ask>
      <Problem>{refused}</Problem>
    </div>
  )
}

export function UnreadableFiles({ names, protectedFiles = [], nothingShown }: { names: readonly string[]; protectedFiles?: readonly string[]; nothingShown?: boolean }) {
  return <>
    {nothingShown && <p>No files are left to review.</p>}
    <Omitted names={protectedFiles} protectedPath />
    <Omitted names={names} />
  </>
}

function Omitted({ names, protectedPath }: { names: readonly string[]; protectedPath?: boolean }) {
  if (!names.length) return null
  return <>
    {protectedPath
      ? <p>{counted(names.length, 'protected file')} {names.length === 1 ? 'isn’t' : 'aren’t'} shown.</p>
      : <p>Reviewers couldn’t read {counted(names.length, 'binary file')}.</p>}
    <LongList label={protectedPath ? 'Protected files' : 'Files reviewers couldn’t read'} rows={names}>
      {(shown) => shown.map((name) => <div key={name} data-key={name}><FolderPath>{name}</FolderPath></div>)}
    </LongList>
  </>
}

function Permit({ issue, pull, work, crew, target }: Omit<OnPull, 'clean'> & { crew: string | undefined; target: string }) {
  const { off, change, refused } = useGitChange(issue.id)
  const { open, ask, close: dismiss } = useConfirmation(!work.approved && crew
    ? JSON.stringify([work.id, target, crew]) : undefined)
  const [count, setCount] = useState(5)
  const [search, setSearch] = useState('')
  const links = useGitPage(issue.team, issue.id, [work.id, target], search, open ? count : 0, linksOf)
  const beforeApproval = search ? 'Clear the search to review all linked issues before approving.'
    : links.lines.length < links.total ? 'Show all linked issues before approving.' : undefined
  const asking = useRef(false)
  const close = () => {
    asking.current = false
    dismiss()
  }
  // A new commit can replace this whole panel before the next render.
  useLayoutEffect(() => {
    asking.current = open
    return () => {
      if (asking.current) {
        restKeys()
        toast({ text: 'The pull request or its linked issues changed.', note: 'Check the latest details before approving the merge.' })
      }
    }
  }, [open])
  const anchor = useRef<HTMLSpanElement>(null)
  const box = useGoesAway<HTMLDivElement>()
  const decide = (yes: boolean) => {
    close()
    change({ may_merge: { target, pull: work.id, commit: work.commit, default_branch: work.default_branch, yes } })
  }
  return (
    <div ref={box} className="pull-decision">
      {work.approved && <span>You approved commit <code><AsNamed>{work.commit}</AsNamed></code>.</span>}
      <span ref={anchor}>
        <Button size={work.approved ? 'small' : 'medium'} look={work.approved ? 'secondary' : 'primary'} off={off}
          onPress={() => { if (work.approved) decide(false); else { setCount(5); setSearch(''); ask() } }}>
          {work.approved ? 'Withdraw approval' : <>Let {crew} merge it…</>}
        </Button>
      </span>
      {!work.approved && crew && 'This team needs your approval for each commit.'}
      <Ask
        title={`Merge pull request ${String(pull.number)}?`} about={pull.repo} anchor={anchor} width={540}
        isOpen={open} onClose={close}
        answers={<>
          <Button onPress={close}>Not yet</Button>
          <Button look="primary" off={off ?? beforeApproval} isDisabled={links.isLoading || !!links.problem || !links.total} onPress={() => { decide(true) }}>Yes, merge it</Button>
        </>}
      >
        <p>{crew} can merge this commit into the branch below. A change to the commit, branch or linked issues needs your approval again.</p>
        <FolderPath>{work.commit}</FolderPath>
        <FolderPath>{work.default_branch}</FolderPath>
        <UnreadableFiles names={links.answers[0]?.unreadable ?? []} protectedFiles={links.answers[0]?.protected ?? []} />
        {(links.total > 12 || search) && <Field label="Find a linked issue" value={search} onChange={(text) => { setSearch(text); setCount(5) }} />}
        {links.lines.length > 0 ? (
          <LongList label="Linked issues" rows={links.lines} total={links.total} onMore={setCount} isLoading={links.isLoading}>
            {(shown) => shown.map(([id, name, kind]) => <div key={id} data-key={id}>{name} · {meaning[kind]}</div>)}
          </LongList>
        ) : <p role="status">{links.isLoading ? 'Checking linked issues…' : 'No matching issues.'}</p>}
        {beforeApproval && <p>{beforeApproval}</p>}
        <Problem>{links.problem}</Problem>
        {issue.proof_level !== 'checks' && <p>{issue.id} still needs a review after the merge.</p>}
        <p>GitHub records the merge under the account the agent uses. Undo can’t reverse a merge on GitHub.</p>
      </Ask>
      <Problem>{refused}</Problem>
    </div>
  )
}

function Where({ issue, place }: { issue: string; place: StartPlace }) {
  const store = useStore()
  const box = useGoesAway<HTMLElement>()
  const show = () => {
    store.call({ window: { show_folder: { issue } } }).catch((why: unknown) => {
      toast({ text: 'Couldn’t show the worktree in Finder.', note: why instanceof Error ? why.message : String(why), wrong: true })
    })
  }
  return (
    <section ref={box} className="pull-panel">
      <h2>Where the work is</h2>
      <div className="pull-report">
        <div className="pull-result">
          <Icon name="folder" color="acc" />
          <div><strong>Worktree</strong><FolderPath>{place.folder}</FolderPath></div>
          <Button onPress={show}>Show in Finder</Button>
        </div>
        <div className="pull-reason">
          <Icon name="pr" color="acc" />
          <div><strong>Branch</strong><FolderPath>{place.branch}</FolderPath></div>
          <Button onPress={() => { copyLater('Branch name', Promise.resolve(place.branch)) }}>Copy the name</Button>
        </div>
      </div>
    </section>
  )
}
