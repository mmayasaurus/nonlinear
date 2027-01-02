import { useEffect, useRef, useState } from 'react'
import { Tooltip, TooltipTrigger } from 'react-aria-components/Tooltip'
import { Icon } from '../../icons/icon.tsx'
import { StatusMark } from '../../icons/marks.tsx'
import { useClock, When } from '../../parts/ago.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Empty } from '../../parts/empty.tsx'
import { letGoOfNo, OUTPUT_COMMENT, textOf } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { Segments } from '../../parts/segments.tsx'
import { formatDuration } from '../../parts/side-tabs/running.ts'
import { toast } from '../../parts/toast.tsx'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import { useAnswer, useDrafts, useNotNow, useSend, useStore } from '../../store/hooks.tsx'
import type { CodeRun } from '../../wire/CodeRun.ts'
import type { CodeRunKind } from '../../wire/CodeRunKind.ts'
import type { CodeRunLast } from '../../wire/CodeRunLast.ts'
import type { CodeRuns } from '../../wire/CodeRuns.ts'
import type { CodeRunText } from '../../wire/CodeRunText.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import { placeInWords } from '../issue/gone.ts'
import { AsNamed, FolderPath } from '../said/folder-name.tsx'
import { useKept } from '../shell/around.ts'
import { StopMark } from '../crew/stop-mark.tsx'
import './runs.css'

// Run and Test below the files. A command is written and started in the Mac's own question alone:
// the buttons here only ask for that question. What a program prints is drawn as plain text.

const closePanel = 'Close panel and keep the app or tests running'
const names: Record<CodeRunKind, string> = { run: 'App', test: 'Tests' }

/** In words, because a color says nothing to some people. */
export function stateOf(run: CodeRun): string {
  if (run.state === 'running') return run.stopping ? 'Stopping…' : 'Running'
  if (run.state === 'stopped') return 'Stopped'
  // An app that ends without an error hasn't passed anything.
  if (run.state === 'passed') return run.kind === 'test' ? 'Passed' : 'Finished'
  return run.code === null ? 'Failed' : `Failed with code ${String(run.code)}`
}

const spokenOf = (kind: CodeRunKind, last: CodeRun | null) => (last ? `${names[kind]}, ${stateOf(last)}` : names[kind])

function Mark({ run, silent = false }: { run: CodeRun; silent?: boolean }) {
  const mark = run.state === 'running' ? <StatusMark kind="progress" size={14} silent />
    : run.state === 'passed' ? <StatusMark kind="done" size={14} silent />
    : run.state === 'failed' ? <StatusMark kind="stuck" size={14} silent />
    : <Icon name="blocked" size={14} color="mut" />
  return <span className="run-mark">{mark}{!silent && <span className="unseen">{stateOf(run)}</span>}</span>
}

export interface RunPanelProps {
  runs: CodeRuns
  kind: CodeRunKind
  onKind: (kind: CodeRunKind) => void
  folder: string
  text: CodeRunText | undefined
  /** Why something here didn't work. */
  problem: string | undefined
  off: string | undefined
  /** The Mac's question is open. */
  isAsking: boolean
  onAsk: (write: boolean) => void
  onStop: (run: CodeRun) => void
  onSend: (run: CodeRun) => void
  onClose: () => void
  /** What has the focus after the panel closes: the button that opens it again. */
  returnTo?: ReturnTo
}

