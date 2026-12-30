import { useEffect, useState } from 'react'
import type { PracticeChoices } from '../wire/PracticeChoices.ts'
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
const name = (id: string, text: string) => ({ id, name: text, outside: true, team: null })
const choose: PracticeChoices = {
  people: Array.from({ length: 300 }, (_, i) => name(String(i), 'Person ' + String(i + 1))),
  started: [name('1', 'In progress'), name('2', 'In review'), name('3', 'Ready to check')],
  groups: [name('1', 'Type'), name('2', 'Area')],
  suggested: { me: '0', crew: {}, started: { '1': 'progress', '2': 'review' }, type_group: '1', area_group: '2' },
}
const look = { since: now, filled: 'linear', open: false, agents: false, bytes: 2_100_000_000, issues: 3, changes: 8, comments: 4 } as const
const report = '# Practice copy\n\nEverything arrived.\n\n| Records | Linear | Fetched | Here | Kept only |\n| --- | ---: | ---: | ---: | ---: |\n| Issues | 5000 | 5000 | 5000 | 0 |\n| Comments | 1873 | 1873 | 1873 | 0 |'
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
    report, teams: (then) => { then(teams) },
    send: (op, then) => {
      fail(undefined)
      if (op === 'ask_linear_key') save(key)
      else if (op === 'forget_linear_key') save(null)
      else if (op === 'practice_stop') set(stopped)
      else if (op === 'practice_open') put({ ...look, open: true })
      else if ('practice_agents' in op) put({ ...look, agents: op.practice_agents })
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
    marks={marks} mark={(one) => { keep({ ...marks, [id]: one }) }} />
}
