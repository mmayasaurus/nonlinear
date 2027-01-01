import { useEffect, useState } from 'react'
import type { PracticeChoices } from '../wire/PracticeChoices.ts'
import type { PracticeReport } from '../wire/PracticeReport.ts'
import type { PracticeProgress } from '../wire/PracticeProgress.ts'
import { Compare, type Mark } from '../screens/practice/compare.tsx'
import { Practice, PracticeSetting } from '../screens/practice/practice.tsx'
import type { PracticeProps } from '../screens/practice/parts.tsx'
import { samples } from './issue-samples.ts'

const now = Date.now()
const key = { workspace: 'Workspace', whose: 'Owner', since: now }
const teams = Array.from({ length: 200 }, (_, i) => ({
  id: String(i), key: 'TST', name: 'Team ' + String(i + 1), issue_count: i === 199 ? 5000 : i + 1, outside: true,
}))
const name = (id: string, text: string) => ({ id, name: text, outside: true, team: null, email: null, kind: null, issue_count: null })
const selected = teams.slice(-1)
const status = (id: string, text: string, issue_count: number, kind = 'started') => ({
  ...name(id, text), team: '199', kind, issue_count,
})
const started = [status('1', 'In progress', 14), status('2', 'In review', 3), status('3', 'Ready to check', 2)]
const choose: PracticeChoices = {
  teams: selected, started,
  statuses: [...started, status('4', 'Backlog', 35, 'backlog'), status('5', 'To do', 46, 'unstarted'),
    status('6', 'Done', 4900, 'completed'), status('7', 'Canceled', 0, 'canceled')],
  people: Array.from({ length: 300 }, (_, i) => ({
    ...name(String(i), 'Person ' + String(i === 1 ? 1 : i + 1)), email: 'person' + String(i + 1) + '@example.com', issue_count: i % 15,
  })),
  groups: [name('1', 'Type'), name('2', 'Area')],
  suggested: { me: '0', crew: {}, started: { '1': 'progress', '2': 'review' }, type_group: '1', area_group: '2' },
}
const look = { teams: selected, since: now, filled: 'linear', open: false, agents: false, bytes: 2_100_000_000, issues: 3, changes: 8, comments: 4 } as const
const line = (kind: string, linear: number, kept_only = 0) => ({ kind, linear, fetched: linear, here: linear - kept_only, kept_only })
const report: PracticeReport = {
  theirs: '', outside: true, all_there: false,
  lines: [line('issues', 5000), line('comments', 1873), line('links', 64), line('relations', 167),
    line('projects', 4), line('labels', 31), line('history', 9406), line('documents', 35, 35), line('cycles', 362, 362)],
  missing: [{ kind: 'files', id: 'TST-118', name: 'draft-header.png', why: "This file wasn't copied. Check its link in Linear.", outside: true }],
  odd: [], kept_here: 0, changed_meanwhile: ['Changed in Linear (issues) TST-42'],
  files: 213, bytes: 1_900_000_000, trash: { issues: 7 }, took_ms: 24500,
}
const run: PracticeProgress = {
  phase: 'fetching', teams: ['199'], current: 2, doing: 'comments', choose: null, problem: null, waits_until: null, wait_ms: null,
  steps: [
    { done: true, counts: { projects: 4, labels: 31, people: 300 } },
    { done: true, counts: { issues: 5000, archived: 96, relations: 167 } },
    { done: false, counts: { comments: 1140 } }, { done: false, counts: {} }, { done: false, counts: {} },
  ],
}
const stopped: PracticeProgress = { ...run, phase: 'stopped', current: null, doing: null }
const choosing: PracticeProgress = { ...run, phase: 'choosing', choose }
const done: PracticeProgress = { ...run, phase: 'done', current: null }
const refused = { message: 'Linear didn’t accept this key. Copy the whole key again.', theirs: 'Authentication failed.' }

export const practicePages = ['Key', 'KeySmall', 'KeyWrong', 'Teams', 'TeamsDark', 'Who', 'WhoSmall', 'Runs', 'RunsDark',
  'Waits', 'Stopped', 'Report', 'ReportDark', 'Again', 'Away', 'Compare', 'CompareSmall']

export function PracticeExample({ page, off }: { page: string; off: string | undefined }) {
  const hasCopy = ['Find', 'Report', 'Again', 'Away'].includes(page)
  const [saved, save] = useState<PracticeProps['saved']>(page.startsWith('Key') ? null : key)
  const [error, fail] = useState<PracticeProps['error']>(page === 'KeyWrong' ? refused : undefined)
  const [copy, put] = useState<PracticeProps['look']>(hasCopy ? look : null)
  const [progress, set] = useState<PracticeProgress | null>(() => {
    if (hasCopy) return done
    if (page === 'Who') return choosing
    if (page === 'Runs') return run
    if (page === 'Waits') return { ...run, waits_until: now + 24 * 60_000, wait_ms: 24 * 60_000 }
    if (page === 'Stopped') return { ...stopped, problem: 'The connection was lost. Try again.' }
    return null
  })
  useEffect(() => {
    const finish = () => { set(done); put(look) }
    window.addEventListener('practice-done', finish)
    return () => { window.removeEventListener('practice-done', finish) }
  }, [])
  const props: PracticeProps = {
    saved, error, progress, look: copy, off, pending: false, crew: ['agent-a', 'agent-b'],
    report, missingUrl: (id) => Promise.resolve(id === 'TST-118' ? 'https://linear.app/test/issue/TST-118' : null), teams: (then) => { then(teams) },
    send: (op, then) => {
      fail(undefined)
      if (op === 'ask_linear_key') save(key)
      else if (op === 'forget_linear_key') save(null)
      else if (op === 'practice_stop') set(stopped)
      else if (op === 'practice_discard') set(copy ? done : null)
      else if (op === 'practice_open') put({ ...(copy ?? look), open: true })
      else if ('practice_save_report' in op) { then?.(true); return }
      else if ('practice_agents' in op) put({ ...look, agents: op.practice_agents.on })
      else if ('away' in op) {
        put(null)
        set(null)
        if (op.away) save(null)
      } else if ('practice_start' in op && progress?.phase !== 'stopped') set(choosing)
      else set(run)
      then?.(false)
    },
  }
  if (page === 'Find') return <PracticeSetting {...props} />
  if (page === 'Compare') return <CompareExample off={off} />
  return <Practice {...props} {...(page === 'Teams' && { firstTeams: teams })}
    {...(page === 'Again' && { question: 'again' })} {...(page === 'Away' && { question: 'away' })} />
}

const ids = Array.from({ length: 20 }, (_, i) => 'TST-' + String(i + 1))
function CompareExample({ off }: { off: string | undefined }) {
  const [index, go] = useState(6)
  const [marks, keep] = useState<Record<string, Mark>>(() => Object.fromEntries(ids.slice(0, 6).map((id, i) =>
    [id, { answer: i === 5 ? 'Wrong' : 'Right', note: '' }])))
  const id = ids[index] ?? ''
  const issue = samples['outside']?.issue
  return <Compare ids={ids} index={index} go={go} off={off} issue={issue && { ...issue, id }}
    url={index === 6 ? 'https://linear.app/test/issue/TST-7' : null}
    marks={marks} mark={(one) => { keep({ ...marks, [id]: one }) }} />
}