/** What the panel shows, whoever gives it. */
export function RunPanel({ runs, kind, onKind, folder, text, problem, off, isAsking, onAsk, onStop, onSend, onClose, returnTo }: RunPanelProps) {
  const box = useGoesAway<HTMLElement>(returnTo)
  const slot = runs[kind]
  const run = slot.last
  const isRunning = run?.state === 'running'
  const now = useClock((ms) => Math.floor(ms / 1000) * 1000)
  const output = useRef<HTMLPreElement>(null)
  // It follows the last line, unless somebody has scrolled up to read.
  const follows = useRef(true)
  useEffect(() => {
    const box = output.current
    if (box && follows.current) box.scrollTop = box.scrollHeight
  }, [text?.words])
  const start = kind === 'test' ? 'Run tests' : 'Run app'
  return (
    <section ref={box} className="run-panel" aria-label="Run and test">
      <div className="run-head">
        <Segments label="App or tests" value={kind} onChange={onKind} choices={(['run', 'test'] as const).map((id) => {
          const last = runs[id].last
          return { id, name: names[id], spoken: spokenOf(id, last), icon: last ? <Mark run={last} silent /> : id === 'run' ? 'play' as const : 'proof' as const }
        })} />
        <div className="code-folder"><FolderPath>{folder}</FolderPath></div>
        <span className="run-acts">
          {slot.command !== null && !isRunning && <Button size="snug" look="quiet" off={off ?? runs.why_not ?? undefined} isDisabled={isAsking} onPress={() => { onAsk(true) }}>Change command…</Button>}
          {isRunning
            ? <Button size="snug" icon={<StopMark size={10} />} off={off} isPending={run.stopping} onPress={() => { onStop(run) }}>Stop</Button>
            : slot.command !== null && <Button size="snug" icon="play" off={off ?? runs.why_not ?? undefined} isPending={isAsking} onPress={() => { onAsk(false) }}>{run ? 'Run again…' : `${start}…`}</Button>}
          <TooltipTrigger delay={250} closeDelay={0}>
            <IconButton icon="close" label={closePanel} size={28} onPress={onClose} />
            <Tooltip className="off-why" placement="top" offset={7}>{closePanel}</Tooltip>
          </TooltipTrigger>
        </span>
      </div>
      {problem !== undefined && <p className="code-message" role="alert">{problem}</p>}
      {runs.elsewhere.length > 0 && (
        <ul className="run-others" aria-label="Other running commands">
          {runs.elsewhere.map((other) => (
            <li key={other.id}>
              <Mark run={other} />
              <span><code><AsNamed>{other.command}</AsNamed></code> is running for {other.issue}.</span>
              <Button size="small" look="plain" off={off} isPending={other.stopping} label={`Stop ${names[other.kind].toLowerCase()} for ${other.issue}`} onPress={() => { onStop(other) }}>Stop</Button>
            </li>
          ))}
        </ul>
      )}
      {run ? <>
        <p className="run-state">
          <Mark run={run} silent />
          {/* Without the time beside it, or VoiceOver would say it each second. */}
          <strong role="status">{stateOf(run)}</strong>
          <code><AsNamed>{run.command}</AsNamed></code>
          <small>{run.ended === null
            ? <>Started <When at={run.since} form="time" />, {formatDuration(now - run.since)}</>
            : <>Ended <When at={run.ended} form="time" />, after {formatDuration(run.ended - run.since)}</>}</small>
        </p>
        {run.folder_gone && <p className="code-message">Nonlinear stopped the command because it could no longer access the original work folder.</p>}
        {run.left.length > 0 && <p className="code-message" role="alert">Nonlinear couldn’t stop everything this command started. Still running: <AsNamed>{run.left.join(', ')}</AsNamed>. Stop {run.left.length === 1 ? 'it' : 'them'} in Activity Monitor.</p>}
        {run.left_unknown && <p className="code-message" role="alert">Nonlinear couldn’t confirm that all processes started by this command have stopped. Stop any remaining processes in Activity Monitor.</p>}
        {run.port_taken && <p className="code-message">{runs.elsewhere.length > 0
          ? 'This port is already in use, possibly by another command. Stop that command or choose a different port here.'
          : 'Another program is using this port. Stop that program or choose a different port in this command.'}</p>}
        {text?.cut && <p className="code-message">Only the newest output is kept.</p>}
        <pre className="run-output" ref={output} role="region" aria-label="Output from the command" tabIndex={0}
          onScroll={({ currentTarget: box }) => { follows.current = box.scrollHeight - box.scrollTop - box.clientHeight < 24 }}>
          {text?.words ? text.words : isRunning ? 'No output yet.' : 'No output.'}
        </pre>
      </> : (
        <Empty icon={kind === 'test' ? 'proof' : 'play'} title={kind === 'test' ? 'No tests run yet' : 'The app isn’t running'}
          actions={slot.command === null && <Button look="primary" off={off ?? runs.why_not ?? undefined} isPending={isAsking} onPress={() => { onAsk(true) }}>{kind === 'test' ? 'Set test command…' : 'Set app command…'}</Button>}>
          {slot.command !== null ? <>The command is <code><AsNamed>{slot.command}</AsNamed></code></>
            : slot.found[0] ? <>Based on {slot.found[0].from}, Nonlinear suggests <code><AsNamed>{slot.found[0].command}</AsNamed></code>. You’ll confirm the command before it runs.</>
            : 'You’ll enter a command and review it before it runs.'}
        </Empty>
      )}
      <p className="run-foot">
        <span>Programs you run here can do anything you can on this Mac. Nonlinear stops them when you close its last window or quit.</span>
        {run && <Button size="small" look="plain" off={off} onPress={() => { onSend(run) }}>Send output to issue…</Button>}
      </p>
    </section>
  )
}

