import { useLayoutEffect, useRef, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { FromOutside, StatusMark } from '../../icons/marks.tsx'
import { useClock, When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Words } from '../../parts/long-words.tsx'
import { number } from '../../parts/number.ts'
import { PageHead } from '../../parts/page-head.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Switch } from '../../parts/tick.tsx'
import type { PracticeProgress } from '../../wire/PracticeProgress.ts'
import type { PracticeTeam } from '../../wire/PracticeTeam.ts'
import { Setting } from '../preferences/head.tsx'
import { AsNamed } from '../said/folder-name.tsx'
import { counted, sizeInWords, typeName } from '../said/said.ts'
import { Teams, Who } from './choose.tsx'
import { Foot, general, Loss, practice, Problem, security, TeamNames, type PracticeProps } from './parts.tsx'
import { Report } from './report.tsx'

export function PracticeSetting(props: PracticeProps) {
  const { look, progress, pending, off, send } = props
  const [away, ask] = useState(false)
  const running = progress && progress.phase !== 'done'
  return <Setting name="Practice">
    <div className="practice-find" data-setting="practice">
      <strong>A window and database of its own</strong>
      <p>A copy from Linear. Nothing touches your real board or Linear.</p>
      {look && look.teams.length > 0 && <p><TeamNames teams={look.teams} /></p>}
      <div className="practice-line">
        {look && <Open {...props} />}
        <Button href={practice}>{running ? 'See progress' : look ? 'View report' : 'Copy from Linear…'}</Button>
        {look && <Button look="quiet" off={off ?? (running ? 'Finish the copy first.' : undefined)}
          isPending={pending} onPress={() => { ask(true) }}>Discard practice copy…</Button>}
      </div>
      {look && <>
        <Switch label="Allow agents to edit this copy" isSelected={look.agents} off={off ?? (pending ? 'Wait for the answer.' : undefined)}
          onChange={(on) => { send({ practice_agents: { since: look.since, on } }) }} />
        <p className="prefs-hint">Off by default. Agents have read-only access. Replacing the practice copy discards any changes agents made.</p>
      </>}
      {!away && <Problem error={props.error} />}
      {progress?.phase === 'done' && progress.problem && <Problem error={{ message: progress.problem }} />}
      {away && look && <Loss {...props} look={look} again={false} close={() => { ask(false) }}
        act={(forget) => { send({ away: forget, since: look.since }, () => { ask(false) }) }} />}
    </div>
  </Setting>
}

function Open({ look, pending, off, send }: PracticeProps) {
  return <Button look="primary" off={off ?? (look?.open ? 'Practice is open already. Use its window.' : undefined)}
    isPending={pending} onPress={() => { send('practice_open') }}>Open Practice</Button>
}

const steps = ['Linear key', 'Choose teams', 'Match people', 'Copy and count', 'Report']

export function Practice(props: PracticeProps & {
  firstTeams?: PracticeTeam[]
  question?: 'again' | 'away' | undefined
  onQuestionClose?: (() => void) | undefined
}) {
  const { progress, saved, look, pending, off, send, error, report, onQuestionClose } = props
  const [teams, setTeams] = useState(props.firstTeams)
  const [expectedIssues, setExpectedIssues] = useState<number | null>(null)
  const [keyPage, showKey] = useState(false)
  const [question, ask] = useState(props.question)
  const [askedProp, setAskedProp] = useState(props.question)
  if (props.question !== askedProp) {
    setAskedProp(props.question)
    if (props.question !== undefined) ask(props.question)
  }
  const closeQuestion = () => {
    ask(undefined)
    onQuestionClose?.()
  }
  const [replacement, replace] = useState<string[]>([])
  const previousTeams = look?.teams.length ? look.teams.map(({ id }) => id) : progress?.teams ?? []
  const active = progress && progress.phase !== 'done' && progress.phase !== 'stopped'
  const choose = progress?.phase === 'choosing' ? progress.choose : null
  const stopped = progress?.phase === 'stopped'
  const step = choose ? 2 : active ? 3 : keyPage ? 0 : stopped ? 3 : teams ? 1 : look ? 4 : 0
  const page = useRef<HTMLDivElement>(null)
  const paste = useRef<HTMLButtonElement>(null)
  const next = useRef<HTMLButtonElement>(null)
  const [focus, setFocus] = useState<{ target: 'paste' | 'next' }>()
  useLayoutEffect(() => {
    const where = page.current
    if (!where || (document.activeElement !== document.body && !where.closest('main')?.contains(document.activeElement))) return
    where.querySelector<HTMLElement>('input, h2[tabindex]')?.focus()
  }, [step, stopped])
  useLayoutEffect(() => {
    if (focus) {
      (focus.target === 'paste' ? paste : next).current?.focus()
    }
  }, [focus])
  useLayoutEffect(() => {
    if (error && step === 0 && page.current?.contains(document.activeElement)) paste.current?.focus()
  }, [error, step])
  const started = () => {
    showKey(false)
    setTeams(undefined)
    closeQuestion()
  }
  const start = (ids: string[]) => {
    const chosen = teams?.filter((one) => ids.includes(one.id)) ?? []
    if (chosen.length > 0) setExpectedIssues(chosen.reduce((sum, one) => sum + one.issue_count, 0))
    if (look) {
      replace(ids)
      ask('again')
    } else send({ practice_start: { teams: ids, since: null } }, started)
  }
  const resume = () => {
    if (progress) send({ practice_start: { teams: progress.teams, since: look?.since ?? null } }, started)
  }
  const wrong = !saved && error !== undefined
  const key = <>
    <h2 tabIndex={-1}>Connect to Linear with read-only access</h2>
    <p>Create a personal key with Read permission only. Nonlinear only reads data with this key. It doesn’t check for extra permissions.</p>
    <div className="practice-key-cols">
      <section className="practice-box practice-key-card">
        <h3>How to make a read-only key</h3>
        <Button href={security} icon="link">Open Linear’s Security &amp; Access</Button>
        <ol className="practice-key-steps">
          <li><span className="practice-key-num" aria-hidden="true">1</span><span>In Linear, open <strong>Settings</strong>, then <strong>Account</strong>, then <strong>Security &amp; Access</strong>.</span></li>
          <li><span className="practice-key-num" aria-hidden="true">2</span><span>Under personal keys, press <strong>New key</strong> and give it a name.</span></li>
          <li><span className="practice-key-num" aria-hidden="true">3</span><span>Choose <strong>Read</strong> only and pick the teams it may see.</span></li>
          <li><span className="practice-key-num" aria-hidden="true">4</span><span>Copy the whole key, then press <strong>Paste the key…</strong> to enter it in the Mac’s own window.</span></li>
        </ol>
        <p className="practice-key-foot">If you don’t see personal keys, ask your workspace admin to enable them.</p>
      </section>
      <section className="practice-box practice-key-card">
        <h3>Your Linear key</h3>
        <div className="practice-key-status" data-wrong={wrong || undefined}>
          {saved ? (
            <>
              <Icon name="check" size={17} color="done" />
              <div className="practice-key-who"><FromOutside /> <AsNamed>{saved.whose}</AsNamed> · <AsNamed>{saved.workspace}</AsNamed></div>
            </>
          ) : wrong ? (
            <>
              <StatusMark kind="stuck" size={17} silent />
              <strong className="practice-key-wrong-text">Not accepted. Nothing saved.</strong>
            </>
          ) : (
            <>
              <Icon name="key" size={18} color="acc" />
              <span>No key saved yet.</span>
            </>
          )}
          <Button
            ref={paste}
            look={!saved && !wrong ? 'primary' : 'secondary'}
            size="small"
            off={off}
            isPending={pending}
            onPress={() => {
              send('ask_linear_key', (cancelled) => {
                setFocus({ target: cancelled ? 'paste' : 'next' })
              })
            }}
          >
            {saved || wrong ? 'Paste another key…' : 'Paste the key…'}
          </Button>
        </div>
        {saved && (
          <Button look="quiet" off={off} isPending={pending} onPress={() => {
            send('forget_linear_key', () => { setFocus({ target: 'paste' }) })
          }}>
            Forget key on this Mac
          </Button>
        )}
        <Problem error={error} checklist={wrong} />
        <p className="practice-key-note">
          Keys are entered only in the Mac’s own window. They go directly to Keychain, and no page or agent sees them.
        </p>
        <div className="practice-key-foot">
          <div className="practice-line">
            <span>Forgetting the key keeps the practice copy.</span>
            <Button href={security} look="text" icon="link">Remove key in Linear</Button>
          </div>
        </div>
      </section>
    </div>
    <Foot note={wrong ? 'Paste a working key in the Mac’s window to continue.' : 'You can stop at any step and come back later.'}>
      {look || stopped ? <Button onPress={() => { showKey(false) }}>Back</Button> : <Button href={general}>Cancel</Button>}
      <Button ref={next} look="primary" off={off} isDisabled={!saved} isPending={pending}
        onPress={() => {
          if (stopped) resume()
          else props.teams((list) => { setTeams(list); showKey(false) })
        }}>{stopped ? 'Resume' : 'Choose teams'}</Button>
    </Foot>
  </>
  return (
    <div className="prefs practice">
      <PageHead title="Practice" behind={{ name: 'General', href: general }} />
      <div className="practice-body">
        <aside>
          <ol aria-label="Steps">
            {steps.map((name, i) => <li key={name} aria-current={step === i ? 'step' : undefined}>
              <StatusMark
                kind={i === step ? (step === 0 && wrong ? 'stuck' : 'progress') : i < step && !(i === 2 && progress?.phase === 'fetching') ? 'done' : 'todo'}
                silent
                size={16}
              />
              {name}
            </li>)}
          </ol>
          <p>Copy data from Linear into Practice. Linear and your real board won’t change.</p>
        </aside>
        <Scroller key={step} label={steps[step] ?? 'Practice'} className="practice-scroll" place={'practice-' + String(step)}>
          <div className="practice-stack" ref={page}>
            {step !== 0 && !question && <Problem error={error} />}
            {step === 0 && key}
            {step === 1 && teams && <Teams teams={teams} off={off} pending={pending} start={start} back={() => { setTeams(undefined); showKey(true) }} />}
            {step === 2 && choose && <Who {...props} choose={choose} />}
            {step === 3 && progress && <Running {...props} progress={progress} expectedIssues={expectedIssues} resume={resume} keyPage={() => { showKey(true) }} />}
            {step === 4 && look && <>
              {progress?.problem && <Problem error={{ message: progress.problem }} />}
              <div className="practice-report-head">
                <div>
                  <h2 tabIndex={-1}>Copied from Linear</h2>
                  {look.teams.length > 0 && <p><TeamNames teams={look.teams} /></p>}
                </div>
                <div className="practice-line">
                  <Button off={off} onPress={() => {
                    if (saved && previousTeams.length) start(previousTeams)
                    else showKey(true)
                  }}>Run again…</Button>
                  <Button off={off} onPress={() => { ask('away') }}>Discard practice copy…</Button>
                  <Button look="text" onPress={() => { showKey(true) }}>Linear key</Button>
                </div>
              </div>
              <p>Copied <When at={look.since} form="at" />. Linear and your real board weren’t changed. Agents in Practice: {look.agents ? 'On' : 'Off'}.</p>
              {report && <Report report={report} useMissingUrl={props.useMissingUrl} />}
              <Foot note="Open Practice, then choose Compare 20 in Preferences, General.">
                {report && <Button off={off} isPending={pending} onPress={() => {
                  send({ practice_save_report: { since: look.since } })
                }}>Save report…</Button>}
                <Open {...props} />
              </Foot>
            </>}
          </div>
        </Scroller>
      </div>
      {question && look && <Loss {...props} look={look} again={question === 'again'} close={closeQuestion}
        act={(forget) => {
          if (question === 'away') send({ away: forget, since: look.since }, started)
          else send({ practice_start: { teams: replacement.length ? replacement : previousTeams, since: look.since } }, started)
        }} />}
    </div>
  )
}

const stages = ['Teams, projects, labels and people', 'Issues and issue links', 'Comments and history',
  'Files and turning into Nonlinear issues', 'Recount both copies']

function stepFraction(index: number, counts: Record<string, number>, issues: number | null): number {
  if (index === 0) {
    const n = Object.values(counts).reduce((sum, one) => sum + one, 0)
    return n === 0 ? 0.1 : Math.min(0.85, n / (n + 20))
  }
  if (index === 1) {
    const got = counts['issues'] ?? 0
    return issues !== null && issues > 0 ? Math.min(0.95, got / issues) : Math.min(0.85, got / (got + 100))
  }
  if (index === 2) {
    const got = (counts['comments'] ?? 0) + (counts['history'] ?? 0)
    const ref = Math.max(200, (issues ?? 100) * 6)
    return got === 0 ? 0.08 : Math.min(0.9, got / (got + ref))
  }
  if (index === 3) {
    const got = counts['files'] ?? 0
    return got > 0 ? Math.min(0.9, got / (got + 20)) : 0.45
  }
  return 0.5
}

/** Rough overall completion percentage derived from finished stages and fetched record counts. */
export function progressPercent(run: PracticeProgress, expectedIssues: number | null = null): number {
  if (run.phase === 'done') return 100
  if (run.phase === 'replacing') return 96
  const weights = [12, 28, 30, 18, 12] as const
  const knownIssues = run.steps[1].counts['issues'] ?? expectedIssues
  let total = 0
  for (let i = 0; i < weights.length; i++) {
    const step = run.steps[i]
    const weight = weights[i] ?? 0
    if (!step) continue
    if (step.done) total += weight
    else if (run.current === i) total += weight * stepFraction(i, step.counts, knownIssues)
  }
  const rounded = Math.round(total)
  return run.phase === 'stopped' ? Math.min(99, Math.max(0, rounded)) : Math.min(99, Math.max(2, rounded))
}

/** Relative wait countdown for Linear's hourly allowance reset. */
export function waitCountdown(until: number, now: number): string {
  const ms = Math.max(0, until - now)
  if (ms < 60_000) return 'in under a minute'
  return `in ${counted(Math.ceil(ms / 60_000), 'minute')}`
}

function fetchedSummary(run: PracticeProgress): string {
  const parts: string[] = []
  for (const [key, singular] of [['issues', 'issue'], ['comments', 'comment'], ['history', 'history entry']] as const) {
    const count = run.steps.reduce((sum, step) => sum + (step.counts[key] ?? 0), 0)
    if (count > 0) parts.push(key === 'history' ? counted(count, 'history entry', 'history entries') : counted(count, singular))
  }
  return parts.join(', ')
}

function activeCount(run: PracticeProgress, expectedIssues: number | null): string | null {
  if (run.phase !== 'fetching' || !run.doing || run.current === null) return null
  const currentStep = run.steps[run.current]
  const count = currentStep?.counts[run.doing]
  if (count === undefined) return null
  if (run.doing === 'issues' && expectedIssues !== null && expectedIssues > 0) {
    return `${number(count)} of about ${number(expectedIssues)}`
  }
  return `${number(count)} fetched so far`
}

function Running({ progress: run, expectedIssues, saved, pending, off, send, resume, keyPage }: PracticeProps & {
  progress: PracticeProgress
  expectedIssues: number | null
  resume: () => void
  keyPage: () => void
}) {
  const [discard, ask] = useState(false)
  const stopped = run.phase === 'stopped'
  const until = stopped ? null : run.waits_until
  const pct = progressPercent(run, expectedIssues)
  const now = useClock((t) => t)
  const [first, setFirst] = useState<{ at: number; pct: number } | null>(null)
  if (stopped || until !== null) {
    if (first !== null) setFirst(null)
  } else if (first === null) {
    setFirst({ at: now, pct })
  }
  const rightStatus = until !== null
    ? waitCountdown(until, now)
    : first && now - first.at >= 15_000 && pct - first.pct >= 5 && pct < 95
      ? `About ${counted(Math.max(1, Math.round((((now - first.at) / (pct - first.pct)) * (100 - pct)) / 60_000)), 'minute')} left`
      : `${String(pct)}%`
  const doingCount = activeCount(run, expectedIssues)
  const action = run.phase === 'fetching' ? 'Fetching ' : run.phase === 'translating' ? 'Copying ' : ''
  const summary = fetchedSummary(run)
  return <>
    <h2 tabIndex={-1} aria-live="polite">{stopped ? 'Copy stopped' : until !== null ?
      <>Waiting for Linear until <When at={until} form="at" /></> : 'Copying from Linear'}</h2>
    {run.problem && <div className="practice-error" role="alert"><Words>{run.problem}</Words></div>}
    {until !== null ? (
      <section className="practice-hero practice-hero-waits" role="status" aria-label="Waiting for Linear">
        <div className="practice-hero-wait">
          <div className="practice-hero-clock">
            <strong className="practice-time"><When at={until} form="time" /></strong>
            <span className="practice-countdown">{rightStatus}</span>
          </div>
          <div>
            <h3>Resumes automatically where it stopped</h3>
            <p>Linear’s hourly allowance is used up. All your keys and tools share it. Nothing is wrong and nothing costs extra.</p>
          </div>
        </div>
        <div
          className="practice-progress practice-progress-wait"
          role="progressbar"
          aria-label="Copy progress"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className="practice-progress-fill" style={{ width: `${String(pct)}%` }} />
        </div>
        <p className="practice-hero-summary">{pct}% fetched{summary && ` · ${summary} saved so far.`}</p>
      </section>
    ) : stopped ? (
      <div className="practice-box">
        <p>Progress saved ({pct}%). Resume with the same teams.</p>
        <p>You can leave this page. After restarting, come back and choose Resume.</p>
      </div>
    ) : (
      <section className="practice-hero" role="status" aria-label="Progress">
        <div className="practice-hero-top">
          <span className="practice-hero-doing">
            <StatusMark kind="progress" size={20} silent />
            <strong>{run.doing && <Words>{action ? action + run.doing : typeName(run.doing)}</Words>}</strong>
            {doingCount && <span className="practice-hero-count">{doingCount}</span>}
          </span>
          <span className="practice-hero-right">{rightStatus}</span>
        </div>
        <div
          className="practice-progress"
          role="progressbar"
          aria-label="Copy progress"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className="practice-progress-fill" style={{ width: `${String(pct)}%` }} />
        </div>
        <p>Reading only. Nothing in Linear is changed, and every page is saved as it arrives.</p>
      </section>
    )}
    <ol className="practice-list">
      {run.steps.map(({ counts, done }, i) => {
        const isCurrent = !stopped && run.current === i
        const isWaiting = isCurrent && until !== null
        return (
          <li className="practice-line" key={i} data-now={isCurrent && !isWaiting ? true : undefined} data-waiting={isWaiting || undefined}>
            {isWaiting ? <Icon name="away" size={17} color="prog" /> : <StatusMark kind={done ? 'done' : isCurrent ? 'progress' : 'todo'} size={17} silent />}
            <div><strong>{stages[i]}</strong>
              <p>{Object.entries(counts).map(([name, n]) => name === 'bytes' ? sizeInWords(n) : n.toLocaleString('en') + ' ' + name).join(' · ')}</p>
            </div>
            <span>{done ? 'Done' : stopped ? 'Stopped' : isWaiting ? 'Waiting' : isCurrent ? 'Now' : i === stages.length - 1 ? 'Last' : 'Next'}</span>
          </li>
        )
      })}
    </ol>
    <ul className="practice-notes">
      <li>
        <Icon name="away" size={16} color="mut" />
        <span>
          {until !== null
            ? <><strong>Other tools connected to your Linear account</strong> share this same hourly allowance, so they may wait until <When at={until} form="time" /> too.</>
            : <><strong>If Linear’s hourly allowance is used up,</strong> this pauses and resumes automatically as soon as Linear allows more.</>}
        </span>
      </li>
      <li>
        <Icon name="folder" size={16} color="mut" />
        <span>
          <strong>You can leave this page or close Nonlinear.</strong> Every page is saved as it arrives. After restarting, come back and choose Resume.
        </span>
      </li>
    </ul>
    <Foot note="Stops within 2 seconds. Everything fetched so far stays.">
      {stopped ? <>
        <Button onPress={keyPage}>Linear key</Button>
        <Button off={off} isPending={pending} onPress={() => { ask(true) }}>Discard practice copy…</Button>
        <Button look="primary" off={off ?? (!saved ? 'Paste a Linear key first.' : undefined)} isPending={pending} onPress={resume}>Resume</Button>
      </> : <Button off={off} isPending={pending} onPress={() => { send('practice_stop') }}>Stop</Button>}
      <Button href={general}>Back to General</Button>
    </Foot>
    {stopped && discard && <Dialog isOpen title="Discard the unfinished copy?" onClose={() => { ask(false) }}
      actions={<>
        <Button autoFocus onPress={() => { ask(false) }}>Cancel</Button>
        <Button look="danger" off={off} onPress={() => { ask(false); send('practice_discard') }}>Discard copy</Button>
      </>}>
      <p>The unfinished copy moves to your Mac’s Trash. You’ll need to start over. Any completed copy stays in place.</p>
    </Dialog>}
  </>
}
