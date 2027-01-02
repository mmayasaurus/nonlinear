import { useRef, type ComponentType, type ReactNode } from 'react'
import { useClock } from '../../parts/ago.tsx'
import { clockNow } from '../../parts/clock.ts'
import { Picker } from '../../parts/picker.tsx'
import { Refused } from '../../parts/refused.tsx'
import { useAnswer, useBasics, useDrafts, useNotNow, usePreferences, usePrefValue, useSend } from '../../store/hooks.tsx'
import type { AiProgram } from '../../wire/AiProgram.ts'
import type { ChatRow } from '../../wire/ChatRow.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import { isLimited } from '../crew/agent-draft.ts'
import { About } from '../said/about.tsx'
import { Section } from '../settings/section.tsx'
import { useUndoing } from '../shell/undoing.tsx'
import { programs } from '../crew/words.ts'
import type { Fill } from '../../wire/Fill.ts'
import { Reminder } from './fill.tsx'
import './context.css'

export interface Level {
  ai?: string | undefined
  team?: number | undefined
  project?: number | undefined
  agent?: number | undefined
  chat?: number | undefined
  program?: AiProgram | undefined
}

const names = {
  above: 'Default', app: 'Use the AI program’s settings', read: 'Read only', off: 'Off',
  follow: 'Follow chat permissions', always: 'Always', never: 'Never',
}
const labels = { memory: 'Memory', rules: 'Rule files', ask: 'Ask before saving memories' }
export type Choice = keyof typeof names
type Field = keyof typeof labels
const codex = 'On this Mac, Codex shares memories across projects that use the same account. You can turn memory off for a project, but you can’t give it a separate memory.'
const claude = 'Claude Code keeps a separate memory for each repository.'

export function useChange(key: string, value: JsonValue, message = 'Chat settings changed.') {
  const undoing = useUndoing()
  const { send, isSaving, refused, forget } = useSend(undoing.sent)
  const off = useNotNow()
  // A second window can change the choice while this list is open.
  const opened = useRef(value)
  return {
    off: off ?? (isSaving ? 'Saving…' : undefined),
    refused, isSaving, forget,
    onOpenChange: (open: boolean) => { if (open) opened.current = value },
    change: (to: JsonValue, from = opened.current, done?: () => void) => {
      send({ window: { set_chat_context: { key, from, to } } }, (events) => {
        if (events?.length) undoing.changed(message, events, [])
        done?.()
      })
    },
  }
}

export interface SettingProps {
  level: Level
  works: boolean
  field: Field
  children?: ReactNode
}

export const conflictKey = 'chat-context.match'
const explicit = (raw: JsonValue) => raw !== null && raw !== 'above'
const expired = (raw: JsonValue, now: number) => raw === 'expired' || (typeof raw === 'number' && raw <= now)

// The same ordering as Levels::resolve. Compare the deadline for two timed grants.
function rank(value: JsonValue, now: number) {
  if (expired(value, now)) return 0
  if (value === 'ask' || value === 'off' || value === 'always') return 1
  if (value === 'risky' || value === 'read' || value === 'follow') return 2
  return typeof value === 'number' ? value : Number.POSITIVE_INFINITY
}

function chooseAI(here: JsonValue, ai: JsonValue, rule: JsonValue, now: number) {
  if (!explicit(ai)) return false
  if (!explicit(here)) return true
  if (expired(here, now) || expired(ai, now)) return expired(ai, now)
  return rule === 'ai' || (rule !== 'project' && rank(ai, now) < rank(here, now))
}

export function useAIs() {
  const { answer, problem } = useAnswer({ window: { chats: 'permissions' } }, { parts: ['chats', 'crew'] })
  // Keep saved choices reachable even after an account disappears.
  const prefs = usePreferences()
  const { projects } = useBasics()
  const families = new Set(answer?.ais)
  const rule = prefs.get(conflictKey)
  let showByAI = families.size > 1 || rule === 'ai' || rule === 'project'
  for (const [key, value] of prefs) {
    if (!key.startsWith('chat-context.') || key.startsWith('chat-context.long.') || !explicit(value)) continue
    const ai = key.split('.ai.')[1]
    if (ai) {
      const project = key.split('.project.')[1]
      if (project && !projects.some(({ id }) => id === Number(project.split('.')[0]))) continue
      families.add(ai)
      showByAI = true
    }
  }
  const ais = showByAI ? [...families].sort() : []
  const off = problem ?? (answer?.can_work ? undefined : answer ? 'Available only in the trial app' : 'Loading…')
  return { ais, showByAI, off }
}