/** Shows the last lines before they go anywhere. Exactly these are sent. */
export function SendOutput({ issue, claimed, shown, say, onSay, off, isSending, problem, onSend, onClose }: {
  issue: string
  /** Who works on the issue now. */
  claimed: string | undefined
  shown: CodeRunLast | undefined
  say: string
  onSay: (say: string) => void
  off: string | undefined
  isSending: boolean
  problem: string | undefined
  onSend: () => void
  onClose: () => void
}) {
  return (
    <Dialog isOpen stays onClose={onClose} title={`Send output to ${issue}`} width={620}
      sub={claimed
        ? <><AsNamed>{claimed}</AsNamed> has claimed this issue. Anyone with access to the issue can read your comment and the attached output.</>
        : 'This issue is unclaimed. Anyone with access to it can read your comment and the attached output.'}
      actions={<>
        <Button onPress={onClose}>Cancel</Button>
        <Button look="primary" off={off} isDisabled={!shown || say.trim() === ''} isPending={isSending} onPress={onSend}>Send</Button>
      </>}>
      <div className="run-send">
        <Field label="Comment" lines={2} value={say} onChange={onSay} />
        <h3>Command and last 200 lines</h3>
        <pre className="run-output" role="region" aria-label="What will be sent" tabIndex={0}>{shown?.words ?? 'Reading the output…'}</pre>
        {shown && <small>Before sending, check the command and output for passwords. Both will be attached as {shown.file}.</small>}
        {problem !== undefined && <p role="alert">{problem}</p>}
      </div>
    </Dialog>
  )
}

const ASK = 'Can you check the output and tell me what went wrong?'
/** How often the output is read while something runs, in milliseconds. */
const EVERY = 1000

/** Only a run leads to the comment on its output, and none outlives the app. */
export function KeptOutputComment({ id, drop, isGone = true }: { id: string; drop: (name: string) => void; isGone?: boolean }) {
  return <YouWereWriting {...useDrafts(id)} drop={drop} gone={(name) => (isGone && name === OUTPUT_COMMENT ? placeInWords(name) : null)} />
}

