import type { ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Ago, useClock } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { TextLink } from '../../parts/link.tsx'
import { LongList, PageRows } from '../../parts/long-list.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { useAnswer, useBasics, useStore } from '../../store/hooks.tsx'
import type { Stay } from '../../wire/Stay.ts'
import type { Worktree } from '../../wire/Worktree.ts'
import { AsNamed, FolderPath } from '../said/folder-name.tsx'
import { counted, sizeInWords } from '../said/said.ts'
import { addressOf } from '../shell/screen.ts'
import { gitSettingsHref } from '../team/git-work.ts'
import { CrewScreen } from './head.tsx'
import { askAgain, useAskedOnReturn } from './live-asks.ts'
import './worktrees.css'

const worktrees = { window: 'worktrees' } as const

const groups = [
  { name: 'Can be removed', icon: 'check', color: 'done' },
  { name: 'Keep', icon: 'pause', color: 'check' },
  { name: 'Couldn’t verify', icon: 'help', color: 'mut' },
] as const

type Shown = Omit<Worktree, 'seal'>

function groupOf({ verdict }: Shown) {
  if (verdict === 'can_go') return 'Can be removed'
  return verdict.stays.some((why) => typeof why === 'object' && 'cant_tell' in why) ? 'Couldn’t verify' : 'Keep'
}

export function LiveWorktrees() {
  const store = useStore()
  const { answer, problem } = useAnswer(worktrees, { parts: ['teams', 'pulls', 'crew', 'running'] })
  useAskedOnReturn(worktrees)
  const repos = [...new Set(answer?.map(({ repo }) => repo))]
  return (
    <WorktreesPage answer={answer} problem={problem} check={() => { askAgain(store, worktrees) }}>
      {repos.length > 0 && <LongList label="Repositories" rows={repos}>
        {(shown) => shown.map((repo) => <div key={repo} data-key={repo}><Repository name={repo} /></div>)}
      </LongList>}
    </WorktreesPage>
  )
}

export function WorktreesPage({ answer, problem, check, children }: {
  answer: readonly Shown[] | undefined
  problem?: string | undefined
  check: () => void
  children?: ReactNode
}) {
  const list = useNextLine()
  // Don't leave a green judgment on the screen when GitHub stops answering.
  // The clock updates the label without scanning all the folders again.
  const now = useClock((time) => time)
  const current = answer?.map((row): Shown => {
    if (row.verdict !== 'can_go' || row.valid_until === undefined || now <= row.valid_until) return row
    return { ...row, verdict: { stays: [{ cant_tell: 'GitHub’s last response is more than five minutes old. Choose Refresh.' }] } }
  })
  return (
    <CrewScreen
      page="worktrees"
      isLoading={!answer && !problem}
      action={<Button compactIcon="redo" again onPress={check}>Refresh</Button>}
    >
      <Scroller className="worktrees" label="Worktrees" place="worktrees">
        {problem ? <Empty icon="folder" title="Couldn’t check worktrees">{problem}</Empty>
          : !answer ? <p role="status">Checking worktrees…</p>
            : answer.length === 0 ? (
              <Empty icon="folder" title="No worktrees to check">
                In your team’s GitHub settings, choose a repository and add its folder on this Mac.
              </Empty>
            ) : (
              <div ref={list}>
                <div className="worktree-options">
                  <p>{counted(answer.length, 'worktree')}. Checking these folders leaves them all in place.</p>
                  {children && <><p>Each repository has its own folders and worktree inactivity period.</p>{children}</>}
                </div>
                {groups.map(({ name, icon, color }) => {
                  const rows = (current ?? []).filter((row) => groupOf(row) === name)
                  if (rows.length === 0) return null
                  return (
                    <section key={name}>
                      <h2><Icon name={icon} color={color} size={16} />{name} <span>{rows.length}</span></h2>
                      <ul aria-label={name}>
                        <PageRows rows={rows} root=".worktrees">{(row) => <Tree key={row.folder} tree={row} />}</PageRows>
                      </ul>
                    </section>
                  )
                })}
              </div>
            )}
      </Scroller>
    </CrewScreen>
  )
}

/** The way to the folders of a repository and to how long its worktrees must be quiet. */
function Repository({ name }: { name: string }) {
  const { teams } = useBasics()
  const team = teams.find(({ repos }) => repos.some((repo) => repo.toLowerCase() === name.toLowerCase()))
  const own = team?.repos.find((repo) => repo.toLowerCase() === name.toLowerCase())
  return team && own ? <TextLink href={gitSettingsHref(team.prefix, own)}><Words>{name}</Words></TextLink> : <AsNamed>{name}</AsNamed>
}

function Tree({ tree }: { tree: Shown }) {
  const { repo, folder, branch, commit, issue, pull, verdict, size } = tree
  return (
    <li data-key={folder}>
      <div>
        <strong><AsNamed>{branch ?? commit.slice(0, 12)}</AsNamed></strong>
        <FolderPath>{folder}</FolderPath>
      </div>
      <div>
        <AsNamed>{repo}</AsNamed>
        {issue && <TextLink href={addressOf('/issue/:issue', { issue })}>{issue}</TextLink>}
        {pull && <TextLink href={pull}>Open pull request</TextLink>}
      </div>
      <div>
        {verdict === 'can_go' ? 'Merged. No local changes found.'
          : verdict.stays.map((why, i) => <div key={i}><Reason why={why} /></div>)}
      </div>
      <span>{size !== null && sizeInWords(size)}</span>
    </li>
  )
}

const states = {
  main: 'This is the main folder.',
  locked: 'This worktree is locked.',
  submodules: 'This worktree contains linked repositories (submodules).',
  no_branch: 'No branch is checked out.',
  not_merged: 'No confirmed merge into the default branch.',
}

function Reason({ why }: { why: Stay }) {
  if (typeof why === 'string') return states[why]
  if ('cant_tell' in why) return <Words>{why.cant_tell}</Words>
  if ('touched_today' in why) return <>Last changed <Ago at={why.touched_today} />.</>
  if ('somebody_is_there' in why) return <><AsNamed>{why.somebody_is_there}</AsNamed> is working here.</>
  if ('newer_than_the_merge' in why) return <>{counted(why.newer_than_the_merge, 'commit')} outside the merged pull request.</>
  if ('unfinished' in why) return <>Unfinished work includes <Words>{why.unfinished}</Words>.</>
  if ('nested' in why) return <>Another worktree is inside this one.<FolderPath>{why.nested}</FolderPath></>
  const [label, files] = 'uncommitted' in why ? ['Uncommitted files', why.uncommitted] as const
    : 'hidden' in why ? ['Files hidden from Git', why.hidden] as const
      : ['Files Git ignores', why.left_out] as const
  return <>{label}<LongList label={label} rows={files} first={10}>
    {(shown) => shown.map((path) => <div key={path} data-key={path}><FolderPath>{path}</FolderPath></div>)}
  </LongList></>
}
