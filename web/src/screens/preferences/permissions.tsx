import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useClock } from '../../parts/ago.tsx'
import { clockNow } from '../../parts/clock.ts'
import { dayAt } from '../../parts/days.ts'
import { Dialog } from '../../parts/dialog.tsx'
import { Field } from '../../parts/field.tsx'
import { Segments } from '../../parts/segments.tsx'
import { Switch } from '../../parts/tick.tsx'
import type { ChatRow } from '../../wire/ChatRow.ts'
import { OwnTime, readOwnTime } from '../crew/own-time.tsx'
import { focusSetting } from '../shell/settings-find.ts'
import { useWords } from '../shell/router.tsx'
import { addressOf } from '../shell/screen.ts'
import { ProjectMark } from '../../icons/marks.tsx'
import { Button } from '../../parts/button.tsx'
import { Choices } from '../../parts/choices.tsx'
import { LongList } from '../../parts/long-list.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Refused } from '../../parts/refused.tsx'
import { useBasics, usePref, usePreferences, usePrefValue } from '../../store/hooks.tsx'
import type { ProjectView } from '../../wire/ProjectView.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import { conflictKey, useAIs, useChange, useLayers, type Level } from '../chats/context.tsx'
import { useChatList } from '../chats/list.ts'
import { PreferencesColumn, PreferencesHead } from './head.tsx'
import './permissions.css'

const base = 'chat-context.work.permission.'
const names = { ask: 'Ask me before anything', risky: 'Ask me for the risky things', go: 'Go ahead' }
const choices = [
  { id: 'ask', name: names.ask, note: 'Agents ask before running commands or making changes.' },
  { id: 'risky', name: names.risky, note: 'Agents can read and edit existing files in their own copy. Commands still ask unless you’ve allowed them.' },
  { id: 'go', name: names.go, note: 'Agents can delete files and send data without asking you first.' },
] as const
const mode = (value: JsonValue): keyof typeof names => typeof value === 'number' ? value > clockNow() ? 'go' : 'ask' : value === 'go' || value === 'risky' ? value : 'ask'
const message = 'Permissions changed.'

function ProjectChoices({ project, ais, off, mark }: { project: ProjectView; ais: string[]; off: string | undefined; mark?: boolean }) {
  const { name, color, id } = project
  const [open, show] = useState(false)
  return <>
    <PermissionLine name={name} level={{ project: id }} icon={mark && <ProjectMark color={color} size={16} />} off={off}
      byAI={ais.length > 1 ? () => { show(true) } : undefined} />
    {open && <Dialog title={name} isOpen close="Close" onClose={() => { show(false) }} width={460}>
      <Group name="By AI">
        {ais.map((ai) => <PermissionLine key={ai} name={ai} level={{ project: id, ai }} off={off} />)}
      </Group>
    </Dialog>}
  </>
}

function ByAI({ ais, off }: { ais: string[]; off: string | undefined }) {
  const prefs = usePreferences()
  const { projects } = useBasics()
  const raw = prefs.get(conflictKey) ?? null
  const setting = useChange(conflictKey, raw, 'Changed which permission counts.')
  const value = raw === 'ai' || raw === 'project' ? raw : 'strict'
  const explicit = (key: string) => {
    const choice = prefs.get(base + key)
    return choice === 'above' || choice === undefined ? null : choice
  }
  const custom = ais.filter((ai) => explicit('ai.' + ai) !== null)
  // Prefer a real disagreement. If there is an exception, show its result too.
  const project = projects.find(({ id }) => {
    const local = explicit('project.' + String(id))
    return local !== null && custom.some((ai) => mode(explicit('ai.' + ai)) !== mode(local) && explicit(`project.${String(id)}.ai.${ai}`) === null)
  }) ?? projects.find(({ id }) => custom.some((ai) => explicit(`project.${String(id)}.ai.${ai}`) !== null))
    ?? projects.find(({ id }) => explicit('project.' + String(id)) !== null) ?? projects[0]
  const local = explicit('project.' + String(project?.id))
  const ai = custom.find((name) => mode(explicit('ai.' + name)) !== mode(local) && explicit(`project.${String(project?.id)}.ai.${name}`) === null) ?? custom[0]
  return <div data-setting="by-ai" tabIndex={-1}>
    <Group name="By AI" count={custom.length} unit="AI">{ais.map((name) => <PermissionLine key={name} level={{ ai: name }} name={name} off={off} />)}</Group>
    <p>The model counts, whichever account you use.</p>
    <div className="context-setting">
      <span>When a project and an AI don’t match</span>
      <Picker label="When a project and an AI don’t match" look="plain" caret width={290} none="Use the stricter one"
        off={off ?? setting.off} value={value} onOpenChange={setting.onOpenChange} onChange={setting.change}
        choices={[{ id: 'strict', name: 'Use the stricter one' }, { id: 'project', name: 'Use the project’s setting' }, { id: 'ai', name: 'Use the AI’s setting' }]} />
    </div>
    {ai && project && <Example ai={ai} project={project} />}
    <p>This also applies to memory and rule files. When the project uses Default, its team’s setting counts.</p>
    <Refused what="Setting unchanged.">{setting.refused}</Refused>
  </div>
}