/** Both in one work folder, with what the store has. Nothing at all in an app without the pane. */
export function useRuns({ id, folder, path, issue, drop }: { id: string; folder: string; path: string; issue: Pick<IssueView, 'claim'> | undefined; drop: (name: string) => void }) {
  const store = useStore()
  const off = useNotNow()
  const look = { window: { code_runs: { id, folder } } } as const
  const { answer: runs, problem: unseen } = useAnswer(look, { parts: ['running'] })
  const [open, show] = useKept<CodeRunKind | undefined>('code-runs', undefined)
  const asking = useSend()
  const stopping = useSend()
  const sending = useSend()
  const writing = useDrafts(id)
  const say = textOf(writing, OUTPUT_COMMENT, ASK)
  // Each opening is another one. An answer to one that was closed, or came before this one, is late.
  const [send, setSend] = useState<{ run: string; shown?: CodeRunLast; problem?: string }>()
  // The comment belongs to the issue, its output to one run. Beside other runs it would have no field.
  const [outputOf, setOutputOf] = useKept<string | undefined>('code-output-of', undefined)
  const buttons = useRef<Partial<Record<CodeRunKind, HTMLButtonElement | null>>>({})
  const run = open && runs?.[open].last
  const what = run ? { window: { code_run_text: { run: run.id } } } as const : undefined
  const { answer: text, problem: unread } = useAnswer(what, { parts: ['running'] })
  const live = run?.state === 'running'
  const number = run?.id
  useEffect(() => {
    if (number === undefined || !live) return
    let next: ReturnType<typeof setTimeout> | undefined
    let closed = false
    const again = () => { if (!closed) next = setTimeout(read, EVERY) }
    const read = () => {
      if (document.hidden) {
        again()
        return
      }
      // The store says it beside the output if this fails.
      store.askAgain({ window: { code_run_text: { run: number } } }).then(again, again)
    }
    next = setTimeout(read, EVERY)
    return () => { closed = true; clearTimeout(next) }
  }, [store, number, live])
  const kept = <KeptOutputComment {...{ id, drop }} isGone={!!runs && !send && (outputOf === undefined || ![runs.run.last?.id, runs.test.last?.id].includes(outputOf))} />
  if (!runs?.offered) return { buttons: null, panel: null, kept }
  return {
    buttons: (['run', 'test'] as const).map((kind) => {
      const last = runs[kind].last
      return (
        <Button key={kind} ref={(button) => { buttons.current[kind] = button }} size="snug" icon={last ? <Mark run={last} silent /> : kind === 'run' ? 'play' : 'proof'} aria-expanded={open === kind}
          label={spokenOf(kind, last)} onPress={() => { show(open === kind ? undefined : kind) }}>
          {names[kind]}{last && <span className="run-word">{stateOf(last)}</span>}
        </Button>
      )
    }),
    kept,
    panel: open && <>
      <RunPanel {...{ runs, text, off }} kind={open} onKind={show} folder={path}
        problem={asking.refused ?? stopping.refused ?? runs.why_not ?? unseen ?? unread}
        isAsking={asking.isSaving}
        onAsk={(write) => { asking.send({ window: { code_run_pane: { id, folder, kind: open, write } } }) }}
        onStop={(one) => { stopping.send({ window: { code_run_stop: { run: one.id } } }) }}
        onSend={(one) => {
          const asked = { run: one.id }
          const answered = (more: { shown: CodeRunLast } | { problem: string }) => { setSend((now) => now === asked ? { ...asked, ...more } : now) }
          letGoOfNo(sending)
          setSend(asked)
          setOutputOf(one.id)
          store.call({ window: { code_run_last: { run: one.id } } }).then(
            (shown) => { answered({ shown }) },
            (why: unknown) => { answered({ problem: why instanceof Error ? why.message : String(why) }) },
          )
        }}
        onClose={() => { show(undefined) }} returnTo={() => buttons.current[open]} />
      {send && <SendOutput issue={id} claimed={issue?.claim?.crew} {...{ say, off }} shown={send.shown} onSay={(text) => { writing.write(OUTPUT_COMMENT, text) }}
        isSending={sending.isSaving} problem={send.problem ?? sending.refused}
        onClose={() => { setSend(undefined) }}
        onSend={() => {
          if (!send.shown) return
          sending.send({ window: { code_run_send: { id, run: send.run, shown: send.shown.shown, say } } }, () => {
            setSend((now) => now === send ? undefined : now)
            writing.putAway(OUTPUT_COMMENT, say)
            toast({ text: `Output sent to ${id}` })
          })
        }} />}
    </>,
  }
}
