import { useLayoutEffect, useRef, useState } from 'react'
import { FromOutside, StatusMark } from '../../icons/marks.tsx'
import { When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Words } from '../../parts/long-words.tsx'
import { PageHead } from '../../parts/page-head.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Switch } from '../../parts/tick.tsx'
import type { PracticeProgress } from '../../wire/PracticeProgress.ts'
import type { PracticeTeam } from '../../wire/PracticeTeam.ts'
import { copyLater } from '../copying.ts'
import { Setting } from '../preferences/head.tsx'
import { AsNamed } from '../said/folder-name.tsx'
import { sizeInWords } from '../said/said.ts'
import { Teams, Who } from './choose.tsx'
import { Foot, general, Loss, practice, Problem, security, type PracticeProps } from './parts.tsx'

export function PracticeSetting(props: PracticeProps) {
  const { look, progress, pending, off, send } = props
  const [away, ask] = useState(false)
  const running = progress && progress.phase !== 'done'
  return <Setting name="Practice">
    <div className="practice-find" data-setting="practice">
      <strong>A window and database of its own</strong>
      <p>A copy from Linear. Nothing touches your real board or Linear.</p>
      <div className="practice-line">
        {look && <Open {...props} />}
        <Button href={practice}>{running ? 'See progress' : look ? 'See the report' : 'Fill it from Linear…'}</Button>
        {look && <Button look="quiet" off={off ?? (running ? 'Finish the copy first.' : undefined)}
          isPending={pending} onPress={() => { ask(true) }}>Throw it away…</Button>}
      </div>
      {look && <>
        <Switch label="Agents may work in it, too" isSelected={look.agents} off={off ?? (pending ? 'Wait for the answer.' : undefined)}
          onChange={(on) => { send({ practice_agents: on }) }} />
        <p className="prefs-hint">Off at first. Agents can only look. Their changes are lost when you fill Practice anew.</p>
      </>}
      {!away && <Problem error={props.error} />}
      {away && look && <Loss {...props} look={look} again={false} close={() => { ask(false) }}
        act={(forget) => { send({ away: forget }, () => { ask(false) }) }} />}
    </div>
  </Setting>
}

function Open({ look, pending, off, send }: PracticeProps) {
  return <Button look="primary" off={off ?? (look?.open ? 'Practice is open already. Use its window.' : undefined)}
    isPending={pending} onPress={() => { send('practice_open') }}>Open Practice</Button>
}

const steps = ['Linear key', 'Choose teams', 'Who is who', 'Copy and count', 'The report']

export function Practice(props: PracticeProps & { firstTeams?: PracticeTeam[]; question?: 'again' | 'away' }) {
  const { progress, saved, look, pending, off, send, error, report } = props
  const [teams, setTeams] = useState(props.firstTeams)
  const [keyPage, showKey] = useState(false)
  const [question, ask] = useState(props.question)
  const [replacement, replace] = useState<string[]>([])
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
    } else send({ practice_start: { teams: ids } }, started)
  }
  const resume = () => {
    if (progress) send({ practice_start: { teams: progress.teams } }, started)
  }
  const wrong = !saved && error?.theirs !== undefined
  const key = <>
    <h2 tabIndex={-1}>Connect to Linear, only to read</h2>
    <p>Make a personal key with Read permission only. Nonlinear only ever reads with it.</p>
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
        }}>Forget the key</Button>}
      </div>
      <Problem error={error} />
      <p>The key goes from the Mac’s own window to Keychain, the Mac’s safe for passwords. No page or agent sees it.</p>
      <p>Forgetting the key leaves Practice in place. The key stays in Linear until you remove it there.</p>
      <Button href={security} look="text">Remove it at Linear</Button>
    </section>
    <Foot>
      {look || stopped ? <Button onPress={() => { showKey(false) }}>Back</Button> : <Button href={general}>Cancel</Button>}
      <Button ref={next} look="primary" off={off} isDisabled={!saved} isPending={pending}
        onPress={() => {
          if (stopped) resume()
          else props.teams((list) => { setTeams(list); showKey(false) })
        }}>{stopped ? 'Go on' : 'Choose teams'}</Button>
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
          <p>Fills Practice with a copy from Linear. Nothing changes in Linear or on your real board.</p>
        </aside>
        <Scroller key={step} label={steps[step] ?? 'Practice'} className="practice-scroll" place={'practice-' + String(step)}>
          <div className="practice-stack" ref={page}>
            {step !== 0 && !question && <Problem error={error} />}
            {step === 0 && key}
            {step === 1 && teams && <Teams teams={teams} off={off} pending={pending} start={start} back={() => { setTeams(undefined); showKey(true) }} />}
            {step === 2 && choose && <Who {...props} choose={choose} />}
            {step === 3 && progress && <Running {...props} progress={progress} resume={resume} keyPage={() => { showKey(true) }} />}
            {step === 4 && look && <>
              <h2 tabIndex={-1}>Practice is filled from Linear</h2>
              <div className="practice-line">
                <Button off={off} onPress={() => {
                  if (saved && progress?.teams.length) start(progress.teams)
                  else showKey(true)
                }}>Run again…</Button>
                <Button off={off} onPress={() => { ask('away') }}>Throw it away…</Button>
                <Button look="text" onPress={() => { showKey(true) }}>Linear key</Button>
              </div>
              <p>Copied <When at={look.since} form="at" />. Agents in Practice can {look.agents ? 'work' : 'only look'}.</p>
              {report !== undefined && <section className="practice-box">
                <FromOutside />
                <Report text={report} />
              </section>}
              <Foot note="For Compare 20, open Practice and choose Practice in Preferences, General.">
                {report && <Button onPress={() => { copyLater('The report', Promise.resolve(report)) }}>Copy the report</Button>}
                <Open {...props} />
              </Foot>
            </>}
          </div>
        </Scroller>
      </div>
      {question && look && <Loss {...props} look={look} again={question === 'again'} close={() => { ask(undefined) }}
        act={(forget) => {
          if (question === 'away') send({ away: forget }, started)
          else send({ practice_start: { teams: replacement.length ? replacement : progress?.teams ?? [] } }, started)
        }} />}
    </div>
  )
}