const does = { ask: 'ask first', risky: 'ask about risky things', go: 'go ahead' }
function Example({ ai, project }: { ai: string; project: ProjectView }) {
  const here = useLayers({ project: project.id }, base, 'all chats')
  const there = useLayers({ project: project.id, ai }, base, 'all chats')
  const choice = useLayers({ ai }, base, 'all chats')
  const read = ({ raw, parent }: ReturnType<typeof useLayers>) => mode(raw === null || raw === 'above' ? parent?.raw ?? null : raw)
  return <p className="permission-example">Example: {ai} is set to {does[read(choice)]}. <Words>{project.name}</Words> {here.raw === 'above' || here.raw === null ? 'uses the default' : `is set to “${names[read(here)]}”`}. {ai} will {does[read(there)]} there.</p>
}

function PermissionLine({ level, name, off, icon, byAI }: { level: Level; name: string; off: string | undefined; icon?: ReactNode; byAI?: (() => void) | undefined }) {
  const { key, raw, parent } = useLayers(level, base, 'all chats')
  const setting = useChange(key, raw, message)
  const [open, show] = useState(false)
  const inherited = parent && `Default from ${parent.source} · ${names[mode(parent.raw)]}`
  const current = raw === null || raw === 'above' ? 'above' : mode(raw)
  return (
    <div className="context-setting permission-line" data-setting={key} data-key={level.chat}>
      <span>{icon}<Words>{name}</Words></span>
      <Duration value={raw} open={() => { show(true) }} off={off} />
      {open && <PermissionChoice scope={key} title={name} raw={raw} close={() => { show(false) }} />}
      <Picker label={name} look="plain" none="Default" caret width={310} off={off ?? setting.off}
        value={current} onOpenChange={setting.onOpenChange} onChange={(next) => {
          if (next === 'go') show(true)
          else if (next === 'ai') byAI?.()
          else setting.change(next)
        }}
        choices={[{ id: 'above', name: inherited ?? 'Default' }, ...choices.map(({ id, name }) => ({ id, name })),
          ...byAI ? [{ id: 'ai', name: 'Different for one AI…' }] : []]} />
      <Refused what="Permissions unchanged.">{setting.refused}</Refused>
    </div>
  )
}

export function ProjectPermission({ project }: { project: ProjectView }) {
  const { ais, off } = useAIs()
  if (off) return <span role="status">{off}</span>
  return <ProjectChoices project={project} ais={ais} off={off} />
}

function Group({ name, children, count, unit }: { name: string; children: ReactNode; count?: number; unit?: string }) {
  return <section className="permission-group"><header><h3>{name}</h3>
    {!!count && <span>{String(count)} {unit}{count === 1 ? ' overrides' : 's override'} the default</span>}
  </header><div>{children}</div></section>
}

