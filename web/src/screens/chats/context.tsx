import { useRef, type ComponentType, type ReactNode } from 'react'
import { Picker } from '../../parts/picker.tsx'
import { Refused } from '../../parts/refused.tsx'
import { useBasics, useDrafts, useNotNow, usePrefValue, useSend } from '../../store/hooks.tsx'
import type { AiProgram } from '../../wire/AiProgram.ts'
import type { ChatRow } from '../../wire/ChatRow.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import { About } from '../said/about.tsx'
import { useUndoing } from '../shell/undoing.tsx'
import { programs } from '../crew/words.ts'
import type { Fill } from '../../wire/Fill.ts'
import { Reminder } from './fill.tsx'
import './context.css'

interface Level {
  project?: number | undefined
  agent?: number | undefined
  chat?: number | undefined
  program?: AiProgram | undefined
}

const names = {
  above: 'Default', app: 'As in its own app', read: 'Read only', off: 'Off',
  follow: 'Follow chat permissions', always: 'Always', never: 'Never',
}
const labels = { memory: 'Memory', rules: 'Rule files', ask: 'Ask before saving memories' }
export type Choice = keyof typeof names
type Field = keyof typeof labels
const codex = 'Codex keeps one memory for your whole account on this Mac, so something it learns in one project can come up in another. You can turn it off for a project, but a project can’t have its own.'
const claude = 'Claude Code keeps a separate memory for each repository.'

function useChange(key: string, value: JsonValue) {
  const undoing = useUndoing()
  const { send, isSaving, refused } = useSend(undoing.sent)
  const off = useNotNow()
  // A second window can change the choice while this list is open.
  const opened = useRef(value)
  const save = (to: JsonValue, from: JsonValue, then?: () => void) => {
    send({ window: { set_chat_context: { key, from, to } } }, (events) => {
      if (events?.length) undoing.changed('Chat settings changed.', events, [])
      then?.()
    })
  }
  return {
    off: off ?? (isSaving ? 'Saving…' : undefined),
    refused,
    onOpenChange: (open: boolean) => { if (open) opened.current = value },
    save,
    change: (to: Choice | number) => { save(to, opened.current) },
  }
}

export interface SettingProps {
  level: Level
  works: boolean
  field: Field
  children?: ReactNode
}

function useLayer(key: string, source: string) {
  const raw = usePrefValue(key) ?? null
  const value = typeof raw === 'string' && Object.hasOwn(names, raw) ? raw as Choice : undefined
  return { key, raw, value, source }
}

// The same order as ChatContext::read. Each field has its own nearest explicit choice.
function useLayers({ project, agent, chat }: Level, base: string) {
  const all = useLayer(base + 'all', 'all agents')
  const inProject = useLayer(`${base}project.${String(project)}`, 'this project')
  const forAgent = useLayer(`${base}agent.${String(agent)}`, 'this agent')
  const here = useLayer(`${base}chat.${String(chat)}`, 'this chat')
  const layers = [all]
  if (project !== undefined) layers.push(inProject)
  if (agent !== undefined) layers.push(forAgent)
  if (chat !== undefined) layers.push(here)
  const layer = layers.pop() ?? all
  const parent = layers.reverse().find(({ raw }) => raw !== null && raw !== 'above') ?? all
  return { layer, parent, all }
}

export function LongChat({ level = {}, fill, program }: { level?: Level; fill?: Fill | undefined; program?: string }) {
  const { layer, parent, all } = useLayers(level, 'chat-context.long.at.')
  const { save, off, refused } = useChange(layer.key, layer.raw)
  const about = level.chat !== undefined ? `chat-${String(level.chat)}` : level.agent !== undefined ? `crew-${String(level.agent)}` :
    level.project !== undefined ? `project-${String(level.project)}` : 'owner'
  const writing = useDrafts(about)
  return <Reminder reportsShortening={level.program !== undefined} raw={layer.raw} parent={layer === all ? undefined : parent} {...{ save, off, refused, writing, fill, program }} />
}

function useSetting({ level, works, field }: SettingProps) {
  const { layer, parent, all } = useLayers(level, `chat-context.${works ? 'work' : 'talk'}.${field}.`)
  const first: Choice = field === 'ask' ? 'follow' : works ? 'app' : 'off'
  const current = layer.value ?? (layer === all ? first : 'above')
  const inherited = layer === all ? undefined : { value: parent.value ?? first, source: parent.source }
  return { ...layer, current, inherited }
}

function Setting(props: SettingProps) {
  const { key, raw, current, inherited } = useSetting(props)
  const setting = useChange(key, raw)
  return <ContextControl {...props} current={current} inherited={inherited} {...setting} />
}

export function ContextControl({ level: { project, chat, program }, works, field, current, inherited, change, off, refused, onOpenChange, children }: SettingProps & {
  current: Choice
  inherited?: { value: Choice; source: string } | undefined
  change: (to: Choice) => void
  off?: string | undefined
  refused?: string | undefined
  onOpenChange?: (open: boolean) => void
}) {
  const memory = field === 'memory'
  const canRead = memory && (!works || program !== 'claude')
  const choices: { id: Choice; name: string }[] = []
  const effective = (value: Choice) => value === 'read' && !canRead ? 'off' : value
  if (inherited) {
    choices.push({ id: 'above', name: `Default from ${inherited.source} · ${names[effective(inherited.value)]}` })
  }
  if (field === 'ask') {
    for (const id of ['follow', 'always', 'never'] as const) choices.push({ id, name: names[id] })
  } else {
    if (works || !memory) choices.push({ id: 'app', name: names.app })
    if (canRead) choices.push({ id: 'read', name: names.read })
    choices.push({ id: 'off', name: names.off })
  }
  const label = labels[field]
  const mode = works ? 'Work in a project' : 'Just talk'
  return (
    <>
      <div className="context-setting">
        <span>{label}{memory && project === undefined && chat === undefined && program !== 'codex' && (
          <About what="How memory is shared">{program === 'claude' ? claude : `${claude} ${codex}`}</About>
        )}</span>
        <Picker label={chat === undefined ? `${label}, ${mode}` : label} none="Choose" width={320} choices={choices} value={effective(current)} off={off} caret onChange={change} {...(onOpenChange && { onOpenChange })} />
        <Refused what="Not changed.">{refused}</Refused>
      </div>
      {memory && (
        <Saving program={program} isDefault={works && chat === undefined} value={effective(current === 'above' ? inherited?.value ?? 'off' : current)}>
          {children}
        </Saving>
      )}
    </>
  )
}

