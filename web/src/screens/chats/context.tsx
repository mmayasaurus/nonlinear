import type { ComponentType } from 'react'
import { Picker } from '../../parts/picker.tsx'
import { toast } from '../../parts/toast.tsx'
import { useBasics, useNotNow, usePref, useStore } from '../../store/hooks.tsx'
import type { ChatRow } from '../../wire/ChatRow.ts'
import { About } from '../said/about.tsx'
import './context.css'

interface Level {
  project?: number | undefined
  agent?: number | undefined
  chat?: number | undefined
  program?: 'claude' | 'codex' | undefined
}

const names = { above: 'Default', app: 'As in its own app', read: 'Read only', off: 'Off' }
export type Choice = keyof typeof names

function useChoice(key: string, fallback: Choice) {
  return usePref<Choice>(key, fallback, (value): value is Choice =>
    value === 'above' || value === 'app' || value === 'read' || value === 'off')
}

function useChange<T extends string | number>(key: string, current: T, choose: (next: T) => void) {
  const store = useStore()
  return (next: T) => {
    const data = store.whichData()
    choose(next)
    toast({ text: 'Chat settings changed.', action: { name: 'Undo', icon: 'undo', onPress: () => {
      if (store.whichData() !== data || store.notNow() !== undefined) return
      if (store.pref(key) === next) choose(current)
    } } })
  }
}

/** Codex keeps its memories in the folder of the account, whichever project they came from. */
function CodexMemory() {
  return (
    <About what="About Codex’s memory">
      Codex keeps one memory for your whole account on this Mac, so something it learns in one project can come up in another. You can turn it off for a project, but a project can’t have its own.
    </About>
  )
}

export interface SettingProps {
  level: Level
  works: boolean
  field: 'memory' | 'rules'
}

// Mirror ChatContext::read for the preview. The server resolves each field again before launch.
function Setting(props: SettingProps) {
  const { level: { project, agent, chat }, works, field } = props
  const off = useNotNow()
  const base = `chat-context.${works ? 'work' : 'talk'}.${field}.`
  const projectKey = `${base}project.${String(project)}`
  const agentKey = `${base}agent.${String(agent)}`
  const chatKey = `${base}chat.${String(chat)}`
  const overall = useChoice(base + 'all', works ? 'app' : 'off')
  const inProject = useChoice(projectKey, 'above')
  const forAgent = useChoice(agentKey, 'above')
  const here = useChoice(chatKey, 'above')
  const first = { key: base + 'all', pair: overall }
  const layers = [first]
  if (project !== undefined) layers.push({ key: projectKey, pair: inProject })
  if (agent !== undefined) layers.push({ key: agentKey, pair: forAgent })
  if (chat !== undefined) layers.push({ key: chatKey, pair: here })
  const { key, pair: [current, choose] } = layers.at(-1) ?? first
  const change = useChange(key, current, choose)
  const inherited = layers.slice(0, -1).reverse().find(({ pair }) => pair[0] !== 'above')?.pair[0]
  return <ContextControl {...props} current={current} inherited={inherited} change={change} off={off} />
}

export function ContextControl({ level: { project, chat, program }, works, field, current, inherited, change, off }: SettingProps & {
  current: Choice
  inherited?: Choice | undefined
  change: (to: Choice) => void
  off?: string | undefined
}) {
  const memory = field === 'memory'
  const canRead = memory && (!works || program !== 'claude')
  const choices: { id: Choice; name: string }[] = []
  if (inherited) {
    const effective = inherited === 'read' && !canRead ? 'off' : inherited
    choices.push({ id: 'above', name: `Default: ${names[effective].toLowerCase()}` })
  }
  if (works || !memory) choices.push({ id: 'app', name: names.app })
  if (canRead) choices.push({ id: 'read', name: names.read })
  choices.push({ id: 'off', name: names.off })
  const label = memory ? 'Memory' : 'Rule files'
  const mode = works ? 'Work in a project' : 'Just talk'
  return (
    <div className="context-setting">
      <span>{label}{memory && project === undefined && (program === undefined || program === 'codex') && <CodexMemory />}</span>
      <Picker label={chat === undefined ? `${label}, ${mode}` : label} none="Choose" choices={choices} value={current === 'read' && !canRead ? 'off' : current} off={off} caret onChange={change} />
    </div>
  )
}

function Pair({ level, works, control: Field = Setting }: { level: Level; works: boolean; control?: ComponentType<SettingProps> }) {
  return (
    <>
      <Field level={level} works={works} field="memory" />
      {works && <Field level={level} works field="rules" />}
    </>
  )
}

/** Defaults for working chats and for chats without a project stay separate. */
export function ContextDefaults({ control = Setting, ...level }: Level & { control?: ComponentType<SettingProps> }) {
  return (
    <div className="chat-context">
      <h3>Work in a project</h3>
      <Pair level={level} works control={control} />
      <p>Read only in a project works with Codex. Other programs leave memory off.</p>
      {level.project !== undefined && <p>Codex shares one memory across all projects. <CodexMemory /></p>}
      {level.project === undefined && (
        <>
          <h3>Just talk</h3>
          <Pair level={level} works={false} control={control} />
        </>
      )}
    </div>
  )
}

export function CrewContext({ control = Setting }: { control?: ComponentType<SettingProps> }) {
  return (
    <section className="crew-context" data-setting="chat-context">
      <h2>Memory and rules for all agents</h2>
      <ContextDefaults control={control} />
    </section>
  )
}

export function ChatContext({ row }: { row: ChatRow }) {
  const { crew } = useBasics()
  const off = useNotNow()
  const key = `chat-context.agent.${String(row.id)}`
  const [which, pick] = usePref<number>(key, 0)
  const agent = crew.find(({ id }) => id === which)?.id
  const changeAgent = useChange(key, agent ?? 0, pick)
  const program = 'account' in row.place ? row.place.account.program : undefined
  if ('mac' in row.place) return <p>Memory is off. This model has no memory of its own.</p>
  if (program !== 'claude' && program !== 'codex') return null
  return (
    <section aria-label="Memory and rules" className="chat-context">
      {crew.length > 0 && (
        <div className="context-setting">
          <span>Use settings from</span>
          <Picker label="Use settings from" search={crew.length >= 12 ? 'Find an agent' : undefined} off={off} caret none="No agent" value={agent ?? 0} onChange={changeAgent}
            choices={[{ id: 0, name: 'No agent' }, ...crew.map(({ id, name }) => ({ id, name }))]} />
        </div>
      )}
      <Pair level={{ project: row.work?.project, agent, chat: row.id, program }} works={!!row.work} />
      {program === 'codex' && row.work && <p>Codex shares one memory across all projects. <CodexMemory /></p>}
      {program === 'codex' && <p>Memories stay off until you turn them on in Codex.</p>}
      <p>{row.work
        ? 'To allow more, open the mode below the message box and choose Memory and rule files.'
        : 'Changes apply to your next message.'}</p>
      <h3>What it can do</h3>
      <p>Helpers, skills, MCP servers and hooks · Not in Nonlinear yet</p>
    </section>
  )
}