export function Permissions() {
  const [open, show] = useState(false)
  const [visible, setVisible] = usePref<boolean>(showPermissions, true)
  const { projects, teams, crew } = useBasics()
  const prefs = usePreferences()
  const overrides = [...prefs].flatMap(([key, value]) => key.startsWith(base + 'chat.') && value !== 'above' ? [Number(key.slice((base + 'chat.').length))] : [])
  const { answer, problem, more } = useChatList('', overrides)
  const { ais, off } = useAIs()
  const [group] = useWords('group')
  const panel = useRef<HTMLDivElement>(null)
  const options = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    if (!group || !panel.current || off === 'Loading…') return
    if (options.current && /^(team|agent)\./.test(group)) options.current.open = true
    const id = group === 'ai' ? 'by-ai' : base + group
    focusSetting(panel.current, { id, name: '' })
  }, [group, off])
  const all = base + 'all'
  const saved = Object.fromEntries([...prefs].filter(([key, value]) => key.startsWith(base) && value !== 'above'))
  const projectCount = projects.filter(({ id }) => Object.hasOwn(saved, base + 'project.' + String(id))).length
  const count = Object.keys(saved).length - Number(all in saved)
  const raw = saved[all] ?? null
  const setting = useChange(all, raw, message)
  const apply = useChange(base + 'apply', saved, 'Permissions applied to all chats.')
  return (
    <div className="prefs">
      <PreferencesHead on="permissions" />
      <PreferencesColumn label="Preferences, Permissions" place="permissions">
        <div className="permissions" ref={panel} data-setting="permissions">
          <div className="context-setting">
            <h2>What agents can do without asking</h2>
            <Button off={off ?? apply.off ?? (count === 0 ? 'All chats already use the same setting.' : undefined)}
              onPress={() => { apply.change(raw, saved) }}>Apply to all…</Button>
          </div>
          {off && <p role="status">Work in a project · {off}</p>}
          <Refused what="Permissions unchanged.">{apply.refused ?? setting.refused}</Refused>
          <Choices label="All chats" look="steps" choices={choices} value={mode(raw)} off={off ?? setting.off}
            onChange={(next) => { if (next === 'go') show(true); else setting.change(next, raw) }} />
          <Duration value={raw} open={() => { show(true) }} off={off} />
          {open && <PermissionChoice scope={all} title="What your agents can do" raw={raw} close={() => { show(false) }} />}
          <p>Go ahead is also called Bypass permissions or Full Access.</p>
          <p>Codex asks separately for workspace access. It can run commands there without asking.</p>
          {ais.length > 1 && <ByAI ais={ais} off={off} />}
          {projects.length > 0 && <Group name="Projects" count={projectCount} unit="project">{projects.map((project) => (
            <ProjectChoices key={project.id} project={project} ais={ais} off={off} mark />
          ))}</Group>}
          <Refused what="Chats couldn’t load.">{problem}</Refused>
          <Group name="Chats" count={overrides.length} unit="chat">
            <div className="context-setting permission-line"><Switch label="Permissions" isSelected={visible} onChange={setVisible} /><span>Go ahead always shows</span></div>
            {!!answer?.chats.length && <LongList label="Chats" rows={answer.chats} keep={({ id }) => overrides.includes(id)} onMore={more}
            {...(answer.total !== undefined && { total: answer.total })}>{(shown) => shown.map((row) => {
            const agent = prefs.get(`chat-context.agent.${String(row.id)}`) ?? row.lead_crew
            return <PermissionLine key={row.id} name={row.name || `Chat ${String(row.id)}`} off={off}
              level={{ chat: row.id, ai: row.ai, agent: typeof agent === 'number' && agent > 0 ? agent : undefined, project: row.work?.project }} />
          })}</LongList>}
          </Group>
          <details ref={options}>
            <summary>More options <span>By team or by agent</span></summary>
            <Group name="Teams">{teams.map(({ id, name }) => <PermissionLine key={id} name={name} level={{ team: id }} off={off} />)}</Group>
            {crew.length > 0 && <Group name="Agents">{crew.map(({ id, name }) => <PermissionLine key={id} name={name} level={{ agent: id }} off={off} />)}</Group>}
          </details>
        </div>
      </PreferencesColumn>
    </div>
  )
}

const showPermissions = 'chats.show-permissions'
const hour = 3_600_000