const stages = ['Teams, projects, labels and people', 'Issues and ties between them', 'Comments and history',
  'Files and turning into Nonlinear issues', 'Count both sides anew']

function Running({ progress: run, saved, pending, off, send, resume, keyPage }: PracticeProps & {
  progress: PracticeProgress; resume: () => void; keyPage: () => void
}) {
  const stopped = run.phase === 'stopped'
  const until = stopped ? null : run.waits_until
  return <>
    <h2 tabIndex={-1} aria-live="polite">{stopped ? 'Practice stopped' : until !== null ?
      <>Waiting for Linear until <When at={until} form="at" /></> : 'Filling Practice from Linear'}</h2>
    {run.problem && <div className="practice-error" role="alert"><Words>{run.problem}</Words></div>}
    <div className="practice-box">
      {until !== null ? <>
        <strong className="practice-time"><When at={until} form="time" /></strong>
        <p>All your keys and tools share Linear’s allowance. The copy goes on by itself when Linear allows more.</p>
      </> : stopped ? <p>What arrived is saved. Go on with the same teams.</p> :
        <strong role="status">{run.phase === 'fetching' && 'Fetching '}{run.doing && <Words>{run.doing}</Words>}</strong>}
      {run.phase === 'fetching' && <p>After the records arrive, check who is who and what the statuses mean.</p>}
      <p>You can leave this page. After a restart, come back here and press Go on.</p>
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
        <Button look="primary" off={off ?? (!saved ? 'Paste a Linear key first.' : undefined)} isPending={pending} onPress={resume}>Go on</Button>
      </> : <Button off={off} isPending={pending} onPress={() => { send('practice_stop') }}>Stop</Button>}
      <Button href={general}>Back to General</Button>
    </Foot>
  </>
}

// The server sends one document. Only its fixed count table is a table here.
// Names in the notes below it stay text, even if they look like links or headings.
function Report({ text }: { text: string }) {
  const blocks = text.split('\n\n')
  const head = '| Records | Linear | Fetched | Here | Kept only |'
  const table = blocks[2]?.split('\n')
  if (blocks[0] !== '# Practice copy' || table?.[0] !== head) return <div className="practice-text"><Words>{text}</Words></div>
  const cells = (row: string) => row.slice(1, -1).split('|').map((cell) => cell.trim())
  return <>
    <strong><Words>{blocks[1] ?? ''}</Words></strong>
    <table className="practice-report">
      <thead><tr>{cells(head).map((word) => <th scope="col" key={word}>{word}</th>)}</tr></thead>
      <tbody>{table.slice(2).map((row, i) => (
        <tr key={i}>{cells(row).map((word, j) => <td key={j}><Words>{word}</Words></td>)}</tr>
      ))}</tbody>
    </table>
    <div className="practice-text"><Words>{blocks.slice(3).join('\n\n')}</Words></div>
  </>
}
