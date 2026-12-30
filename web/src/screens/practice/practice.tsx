import { useLayoutEffect, useRef, useState } from 'react'
import { FromOutside, StatusMark } from '../../icons/marks.tsx'
import { When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Words } from '../../parts/long-words.tsx'
import { PageHead } from '../../parts/page-head.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Switch } from '../../parts/tick.tsx'
import type { PracticeProgress } from '../../wire/PracticeProgress.ts'
import type { PracticeTeam } from '../../wire/PracticeTeam.ts'
import { Setting } from '../preferences/head.tsx'
import { AsNamed } from '../said/folder-name.tsx'
import { sizeInWords } from '../said/said.ts'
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

export function Practice(props: PracticeProps & { firstTeams?: PracticeTeam[]; question?: 'again' | 'away' }) {
  const { progress, saved, look, pending, off, send, error, report } = props
  const [teams, setTeams] = useState(props.firstTeams)
  const [keyPage, showKey] = useState(false)
  const [question, ask] = useState(props.question)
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
    ask(undefined)
  }
  const start = (ids: string[]) => {
    if (look) {
      replace(ids)
      ask('again')
    } else send({ practice_start: { teams: ids, since: null } }, started)
  }
  const resume = () => {
    if (progress) send({ practice_start: { teams: progress.teams, since: look?.since ?? null } }, started)
  }
  const wrong = !saved && error?.theirs !== undefined
  const key = <>
    <h2 tabIndex={-1}>Connect to Linear with read-only access</h2>
    <p>Create a personal key with Read permission only. Nonlinear only reads data with this key. It doesn’t check for extra permissions.</p>
    <section className="practice-box">
      <div className="practice-line">
        <h3>How to make a read-only key</h3>
        <Button href={security} icon="link">Open Linear’s Security &amp; Access</Button>
      </div>
      <ol>
        <li>In Linear, open Settings, then Account, then Security &amp; Access.</li>
        <li>Under personal keys, press New key and give it a name.</li>
        <li>Choose Read only and pick the teams it may see.</li>
        <li>Copy the whole key. Press Paste the key… below and paste it in the Mac’s own window.</li>
      </ol>
      <p>Don’t see personal keys? Whoever runs your workspace can allow them.</p>
    </section>
    <section className="practice-box">
      <h3>Your Linear key</h3>
      {saved ? <div><FromOutside /> <AsNamed>{saved.whose}</AsNamed> · <AsNamed>{saved.workspace}</AsNamed></div>
        : <p>{wrong ? 'Not accepted.' : 'No key saved yet.'}</p>}
      <div className="practice-line">
        <Button ref={paste} off={off} isPending={pending} onPress={() => { send('ask_linear_key', (cancelled) => {
          setFocus({ target: cancelled ? 'paste' : 'next' })
        }) }}>{saved || wrong ? 'Paste another key…' : 'Paste the key…'}</Button>
        {saved && <Button look="quiet" off={off} isPending={pending} onPress={() => {
          send('forget_linear_key', () => { setFocus({ target: 'paste' }) })
        }}>Forget key on this Mac</Button>}
      </div>
      <Problem error={error} />
      <p>Enter the key in the Mac dialog. It goes directly to Keychain, your Mac’s password store. No page or agent sees it.</p>
      <p>Forgetting the key keeps the practice copy. Remove the key in Linear to revoke it there.</p>
      <Button href={security} look="text">Remove key in Linear</Button>
    </section>
    <Foot>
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
              <StatusMark kind={i === step ? 'progress' : i < step && !(i === 2 && progress?.phase === 'fetching') ? 'done' : 'todo'} silent size={16} />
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
            {step === 3 && progress && <Running {...props} progress={progress} resume={resume} keyPage={() => { showKey(true) }} />}
            {step === 4 && look && <>
              <h2 tabIndex={-1}>Copied from Linear</h2>
              {look.teams.length > 0 && <p><TeamNames teams={look.teams} /></p>}
              <div className="practice-line">
                <Button off={off} onPress={() => {
                  if (saved && previousTeams.length) start(previousTeams)
                  else showKey(true)
                }}>Run again…</Button>
                <Button off={off} onPress={() => { ask('away') }}>Discard practice copy…</Button>
                <Button look="text" onPress={() => { showKey(true) }}>Linear key</Button>
              </div>
              <p>Copied <When at={look.since} form="at" />. Linear and your real board weren’t changed. Agents in Practice can {look.agents ? 'work' : 'only look'}.</p>
              {report && <Report report={report} />}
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
      {question && look && <Loss {...props} look={look} again={question === 'again'} close={() => { ask(undefined) }}
        act={(forget) => {
          if (question === 'away') send({ away: forget, since: look.since }, started)
          else send({ practice_start: { teams: replacement.length ? replacement : previousTeams, since: look.since } }, started)
        }} />}
    </div>
  )
}

const stages = ['Teams, projects, labels and people', 'Issues and issue links', 'Comments and history',
  'Files and turning into Nonlinear issues', 'Recount both copies']

function Running({ progress: run, saved, pending, off, send, resume, keyPage }: PracticeProps & {
  progress: PracticeProgress; resume: () => void; keyPage: () => void
}) {
  const [discard, ask] = useState(false)
  const stopped = run.phase === 'stopped'
  const until = stopped ? null : run.waits_until
  return <>
    <h2 tabIndex={-1} aria-live="polite">{stopped ? 'Copy stopped' : until !== null ?
      <>Waiting for Linear until <When at={until} form="at" /></> : 'Copying from Linear'}</h2>
    {run.problem && <div className="practice-error" role="alert"><Words>{run.problem}</Words></div>}
    <div className="practice-box">
      {until !== null ? <>
        <strong className="practice-time"><When at={until} form="time" /></strong>
        <p>All your keys and tools share Linear’s limit. Copying resumes automatically when Linear allows more requests.</p>
      </> : stopped ? <p>Progress saved. Resume with the same teams.</p> :
        <strong role="status">{run.phase === 'fetching' && 'Fetching '}{run.doing && <Words>{run.doing}</Words>}</strong>}
      {run.phase === 'fetching' && <p>After copying, check the matches for people and statuses.</p>}
      <p>You can leave this page. After restarting, come back and choose Resume.</p>
    </div>
    <ol className="practice-list">
      {run.steps.map(({ counts, done }, i) => (
        <li className="practice-line" key={i}>
          <StatusMark kind={done ? 'done' : run.current === i ? 'progress' : 'todo'} size={17} silent />
          <div><strong>{stages[i]}</strong>
            <p>{Object.entries(counts).map(([name, n]) => name === 'bytes' ? sizeInWords(n) : n.toLocaleString('en') + ' ' + name).join(' · ')}</p>
          </div>
          <span>{done ? 'Done' : stopped ? 'Stopped' : run.current === i ? until !== null ? 'Waiting' : 'Now' : 'Next'}</span>
        </li>
      ))}
    </ol>
    <Foot note="Each page is saved as it arrives.">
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