function left(until: number, now: number) {
  const seconds = Math.ceil((until - now) / 1000)
  if (seconds <= 0) return 'Go ahead ended'
  if (seconds < 60) return `${String(seconds)} sec left`
  if (seconds <= 3600) return `${String(Math.ceil(seconds / 60))} min left`
  const minutes = Math.ceil(seconds / 60)
  return `${String(Math.floor(minutes / 60))} h ${String(minutes % 60)} min left`
}

function Duration({ value, open, off }: { value: JsonValue; open: () => void; off: string | undefined }) {
  const text = useClock((now) => typeof value === 'number' ? left(value, now) : 'Always', typeof value === 'number')
  return typeof value === 'number' || value === 'go'
    ? <Button size="small" look="text" off={off} onPress={open}>{text}</Button> : null
}

function PermissionChoice({ scope, title, raw, inherited, source, chat, close }: {
  scope: string; title: string; raw: JsonValue; inherited?: JsonValue; source?: string; chat?: boolean; close: () => void
}) {
  const [all, setAll] = useState(false)
  const prefs = usePreferences()
  const [opened] = useState(() => ({ here: raw, all: prefs.get(base + 'all') ?? null }))
  const [here, chooseHere] = useState(() => chat ? mode(raw === null || raw === 'above' ? inherited ?? null : raw) : 'go' as const)
  const [everywhere, chooseAll] = useState(() => mode(opened.all))
  const [duration, setDuration] = useState<'hour' | 'custom' | 'always'>('hour')
  const [forTime, setForTime] = useState<'for' | 'until'>('for')
  const [amount, setAmount] = useState('30')
  const [unit, setUnit] = useState<'minutes' | 'hours' | 'days'>('minutes')
  const [time, setTime] = useState(() => ({ day: dayAt(Date.now()), text: '' }))
  const now = useClock((n) => n, true)
  const at = readOwnTime(time, 'ahead', now)
  const selected = all ? everywhere : here
  const before = all ? opened.all : opened.here
  const setting = useChange(all ? base + 'all' : scope, before, message)
  const inheritedScope = source?.slice(base.length).split('.ai.')[0]
  const group = inheritedScope && inheritedScope !== 'all' && !all ? '?group=' + encodeURIComponent(inheritedScope) : ''
  const length = Number(amount) * { minutes: hour / 60, hours: hour, days: 24 * hour }[unit]
  const valid = forTime === 'until' ? 'at' in at : /^\d+$/.test(amount) && length > 0 && Number.isSafeInteger(now + length)
  const invalid = selected === 'go' && duration === 'custom' && !valid
  function save() {
    if (invalid) return
    const until = duration === 'hour' ? Date.now() + hour : duration === 'always' ? 'go'
      : forTime === 'until' && 'at' in at ? at.at : Date.now() + length
    setting.change(selected === 'go' ? until : selected, before, close)
  }
  return (
    <Dialog isOpen onClose={close} width={448} title={all ? 'What your agents can do' : title}
      actions={<><Button onPress={close}>Cancel</Button><Button look="primary" off={setting.off ?? (invalid ? 'Choose a time in the future.' : undefined)} onPress={save}>{selected === 'go' ? 'Turn on' : 'Done'}</Button></>}>
      <div className="permissions">
        {chat && <Segments label="Applies to" choices={[{ id: 'here', name: 'This chat' }, { id: 'all', name: 'All chats' }]}
          value={all ? 'all' : 'here'} onChange={(id) => { setAll(id === 'all') }} />}
        <Choices label="Permissions" hideLabel look="steps" choices={choices.map((one) => one.id === 'go' ? { ...one, note: 'Also called Bypass permissions or Full Access.' } : one)} value={selected} onChange={all ? chooseAll : chooseHere} />
        {selected === 'go' && <>
          <Segments label="Duration" choices={[{ id: 'hour', name: '1 hour' }, { id: 'custom', name: 'Custom…' }, { id: 'always', name: 'Always' }]} value={duration} onChange={setDuration} />
          {duration === 'custom' && <>
            <Choices look="beside" label="Custom duration" hideLabel choices={[{ id: 'for', name: 'For' }, { id: 'until', name: 'Until' }]} value={forTime} onChange={setForTime} />
            {forTime === 'for' ? <div className="permission-time">
              <Field label="Amount" hideLabel inputMode="numeric" value={amount} onChange={setAmount} error={valid ? undefined : 'Enter a positive whole number.'} />
              <Picker label="Unit" none="Choose" value={unit} onChange={setUnit} choices={[{ id: 'minutes', name: 'minutes' }, { id: 'hours', name: 'hours' }, { id: 'days', name: 'days' }]} />
            </div> : <OwnTime value={time} onChange={setTime} read={at} />}
          </>}
          <p className="permission-warning">Agents can delete files and send data without asking you first.</p>
        </>}
        {chat && <>
          <p>{all ? (opened.here == null || opened.here === 'above' ? 'This chat uses its default.' : `This chat keeps “${names[mode(opened.here)]}”.`) : `All chats · ${names[mode(opened.all)]}`}</p>
          {!all && opened.here !== null && opened.here !== 'above' && <Button look="text" off={setting.off} onPress={() => { setting.change('above', before, close) }}>Use default · {names[mode(inherited ?? null)]}</Button>}
          <Button look="text" href={addressOf('/preferences/:page?', { page: 'permissions' }) + group}>{group ? 'Show the default in Permissions' : 'All projects and chats'}</Button>
        </>}
        <Refused what="Permissions unchanged.">{setting.refused}</Refused>
      </div>
    </Dialog>
  )
}