// Repaint when a deadline passes, without redrawing every row each second.
export function usePermissionDeadlines(deadlines: number[]) {
  useClock((now) => deadlines.reduce((count, end) => count + Number(end <= now), 0), deadlines.length > 0)
}

export function useLayers({ project, agent, chat, team, ai }: Level, base: string, allName: string, first: JsonValue = null) {
  const prefs = usePreferences()
  const { projects, teams, crew } = useBasics()
  const permissions = base === 'chat-context.work.permission.'
  const now = clockNow()
  const deadlines: number[] = []
  function layer(scope: string, source: string) {
    const key = base + scope
    const raw = prefs.get(key) ?? null
    if (permissions && typeof raw === 'number') deadlines.push(raw)
    return { key, raw, source }
  }
  const all = layer('all', allName)
  const byAI = base !== 'chat-context.long.at.' && ai && layer('ai.' + ai, ai)
  const layers = [all]
  const member = crew.find((one) => one.id === agent)
  const place = projects.find((one) => one.id === project)
  if (team !== undefined) layers.push(layer(`team.${String(team)}`, 'this team'))
  let limit: ReturnType<typeof layer> | undefined
  if (team === undefined && (agent !== undefined || project !== undefined)) {
    const choices = teams.flatMap((one) => {
      const inProject = one.prefix === place?.team || place?.partner_teams?.includes(one.prefix) === true
      const inAgent = member?.teams.includes(one.prefix) === true
      if (!inProject && !inAgent) return []
      const choice = layer(`team.${String(one.id)}`, one.name)
      return explicit(choice.raw) ? [{ ...choice, id: one.id, inProject, inAgent }] : []
    }).sort((a, b) => rank(a.raw, now) - rank(b.raw, now) || a.id - b.id)
    if (permissions && member && (isLimited(member) ? !member.teams.length : !teams.length)) {
      layers.push({ key: '', raw: 'ask', source: member.name })
    } else if (project === undefined) {
      if (choices[0]) layers.push(choices[0])
    } else {
      const local = choices.find((one) => one.inProject)
      if (local) layers.push(local)
      limit = choices.find((one) => one.inAgent)
    }
  }
  if (project !== undefined) {
    const own = layer(`project.${String(project)}`, 'this project')
    if (explicit(own.raw)) limit = undefined
    layers.push(own)
  }
  if (byAI) {
    const local = layers.slice(1).reverse().find(({ raw }) => explicit(raw))
    if (layers.length === 1 || (local?.key !== '' && chooseAI(local?.raw ?? null, byAI.raw, prefs.get(conflictKey) ?? null, now))) layers.push(byAI)
  }
  if (limit) {
    const choice = layers.findLast(({ raw }) => explicit(raw))?.raw ?? (permissions ? 'ask' : first)
    if (rank(limit.raw, now) < rank(choice, now)) layers.push(limit)
  }
  if (byAI && permissions && project !== undefined) layers.push(layer(`project.${String(project)}.ai.${ai}`, `${ai} in this project`))
  if (agent !== undefined) layers.push(layer(`agent.${String(agent)}`, 'this agent'))
  if (chat !== undefined) layers.push(layer(`chat.${String(chat)}`, 'this chat'))
  usePermissionDeadlines(deadlines)
  const own = layers.pop() ?? all
  if (permissions && chat !== undefined) {
    const blocked = project !== undefined && !place ? 'project unavailable' : agent !== undefined && !member ? 'retired agent' : undefined
    if (blocked) return { ...own, blocked, parent: { key: '', raw: 'ask', source: blocked } }
  }
  const parent = layers.reverse().find(({ raw }) => explicit(raw)) ?? all
  return { ...own, blocked: undefined, parent: own === all ? undefined : parent }
}

function MemoryByAI() {
  const { ais } = useAIs()
  if (!ais.length) return null
  return <details><summary>By AI</summary>{ais.map((ai) => <details key={ai}><summary>{ai}</summary><ContextDefaults ai={ai} /></details>)}</details>
}

