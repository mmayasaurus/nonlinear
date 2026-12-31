import { useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { useClock, When } from '../ago.tsx'
import { Button, MayBeOff } from '../button.tsx'
import { Empty } from '../empty.tsx'
import { Words } from '../long-words.tsx'
import { StopMark } from '../../screens/crew/stop-mark.tsx'
import {
  formatDuration,
  isRunningActive,
  partitionRunning,
  stripControlChars,
  type Running,
  type RunningDetail,
  type RunningNow,
  type RunningSource,
} from './running.ts'

// Helpers and background commands view (WatchSide.png, WatchHelper, WatchCommand.png).
// Reused both inside the "Background tasks" sidebar tab and embedded in an agent's "Overview" tab.

const STATE_LABEL: Record<Running['state'], string> = {
  works: 'Working',
  asks_you: 'Waiting for your yes',
  done: 'Done',
  failed: 'Failed',
  stopped: 'Stopped',
}

function sourceNote(by: Running['by']): string {
  if (by === 'program') return 'Reported by the agent’s program.'
  if (by === 'process') return 'Tracked from the running process.'
  if (by === 'nonlinear') return 'Started through Nonlinear.'
  return 'Tracked from the helper hook.'
}

function HelperMark({ state }: { state: Running['state'] }) {
  if (state === 'works') return <StatusMark kind="progress" size={15} silent />
  if (state === 'asks_you') return <Icon name="waiting" size={15} color="ask" />
  if (state === 'done') return <StatusMark kind="done" size={15} silent />
  if (state === 'failed') return <StatusMark kind="stuck" size={15} silent />
  return <Icon name="blocked" size={15} color="mut" />
}

export interface TasksListProps {
  data: RunningNow
  details?: Readonly<Record<string, RunningDetail>> | undefined
  openedIds?: ReadonlySet<string> | undefined
  onSelect: (id: string) => void
}

/** Grouped list of Helpers, In the background, and folded "N finished" (WatchSide.png). */
export function TasksSummary({ data, details, openedIds, onSelect }: TasksListProps) {
  const nowSec = useClock((ms) => Math.floor(ms / 1000))
  const [showFinished, setShowFinished] = useState(false)

  if (data.tells === 'nothing') {
    return (
      <p className="stasks-quiet">This program doesn’t report its helpers.</p>
    )
  }

  const { helpers, commands, finished } = partitionRunning(data.lines, nowSec, details, openedIds)

  if (helpers.length === 0 && commands.length === 0 && finished.length === 0) {
    return (
      <Empty icon="terminal" title="No background tasks">
        Helpers and commands started by this agent will appear here while they run.
      </Empty>
    )
  }

  const finishedHelpers = finished.filter((item) => item.kind !== 'command').length
  const finishedCommands = finished.filter((item) => item.kind === 'command').length
  const finishedParts = [
    finishedHelpers > 0 ? `${String(finishedHelpers)} ${finishedHelpers === 1 ? 'helper' : 'helpers'}` : '',
    finishedCommands > 0 ? `${String(finishedCommands)} ${finishedCommands === 1 ? 'command' : 'commands'}` : '',
  ].filter(Boolean).join(', ')

  return (
    <div className="stasks-groups">
      {helpers.length > 0 && (
        <section className="stasks-section" aria-label="Helpers">
          <h3 className="stasks-heading">
            <span>Helpers</span>
            <span className="stasks-count">{helpers.length}</span>
          </h3>
          <ul className="stasks-card">
            {helpers.map((item) => (
              <HelperRow key={item.id} item={item} nowSec={nowSec} onSelect={onSelect} />
            ))}
          </ul>
        </section>
      )}
      {commands.length > 0 && (
        <section className="stasks-section" aria-label="In the background">
          <h3 className="stasks-heading">
            <span>In the background</span>
            <span className="stasks-count">{commands.length}</span>
          </h3>
          <ul className="stasks-card">
            {commands.map((item) => (
              <CommandRow key={item.id} item={item} nowSec={nowSec} onSelect={onSelect} />
            ))}
          </ul>
        </section>
      )}
      {finished.length > 0 && (
        <div className="stasks-finished">
          <MayBeOff
            className="stasks-fold"
            again
            aria-expanded={showFinished}
            onPress={() => { setShowFinished((open) => !open) }}
          >
            <Icon name="chevron" size={13} color="mut" />
            <strong>{`${String(finished.length)} finished`}</strong>
            {finishedParts !== '' && <span className="stasks-fold-sub"><Words>{finishedParts}</Words></span>}
          </MayBeOff>
          {showFinished && (
            <ul className="stasks-card stasks-card-nested">
              {finished.map((item) =>
                item.kind === 'command'
                  ? <CommandRow key={item.id} item={item} nowSec={nowSec} onSelect={onSelect} />
                  : <HelperRow key={item.id} item={item} nowSec={nowSec} onSelect={onSelect} />,
              )}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

function HelperRow({ item, nowSec, onSelect }: { item: Running; nowSec: number; onSelect: (id: string) => void }) {
  const isWaiting = item.state === 'asks_you'
  const elapsed = formatDuration(nowSec - item.since)
  const lastLine = item.last ? stripControlChars(item.last) : null
  return (
    <li className="stasks-item" data-waiting={isWaiting || undefined}>
      <MayBeOff className="stasks-row" onPress={() => { onSelect(item.id) }}>
        <span className="stasks-lead"><HelperMark state={item.state} /></span>
        <span className="stasks-main">
          <span className="stasks-what"><Words>{item.what}</Words></span>
          <span className="stasks-meta">
            {item.model && <><span><Words>{item.model}</Words></span><span>·</span></>}
            <span data-loud={isWaiting || undefined}>{STATE_LABEL[item.state]}</span>
            <span>·</span>
            <span className="stasks-num">{elapsed}</span>
          </span>
          {lastLine && <span className="stasks-last"><Words>{lastLine}</Words></span>}
        </span>
        <span className="stasks-go" aria-hidden="true"><Icon name="chevron" size={13} color="mut" /></span>
      </MayBeOff>
    </li>
  )
}

function CommandRow({ item, nowSec, onSelect }: { item: Running; nowSec: number; onSelect: (id: string) => void }) {
  const elapsed = formatDuration(nowSec - item.since)
  const isServer = item.port !== null && isRunningActive(item)
  const lastLine = item.last ? stripControlChars(item.last) : null
  return (
    <li className="stasks-item">
      <MayBeOff className="stasks-row" onPress={() => { onSelect(item.id) }}>
        <span className="stasks-lead">
          {isServer
            ? <span className="stasks-dot" role="img" aria-label="Running server" />
            : <Icon name="terminal" size={15} color={isRunningActive(item) ? 'rev' : 'mut'} />}
        </span>
        <span className="stasks-main">
          <span className="stasks-cmd-head">
            <code className="stasks-cmd"><Words>{item.what}</Words></code>
            <span className="stasks-num">{elapsed}</span>
          </span>
          {lastLine ? (
            <code className="stasks-last-cmd"><Words>{lastLine}</Words></code>
          ) : (
            <span className="stasks-meta">{STATE_LABEL[item.state]}</span>
          )}
        </span>
        <span className="stasks-go" aria-hidden="true"><Icon name="chevron" size={13} color="mut" /></span>
      </MayBeOff>
    </li>
  )
}

export interface TasksViewProps {
  source: RunningSource
  agentName: string
  selectedId?: string | undefined
  onSelectId?: ((id: string | undefined) => void) | undefined
}

/** Full "Background tasks" sidebar tab: list view + read-only detail view for helpers and commands
    (WatchHelper & WatchCommand.png). Nothing inside uses a live region so it never interrupts the talk. */
export function TasksView({ source, agentName, selectedId, onSelectId }: TasksViewProps) {
  const [localSelected, setLocalSelected] = useState<string | undefined>(selectedId)
  const [openedIds, setOpenedIds] = useState<ReadonlySet<string>>(() => new Set())
  const currentId = onSelectId ? selectedId : localSelected
  const setCurrent = (id: string | undefined) => {
    if (id !== undefined) {
      setOpenedIds((prev) => {
        if (prev.has(id)) return prev
        const next = new Set(prev)
        next.add(id)
        return next
      })
    }
    if (onSelectId) onSelectId(id)
    else setLocalSelected(id)
  }

  if (!source.supported || !source.data) {
    return (
      <div className="stasks-pane">
        <Empty icon="terminal" title="Background tasks aren’t available yet">
          This server doesn’t report helpers or background commands yet.
        </Empty>
      </div>
    )
  }

  const chosen = currentId ? source.data.lines.find((line) => line.id === currentId) : undefined
  if (chosen) {
    return (
      <TaskDetail
        item={chosen}
        detail={source.details?.[chosen.id]}
        agentName={agentName}
        onBack={() => { setCurrent(undefined) }}
        onStop={source.onStop}
        onAskAgentToStop={source.onAskAgentToStop}
      />
    )
  }

  return (
    <div className="stasks-pane">
      <TasksSummary
        data={source.data}
        details={source.details}
        openedIds={openedIds}
        onSelect={setCurrent}
      />
    </div>
  )
}

interface TaskDetailProps {
  item: Running
  detail?: RunningDetail | undefined
  agentName: string
  onBack: () => void
  onStop?: ((item: Running) => void) | undefined
  onAskAgentToStop?: ((item: Running) => void) | undefined
}

function TaskDetail({ item, detail, agentName, onBack, onStop, onAskAgentToStop }: TaskDetailProps) {
  const nowSec = useClock((ms) => Math.floor(ms / 1000))
  const [confirmServer, setConfirmServer] = useState(item.port !== null && detail?.usedBy !== undefined)
  const isCommand = item.kind === 'command'
  const active = isRunningActive(item)
  const elapsed = formatDuration(nowSec - item.since)
  const plainOutput = stripControlChars(detail?.output ?? item.last ?? '')

  const stopControl = () => {
    if (!active) return null
    if (item.stops === 'here') {
      return (
        <Button
          size="snug"
          look="secondary"
          icon={<StopMark size={10} />}
          onPress={() => {
            if (item.port !== null && !confirmServer) {
              setConfirmServer(true)
            } else {
              onStop?.(item)
            }
          }}
        >
          Stop
        </Button>
      )
    }
    if (item.stops === 'ask_the_agent') {
      return (
        <Button
          size="snug"
          look="secondary"
          onPress={() => { onAskAgentToStop?.(item) }}
        >
          <Words>{`Ask ${agentName} to stop it`}</Words>
        </Button>
      )
    }
    return <span className="stasks-stop-why"><Words>{item.stops.no.why}</Words></span>
  }

  return (
    <div className="stasks-detail">
      <div className="stasks-detail-bar">
        <Button look="plain" size="snug" onPress={onBack}>
          <span className="stasks-back-arrow"><Icon name="chevron" size={13} /></span>
          Back to tasks
        </Button>
        <span className="stasks-spacer" />
        {stopControl()}
      </div>

      <div className="stasks-ident">
        <div className="stasks-ident-title">
          {isCommand ? (
            item.port !== null && active
              ? <span className="stasks-dot" role="img" aria-label="Running" />
              : <Icon name="terminal" size={16} color={active ? 'rev' : 'mut'} />
          ) : (
            <HelperMark state={item.state} />
          )}
          <h2 className={isCommand ? 'stasks-ident-cmd' : undefined}><Words>{item.what}</Words></h2>
        </div>
        <p className="stasks-ident-meta">
          {active ? (isCommand ? `Running for ${elapsed}` : `${STATE_LABEL[item.state]} · ${elapsed}`) : `${STATE_LABEL[item.state]} · ${elapsed}`}
          {item.model && <> · <Words>{item.model}</Words></>}
          {' · '}Started <When at={item.since} form="time" />
        </p>
        <p className="stasks-ident-meta">
          {item.under && <>In <Words>{item.under}</Words>{item.port !== null ? ` · Listening on localhost:${String(item.port)}` : ''}</>}
          {!item.under && (item.port !== null ? `Listening on localhost:${String(item.port)}` : sourceNote(item.by))}
        </p>
      </div>

      {detail?.told && (
        <section className="stasks-told" aria-label="Instructions">
          <h3><Words>{`What ${agentName} asked it to do`}</Words></h3>
          <p><Words>{detail.told}</Words></p>
        </section>
      )}

      <div className="stasks-output-wrap">
        <div className="stasks-output-head">
          <span>{isCommand ? 'Output' : 'Latest output'}</span>
          <span className="stasks-output-note">{active ? 'Read-only' : STATE_LABEL[item.state]}</span>
        </div>
        {/* Deliberately role="region" (not role="log") so background output never interrupts the talk. */}
        <pre className="stasks-output" role="region" aria-label="Task output" tabIndex={0}>
          {plainOutput === '' ? 'No output yet.' : plainOutput}
        </pre>
      </div>

      {confirmServer && active && item.port !== null && (
        <section className="stasks-server-confirm" role="alertdialog" aria-label="Stop this server?">
          <div className="stasks-server-head">
            <Icon name="seal" size={15} color="acc" />
            <strong>Stop this server?</strong>
            {detail?.usedBy && <span className="stasks-server-note">Another agent uses it</span>}
          </div>
          <div className="stasks-server-body">
            {detail?.usedBy ? (
              <div className="stasks-server-who">
                <Portrait name={detail.usedBy.agent} face={detail.usedBy.portrait} size={28} silent />
                <div>
                  <strong><Words>{`${detail.usedBy.agent} is using localhost:${String(item.port)} right now`}</Words></strong>
                  <p><Words>{detail.usedBy.note}</Words></p>
                </div>
              </div>
            ) : (
              <p><Words>{`This command is listening on localhost:${String(item.port)}.`}</Words></p>
            )}
            <p className="stasks-server-calm"><Words>{`${agentName} can start the server again later. Unsaved work isn’t lost.`}</Words></p>
          </div>
          <div className="stasks-server-acts">
            <Button look="primary" size="snug" onPress={() => { setConfirmServer(false) }}>Keep it running</Button>
            <Button look="danger" size="snug" onPress={() => { setConfirmServer(false); onStop?.(item) }}>Stop server anyway</Button>
          </div>
        </section>
      )}

      {!isCommand && (
        <div role="note" className="stasks-readonly">
          <Icon name="key" size={14} color="mut" />
          <span>
            <strong>Read-only.</strong>{' '}
            <Words>{`To change what this helper does, write to ${agentName} in the chat beside it.`}</Words>
          </span>
        </div>
      )}
    </div>
  )
}