function useChatPermission(row: ChatRow) {
  const { crew } = useBasics()
  const agent = usePrefValue(`chat-context.agent.${String(row.id)}`) ?? row.lead_crew
  const id = typeof agent === 'number' && agent > 0 ? agent : undefined
  const level = useLayers({ chat: row.id, ai: row.ai, project: row.work?.project, agent: id }, base, 'all chats')
  return { ...level, name: crew.find((one) => one.id === id)?.name }
}

export function ChatPermissionDialog({ row, close }: { row: ChatRow; close: () => void }) {
  const { key, raw, name, parent } = useChatPermission(row)
  return <PermissionChoice scope={key} title={name ? `What ${name} can do` : 'What your agent can do'} raw={raw} inherited={parent?.raw ?? null} source={parent?.key ?? ''} chat close={close} />
}

export function ChatPermission({ row, open, notice = false }: { row: ChatRow; open: () => void; notice?: boolean }) {
  const { key, raw, parent } = useChatPermission(row)
  const { work } = row
  const setting = useChange(key, raw, message)
  const hidden = usePrefValue(showPermissions) === false
  const time = useClock((now) => work?.until === undefined ? '' : left(work.until, now), work?.until !== undefined)
  if (!work) return null
  const expired = work.expired || time === 'Go ahead ended'
  const go = !expired && work.mode.startsWith('Go ahead')
  if (notice) return expired && <div className="chat-ask">
    <strong>Go ahead ended</strong><span>Ask me before anything · {work.source}</span>
    {work.source === 'This chat' ? <Button size="snug" off={setting.off} onPress={() => { setting.change('above', raw) }}>Use the project’s setting</Button>
      : <Button size="snug" href={addressOf('/preferences/:page?', { page: 'permissions' })}>Permissions</Button>}
    <Refused what="Permissions unchanged.">{setting.refused}</Refused>
  </div>
  if (hidden && !go) return null
  const elsewhere = !go && work.source === 'This chat' && mode(parent?.raw ?? null) === 'go'
  const codex = 'account' in row.place && row.place.account.program === 'codex'
  const label = expired ? names.ask : go ? `Go ahead · ${time || 'Always'}` : work.mode
  return <Button look="quiet" size="small" onPress={open}>
    <span className={go ? 'permission-warning' : undefined}>{elsewhere ? 'Asks here · Go ahead elsewhere' : label}{go && work.mode.slice(names.go.length)}{work.source && ` · ${work.source}`}{codex && ' · Codex can run commands in its workspace. Extra access still asks.'}</span>
  </Button>
}