export function LongChat({ level = {}, fill, program }: { level?: Level; fill?: Fill | undefined; program?: string }) {
  const { key, raw, parent } = useLayers(level, 'chat-context.long.at.', 'all agents')
  const { change: save, off, refused } = useChange(key, raw)
  const about = level.chat !== undefined ? `chat-${String(level.chat)}` : level.agent !== undefined ? `crew-${String(level.agent)}` :
    level.project !== undefined ? `project-${String(level.project)}` : 'owner'
  const writing = useDrafts(about)
  return <Reminder reportsShortening={level.program !== undefined} {...{ raw, parent, save, off, refused, writing, fill, program }} />
}

function useSetting({ level, works, field }: SettingProps) {
  const first: Choice = field === 'ask' ? 'follow' : works ? 'app' : 'off'
  const { key, raw, parent } = useLayers(level, `chat-context.${works ? 'work' : 'talk'}.${field}.`, 'all agents', first)
  const choice = (value: JsonValue, fallback: Choice) => typeof value === 'string' && Object.hasOwn(names, value) ? value as Choice : fallback
  const current = choice(raw, parent ? 'above' : first)
  const inherited = parent && { value: choice(parent.raw, first), source: parent.source }
  return { key, raw, current, inherited }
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
    choices.push({ id: 'above', name: `Default · ${names[effective(inherited.value)]}, from ${inherited.source}` })
  }
  if (field === 'ask') {
    for (const id of ['follow', 'always', 'never'] as const) choices.push({ id, name: names[id] })
  } else {
    if (works || !memory) choices.push({ id: 'app', name: names.app })
    if (canRead) choices.push({ id: 'read', name: names.read })
    choices.push({ id: 'off', name: names.off })
  }
  const label = labels[field]
  const mode = works ? 'Project chats' : 'Chats without a project'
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
      <h3>Project chats</h3>
      <Pair level={level} works control={control} />
      {level.program === undefined && <p>In project chats, only Codex supports read-only memory. If you choose Read only in another program, memory turns off. Only Claude Code can ask before saving memories.</p>}
      {level.project !== undefined && <p>{claude}</p>}
      {(level.project !== undefined || level.program === 'codex') && <SharedMemory />}
      {level.agent !== undefined && <p>Default uses the setting shown here. To override it for this agent, choose another option.</p>}
      {level.project === undefined && (
        <>
          <h3>Chats without a project</h3>
          <Pair level={level} works={false} control={control} />
        </>
      )}
      <p>Changes take effect with your next message. To grant more access in a project chat, choose Project access…, then Memory and rule files… on your Mac.</p>
    </div>
  )
}

export function CrewContext({ control }: { control?: ComponentType<SettingProps> }) {
  return (
    <Section name="Memory and rule files" setting="chat-context" bare>
      <div className="crew-context">
        <ContextDefaults control={control} />
        {!control && <MemoryByAI />}
      </div>
    </Section>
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
          <span>Use this agent’s settings</span>
          <Picker label="Use this agent’s settings" search={crew.length >= 12 ? 'Find an agent' : undefined} off={off} caret none="No agent" value={which} onChange={change} onOpenChange={onOpenChange}
            choices={[{ id: 0, name: 'No agent' }, ...(missing ? [{ id: which, name: 'Retired agent', isDisabled: true }] : []), ...crew.map(({ id, name }) => ({ id, name }))]} />
          <Refused what="Not changed.">{refused}</Refused>
        </div>
      )}
      {!missing && reminder}
      {program !== 'claude' && program !== 'codex' ? <p>Memory and rule files aren’t available for this model in Nonlinear.</p> : <section className="chat-context" aria-label="Memory and rule files">
      {missing ? <p>This agent is no longer available. Memory and rule files are off. Choose another agent or No agent to change these settings.</p> :
        <Pair level={{ project: row.work?.project, agent, ai: row.ai, chat: row.id, program }} works={!!row.work} />}
      {program === 'claude' && <p>{claude}</p>}
      {program === 'codex' && <><SharedMemory /><p>Memories stay off until you turn them on in Codex.</p></>}
      <p>Changes take effect with your next message. Anything already in the chat stays there.</p>
      {row.work && <p>To grant more access, choose Project access…, then Memory and rule files… on your Mac.</p>}
      <h3>What it can do</h3>
      <p>Helpers, skills, MCP servers and hooks · Not in Nonlinear yet</p>
      </section>}
    </section>
  )
}