function Saving({ program, isDefault, value, children }: { program: AiProgram | undefined; isDefault: boolean; value: Choice; children: ReactNode }) {
  if (program === 'codex') return <p>Nonlinear can’t ask before Codex saves a memory. You can turn off memory for Codex.</p>
  if (isDefault && value !== 'app') return <>{children}<p>This choice applies when a chat can save memories.</p></>
  if (value !== 'app') return <p>You won’t be asked to save memories. {value === 'read' ? 'Memory is read only.' : 'Memory is off.'}</p>
  return children
}

function Pair({ level, works, control: Field }: { level: Level; works: boolean; control?: ComponentType<SettingProps> | undefined }) {
  const Choice = Field ?? Setting
  return (
    <>
      <Choice level={level} works={works} field="memory">
        {works && <Choice level={level} works field="ask" />}
      </Choice>
      <Choice level={level} works={works} field="rules" />
    </>
  )
}

function SharedMemory() {
  return <p>Codex shares one memory across all projects. <About what="About Codex’s memory">{codex}</About></p>
}

/** Defaults for working chats and for chats without a project stay separate. */
export function ContextDefaults({ control, ...level }: Level & { control?: ComponentType<SettingProps> | undefined }) {
  if (level.program && level.program !== 'claude' && level.program !== 'codex') return <p>Memory and rule files aren’t available for this model in Nonlinear.</p>
  return (
    <div className="chat-context">
      <h3>Work in a project</h3>
      <Pair level={level} works control={control} />
      {level.program === undefined && <p>In project chats, only Codex supports read-only memory. Other programs turn memory off if you choose Read only. Only Claude Code can ask before saving memories.</p>}
      {level.project !== undefined && <p>{claude}</p>}
      {(level.project !== undefined || level.program === 'codex') && <SharedMemory />}
      {level.agent !== undefined && <p>Default uses the project’s setting, if there is one. Otherwise, it uses the setting for all agents.</p>}
      {level.project === undefined && (
        <>
          <h3>Just talk</h3>
          <Pair level={level} works={false} control={control} />
        </>
      )}
      <p>Changes take effect with your next message. To grant more access in a project chat, choose Project access…, then Memory and rule files… on your Mac.</p>
    </div>
  )
}

export function CrewContext({ control }: { control?: ComponentType<SettingProps> }) {
  return (
    <section className="crew-context" data-setting="chat-context">
      <h2>Memory and rules for all agents</h2>
      <ContextDefaults control={control} />
      {!control && <LongChat />}
    </section>
  )
}

export function ChatContext({ row, fill }: { row: ChatRow; fill?: Fill | undefined }) {
  const { crew } = useBasics()
  const key = `chat-context.agent.${String(row.id)}`
  const raw = usePrefValue(key) ?? null
  const which = typeof raw === 'number' ? raw : row.lead_crew ?? 0
  const agent = crew.find(({ id }) => id === which)?.id
  const missing = which !== 0 && agent === undefined
  const { change, onOpenChange, off, refused } = useChange(key, raw)
  const program = 'account' in row.place ? row.place.account.program : undefined
  const level = { project: row.work?.project ?? row.lead_project, agent, chat: row.id, program }
  const reminder = <LongChat level={level} fill={fill} program={program ? programs[program].name : row.model} />
  return (
    <section aria-label="Chat settings" className="chat-context">
      {(crew.length > 0 || missing) && (
        <div className="context-setting">
          <span>Use settings from</span>
          <Picker label="Use settings from" search={crew.length >= 12 ? 'Find an agent' : undefined} off={off} caret none="No agent" value={which} onChange={change} onOpenChange={onOpenChange}
            choices={[{ id: 0, name: 'No agent' }, ...(missing ? [{ id: which, name: 'Retired agent', isDisabled: true }] : []), ...crew.map(({ id, name }) => ({ id, name }))]} />
          <Refused what="Not changed.">{refused}</Refused>
        </div>
      )}
      {!missing && reminder}
      {program !== 'claude' && program !== 'codex' ? <p>Memory and rule files aren’t available for this model in Nonlinear.</p> : <section className="chat-context" aria-label="Memory and rules">
      {missing ? <p>This agent is no longer available. Memory and rule files are off. Choose another agent or No agent to change these settings.</p> :
        <Pair level={{ project: row.work?.project, agent, chat: row.id, program }} works={!!row.work} />}
      {program === 'claude' && <p>{claude}</p>}
      {program === 'codex' && <><SharedMemory /><p>Memories stay off until you turn them on in Codex.</p></>}
      <p>Changes take effect with your next message. Anything already in the chat stays there.</p>
      {row.work && <p>To allow more, open the mode below the message box and choose Memory and rule files.</p>}
      <h3>What it can do</h3>
      <p>Helpers, skills, MCP servers and hooks · Not in Nonlinear yet</p>
      </section>}
    </section>
  )
}
