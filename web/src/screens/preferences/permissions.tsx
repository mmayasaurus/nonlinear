import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useClock, when } from '../../parts/ago.tsx'
import { clockNow } from '../../parts/clock.ts'
import type { ReturnTo } from '../../parts/hanging.ts'
import { Goes } from '../chats/keeps-focus.tsx'
import { dayAt } from '../../parts/days.ts'
import { Dialog } from '../../parts/dialog.tsx'
import { Field } from '../../parts/field.tsx'
import { Segments } from '../../parts/segments.tsx'
import type { ChatRow } from '../../wire/ChatRow.ts'
import { OwnTime, readOwnTime } from '../crew/own-time.tsx'
import { focusSetting } from '../shell/settings-find.ts'
import { useWords } from '../shell/router.tsx'
import { settingById, settingsHref } from '../settings/table.ts'
import { ProjectMark } from '../../icons/marks.tsx'
import { Button } from '../../parts/button.tsx'
import { Choices } from '../../parts/choices.tsx'
import { LongList } from '../../parts/long-list.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Switch } from '../../parts/tick.tsx'
import { useBasics, usePreferences, usePrefValue } from '../../store/hooks.tsx'
import type { ProjectView } from '../../wire/ProjectView.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import { conflictKey, useAIs, useChange, useLayers, usePermissionDeadlines, type Level } from '../chats/context.tsx'
import { useChatList } from '../chats/list.ts'
import { PreferencesColumn, PreferencesHead, type Saving, type Written } from './head.tsx'
import './permissions.css'

const base = 'chat-context.work.permission.'
const askSwitch = 'chat-context.ask-switch'
const names = { ask: 'Ask me before anything', risky: 'Ask me for the risky things', go: 'Go ahead' }
export const permissionChoices = [
  { id: 'ask', name: names.ask, note: 'Agents ask before making changes or running commands you haven’t already allowed.' },
  { id: 'risky', name: names.risky, note: 'Agents can read and edit existing files in their own copy of the project. They ask before running commands you haven’t already allowed.' },
  { id: 'go', name: names.go, note: 'Agents can delete files and send data outside this Mac without asking you first.' },
] as const
const mode = (value: JsonValue): keyof typeof names => typeof value === 'number' ? value > clockNow() ? 'go' : 'ask' : value === 'go' || value === 'risky' ? value : 'ask'
const message = 'Permissions changed.'
const defaultLabel = (value: JsonValue, source: string) => `Default · ${names[mode(value)]}, from ${source}`

function ProjectChoices({ project, ais, off, mark }: { project: ProjectView; ais: string[]; off: string | undefined; mark?: boolean }) {
  const { name, color, id } = project
  const [open, show] = useState(false)
  const prefs = usePreferences()
  const exceptions = ais.filter((ai) => {
    const value = prefs.get(base + 'project.' + String(id) + '.ai.' + ai)
    return value != null && value !== 'above'
  })
  return <>
    <PermissionLine name={name} level={{ project: id }} icon={mark && <ProjectMark color={color} size={16} />} off={off}
      byAI={ais.length ? () => { show(true) } : undefined} exceptions={exceptions} />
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
  const setting = useChange(conflictKey, raw, 'Updated how permission conflicts are resolved.')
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
    <p>These permissions apply to each AI across all your accounts.</p>
    <div className="context-setting">
      <span>When project and AI permissions differ</span>
      <Picker label="When project and AI permissions differ" look="plain" caret width={290} none="Use the stricter one"
        off={off ?? setting.off} value={value} onOpenChange={setting.onOpenChange} onChange={setting.change}
        choices={[{ id: 'strict', name: 'Use the stricter one' }, { id: 'project', name: 'Use the project’s setting' }, { id: 'ai', name: 'Use the AI’s setting' }]} />
    </div>
    {ai && project && <Example ai={ai} project={project} />}
    <p>This choice also applies to memory and rule files. A project without its own setting uses the strictest of its teams’ settings. Teams you’ve assigned the agent to can only make that default stricter.</p>
    <Refused what="Setting unchanged.">{setting.refused}</Refused>
  </div>
}

const does = { ask: 'ask first', risky: 'ask about risky things', go: 'go ahead' }
function Example({ ai, project }: { ai: string; project: ProjectView }) {
  const here = useLayers({ project: project.id }, base, 'all chats')
  const there = useLayers({ project: project.id, ai }, base, 'all chats')
  const choice = useLayers({ ai }, base, 'all chats')
  const read = ({ raw, parent }: ReturnType<typeof useLayers>) => mode(raw === null || raw === 'above' ? parent?.raw ?? null : raw)
  const inherited = here.raw === 'above' || here.raw === null
  const team = inherited && here.parent?.key.startsWith(base + 'team.') ? here.parent.source : undefined
  return <p className="permission-example">For example, {ai} is set to {does[read(choice)]}. <Words>{project.name}</Words> {inherited && !team ? 'uses the default' : `uses “${names[read(here)]}”`}{team && <> from <Words>{team}</Words></>}. In this project, {ai} will {does[read(there)]}.</p>
}

function PermissionLine({ level, name, off, icon, byAI, exceptions }: { level: Level; name: string; off: string | undefined; icon?: ReactNode; exceptions?: string[]; byAI?: (() => void) | undefined }) {
  const { key, raw, parent, blocked } = useLayers(level, base, 'all chats')
  const setting = useChange(key, raw, message)
  const [open, show] = useState(false)
  const inherited = parent && defaultLabel(parent.raw, parent.source)
  const current = raw === null || raw === 'above' ? 'above' : mode(raw)
  return (
    <div className="context-setting permission-line" data-setting={key} data-key={level.chat ?? level.project ?? level.team ?? level.agent}>
      <span>{icon}<Words>{name}</Words></span>
      {byAI && !!exceptions?.length && <Button look="text" size="small" onPress={byAI}>By AI · {exceptions.join(', ')}</Button>}
      {blocked ? <span>{names.ask} ({blocked})</span> : <>
        <Duration value={raw} open={() => { show(true) }} off={off} />
        {open && <PermissionChoice scope={key} title={name} raw={raw} parent={parent} close={() => { show(false) }} />}
        <Picker label={name} look="plain" none="Default" caret width={310} off={off ?? setting.off}
          value={current} onOpenChange={setting.onOpenChange} onChange={(next) => {
            if (next === 'go') show(true)
            else if (next === 'ai') byAI?.()
            else setting.change(next)
          }}
          choices={[{ id: 'above', name: inherited ?? 'Default' }, ...permissionChoices.map(({ id, name }) => ({ id, name })),
            ...byAI ? [{ id: 'ai', name: 'Set permissions by AI…' }] : []]} />
      </>}
      <Refused what="Permissions unchanged.">{setting.refused}</Refused>
    </div>
  )
}

export function ProjectPermission({ project }: { project: ProjectView }) {
  const { ais, off } = useAIs()
  if (off) return <span role="status">{off}</span>
  return <ProjectChoices project={project} ais={ais} off={off} />
}

function Group({ name, children, count, unit, setting }: { name: string; children: ReactNode; count?: number; unit?: string; setting?: string }) {
  return <section className="permission-group" data-setting={setting} tabIndex={-1}><header><h3>{name}</h3>
    {!!count && <span>{String(count)} {unit}{count === 1 ? ' uses its own settings' : 's use their own settings'}</span>}
  </header><div>{children}</div></section>
}

/** Settings, Permissions. `folders`: the last part, "Folders that name an agent". */
export function Permissions({ folders, saving, written }: { folders?: ReactNode; saving?: Saving | undefined; written?: Written | undefined }) {
  const [open, show] = useState(false)
  const { projects, teams, crew } = useBasics()
  const prefs = usePreferences()
  const asking = prefs.get(askSwitch) ?? null
  const switching = useChange(askSwitch, asking, message)
  const requested = [...prefs].flatMap(([key, value]) => key.startsWith(base + 'chat.') && value != null && value !== 'above' ? [Number(key.slice((base + 'chat.').length))] : [])
  const { answer, pending, problem, more } = useChatList('', requested)
  const live = {
    chat: new Set(answer?.chats.map(({ id }) => id)),
    agent: new Set(crew.map(({ id }) => id)),
    project: new Set(projects.map(({ id }) => id)),
    team: new Set(teams.map(({ id }) => id)),
  }
  const overrides = requested.filter((id) => live.chat.has(id))
  const { ais, showByAI, off } = useAIs()
  const [group] = useWords('group')
  const [named] = useWords('setting')
  const panel = useRef<HTMLDivElement>(null)
  const focused = useRef('')
  useEffect(() => {
    if (!group) focused.current = ''
    if (!group || focused.current === group || !panel.current || off === 'Loading…') return
    if (focusSetting(panel.current, { id: base + group, name: '' })) focused.current = group
  }, [group, off])
  const all = base + 'all'
  // Trash retains revoked settings for recovery. Match the server’s live snapshot.
  const exceptions = { project: new Set<number>(), team: new Set<number>(), agent: new Set<number>() }
  const saved = Object.fromEntries([...prefs].filter(([key, value]) => {
    if (!key.startsWith(base) || value === 'above' || value === null) return false
    const [kind, number] = key.slice(base.length).split('.')
    if (kind === 'all' || kind === 'ai') return true
    if (kind !== 'chat' && kind !== 'agent' && kind !== 'team' && kind !== 'project') return false
    const id = Number(number)
    if (!live[kind].has(id)) return false
    if (kind !== 'chat') exceptions[kind].add(id)
    return true
  }))
  function list(kind: keyof typeof exceptions) {
    const ids = exceptions[kind]
    return {
      first: ids.size + 10,
      keep: ({ id }: { id: number }) => ids.has(id),
      chosen: ({ id }: { id: number }) => group === kind + '.' + String(id),
    }
  }
  usePermissionDeadlines(Object.values(saved).filter((value) => typeof value === 'number'))
  const loading = problem ?? (!answer || pending.length ? 'Loading chats…' : undefined)
  const count = Object.keys(saved).length - Number(all in saved)
  const raw = saved[all] ?? null
  const setting = useChange(all, raw, message)
  const apply = useChange(base + 'apply', saved, 'Permissions applied to all chats.')
  return (
    <div className="prefs">
      <PreferencesHead on="permissions" saving={saving} written={written} />
      <PreferencesColumn label="Settings, Permissions" place="permissions">
        {/* Until the AIs are known, nobody can say that "By AI" isn't there. */}
        <div className="permissions" ref={panel} aria-busy={off === 'Loading…' || undefined}>
          <div className="context-setting">
            <h2>What agents can do without asking</h2>
            <Button off={off ?? apply.off ?? loading ?? (count === 0 ? 'There are no exceptions to replace.' : undefined)}
              onPress={() => { apply.change(raw, saved) }}>Apply to all…</Button>
          </div>
          {off && <p role="status">Permissions · {off}</p>}
          <Refused what="Permissions unchanged.">{apply.refused ?? setting.refused}</Refused>
          <div data-setting="permissions"><Choices label="All chats" look="steps" choices={permissionChoices} value={mode(raw)} off={off ?? setting.off}
            onChange={(next) => { if (next === 'go') show(true); else setting.change(next, raw) }} /></div>
          <Duration value={raw} open={() => { show(true) }} off={off} />
          {open && <PermissionChoice scope={all} title="Permissions for all chats" raw={raw} close={() => { show(false) }} />}
          <p>Some AI programs call Go ahead “Bypass permissions” or “Full Access.”</p>
          <p>Codex asks separately for access to your project folder. Once you allow it, Codex can edit files and run commands there without asking, even after Go ahead ends. It can also read files outside the folder. It always asks for extra access.</p>
          <div className="context-setting" data-setting="chat-context.ask-switch">
            <Switch label="Ask before switching AIs or accounts in project chats" isSelected={asking !== false} off={off ?? switching.off}
              onChange={(next) => { switching.change(next, asking) }} />
            <Refused what="Permissions unchanged.">{switching.refused}</Refused>
          </div>
          {/* Without a second AI there is nothing to choose. Whoever comes for it reads why. */}
          {showByAI ? <ByAI ais={ais} off={off} /> : named === 'by-ai' && off !== 'Loading…' && (
            <section className="permission-group" data-setting="by-ai" tabIndex={-1}><header><h3>By AI</h3></header><p>{settingById('by-ai')?.ifMissing}</p></section>
          )}
          {projects.length > 0 && <Group name="Projects" setting="permission-projects" count={exceptions.project.size} unit="project">
            <LongList label="Projects" rows={projects} {...list('project')}>{(shown) => shown.map((project) => (
              <ProjectChoices key={project.id} project={project} ais={ais} off={off} mark />
            ))}</LongList>
          </Group>}
          <Refused what="Couldn’t load chats.">{problem}</Refused>
          <Group name="Chats" setting="permission-chats" count={overrides.length} unit="chat">
            {!!answer?.chats.length && <LongList label="Chats" rows={answer.chats} keep={({ id }) => overrides.includes(id)} onMore={more}
            {...(answer.total !== undefined && { total: answer.total })}>{(shown) => shown.map((row) => {
            const agent = prefs.get(`chat-context.agent.${String(row.id)}`) ?? row.lead_crew
            return <PermissionLine key={row.id} name={row.name || `Chat ${String(row.id)}`} off={off}
              level={{ chat: row.id, ai: row.ai, agent: typeof agent === 'number' && agent > 0 ? agent : undefined, project: row.work?.project }} />
          })}</LongList>}
          </Group>
          {teams.length > 0 && <Group name="Teams" setting="permission-teams" count={exceptions.team.size} unit="team">
            <LongList label="Teams" rows={teams} {...list('team')}>{(shown) => shown.map(({ id, name }) => (
              <PermissionLine key={id} name={name} level={{ team: id }} off={off} />
            ))}</LongList>
          </Group>}
          {crew.length > 0 && <Group name="Agents" setting="permission-agents" count={exceptions.agent.size} unit="agent">
            <LongList label="Agents" rows={crew} {...list('agent')}>{(shown) => shown.map(({ id, name }) => (
              <PermissionLine key={id} name={name} level={{ agent: id }} off={off} />
            ))}</LongList>
          </Group>}
        </div>
        {folders && <div className="permission-folders">{folders}</div>}
      </PreferencesColumn>
    </div>
  )
}

const hour = 3_600_000
// jiff::Timestamp::MAX reserves room for time zone offsets.
const lastTime = 253_402_207_200_999
const tooLate = 'That’s too far ahead. Choose a time on or before 30 December 9999 at 22:00 UTC.'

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

function PermissionChoice({ scope, title, raw, parent, chat, close }: {
  scope: string; title: string; raw: JsonValue; parent?: ReturnType<typeof useLayers>['parent']; chat?: boolean; close: () => void
}) {
  const [all, setAll] = useState(false)
  const prefs = usePreferences()
  const defaults = prefs.get(base + 'all') ?? null
  const inherited = parent?.raw ?? null
  // Show the default below, leaving every choice available to set for this chat.
  const hereMode = raw === null || raw === 'above' ? null : mode(raw)
  const [opened, setOpened] = useState(() => ({
    here: raw, all: defaults, hereMode, inherited,
    allMode: mode(defaults),
  }))
  const initial = chat && opened.hereMode === null ? opened.inherited : opened.here
  const [here, chooseHere] = useState(() => chat && mode(initial) !== 'go' ? opened.hereMode : 'go')
  const [everywhere, chooseAll] = useState(opened.allMode)
  type Length = 'hour' | 'custom' | 'always' | 'keep'
  const [durations, setDurations] = useState(() => {
    const start = (value: JsonValue): Length => value === 'go' ? 'always' : mode(value) === 'go' ? 'keep' : 'hour'
    return { here: start(initial), all: start(defaults) }
  })
  const place = all ? 'all' : 'here'
  const duration = durations[place]
  const [forTime, setForTime] = useState<'for' | 'until'>('for')
  const [amount, setAmount] = useState('30')
  const [unit, setUnit] = useState<'minutes' | 'hours' | 'days'>('minutes')
  const [time, setTime] = useState(() => ({ day: dayAt(Date.now()), text: '' }))
  const now = useClock((n) => n, true)
  const at = readOwnTime(time, 'ahead', now)
  const selected = all ? everywhere : here
  const before = all ? opened.all : opened.here
  const setting = useChange(all ? base + 'all' : scope, before, message)
  // Keep the draft, but compare a retry with the value the other window saved.
  if (setting.refused && before !== (all ? defaults : raw)) {
    setOpened(all ? { ...opened, all: defaults, allMode: mode(defaults) }
      : { ...opened, here: raw, hereMode })
  }
  function cancel() {
    if (setting.isSaving) return
    setting.forget()
    close()
  }
  const own = opened.here !== null && opened.here !== 'above'
  const inheritedScope = parent?.key.slice(base.length).split('.ai.')[0]
  const group = inheritedScope && inheritedScope !== 'all' && !all ? '?group=' + encodeURIComponent(inheritedScope) : ''
  const length = Number(amount) * { minutes: hour / 60, hours: hour, days: 24 * hour }[unit]
  const far = forTime === 'until' ? 'at' in at && at.at > lastTime : now + length > lastTime
  const amountError = far ? tooLate : /^\d+$/.test(amount) && length > 0 ? undefined : 'Enter a whole number greater than zero.'
  const error = forTime === 'for' ? amountError : far ? tooLate : 'at' in at ? undefined : 'Choose a time in the future.'
  const invalid = selected === 'go' && duration === 'custom' ? error : undefined
  const current = all ? opened.all : initial
  const deadline = typeof current === 'number' && (current > now || duration === 'keep') ? current : undefined
  const fixed = duration === 'keep' ? current : duration === 'always' ? 'go'
    : duration === 'custom' && forTime === 'until' && 'at' in at ? at.at : undefined
  const keep = selected === 'go' && fixed === current
  function save() {
    if (setting.isSaving) return
    if (invalid !== undefined) return
    if (keep || selected === null || (selected !== 'go' && selected === (all ? opened.allMode : opened.hereMode))) {
      cancel()
      return
    }
    const value = selected === 'go' ? fixed ?? Date.now() + (duration === 'hour' ? hour : length) : selected
    if (value === before) cancel()
    else setting.change(value, before, close)
  }
  return (
    <Dialog isOpen stays={setting.isSaving} onClose={cancel} width={448} title={all ? 'Permissions for all chats' : title}
      actions={<><Button off={setting.off} onPress={cancel}>Cancel</Button><Button look="primary" off={setting.off ?? invalid} onPress={save}>{keep ? 'Keep' : selected === 'go' ? 'Turn on' : 'Done'}</Button></>}>
      <div className="permissions" inert={setting.isSaving}>
        {chat && <Segments label="Applies to" choices={[{ id: 'here', name: 'This chat' }, { id: 'all', name: 'All chats' }]}
          value={all ? 'all' : 'here'} onChange={(id) => { setAll(id === 'all') }} />}
        <Choices label="Permissions" hideLabel look="steps" choices={permissionChoices.map((one) => one.id === 'go' ? { ...one, note: 'Some AI programs call this “Bypass permissions” or “Full Access.”' } : one)} value={selected} onChange={all ? chooseAll : chooseHere} />
        {selected === 'go' && <>
          <Segments<Length> label="Duration" choices={[
            ...deadline === undefined ? [] : [{ id: 'keep' as const, name: deadline <= now ? 'Go ahead ended' : 'Until ' + when(deadline, now, dayAt(deadline) === dayAt(now) ? 'time' : 'at') }],
            { id: 'hour', name: '1 hour' }, { id: 'custom', name: 'Custom…' }, { id: 'always', name: 'Always' },
          ]} value={duration} onChange={(next) => { setDurations({ ...durations, [place]: next }) }} />
          {duration === 'custom' && <>
            <Choices look="beside" label="Custom duration" hideLabel choices={[{ id: 'for', name: 'For' }, { id: 'until', name: 'Until' }]} value={forTime} onChange={setForTime} />
            {forTime === 'for' ? <div className="permission-time">
              <Field label="Amount" hideLabel inputMode="numeric" value={amount} onChange={setAmount} error={amountError} />
              <Picker label="Unit" none="Choose" value={unit} onChange={setUnit} choices={[{ id: 'minutes', name: 'minutes' }, { id: 'hours', name: 'hours' }, { id: 'days', name: 'days' }]} />
            </div> : <OwnTime value={time} onChange={setTime} read={far ? { wrong: tooLate } : at} />}
          </>}
          <p className="permission-warning">{permissionChoices[2].note}</p>
        </>}
        {chat && <>
          {all ? <p>{own ? `This chat will still use “${names[mode(opened.here)]}”.` : 'This chat follows the default permissions.'}</p>
            : !own && parent ? <p><Words>{defaultLabel(inherited, parent.source)}</Words></p>
              : <p>All chats · {names[mode(opened.all)]}</p>}
          {!all && own && <Button look="text" off={setting.off} onPress={() => { setting.change('above', before, close) }}>Use default · {names[mode(inherited)]}</Button>}
          <Button look="text" href={settingsHref('permissions') + group}>{group ? 'Show the default in Permissions' : 'Show all permissions'}</Button>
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
  const { key, raw, name, parent, blocked } = useChatPermission(row)
  if (blocked) return <Dialog title="Permissions" isOpen close="Close" onClose={close} width={448}>
    <p>{names.ask} ({blocked}). {blocked === 'retired agent' ? 'In chat settings, choose another agent under “Use this agent’s settings.”' : 'Restore the project to change permissions.'}</p>
  </Dialog>
  return <PermissionChoice scope={key} title={name ? `Permissions for ${name}` : 'Permissions'} raw={raw} parent={parent} chat close={close} />
}

export function ChatPermission({ row, open, notice }: { row: ChatRow; open: () => void; notice?: ReturnTo }) {
  const { key, raw, parent } = useChatPermission(row)
  const { work } = row
  const setting = useChange(key, raw, message)
  const time = useClock((now) => work?.until === undefined ? '' : left(work.until, now), work?.until !== undefined)
  if (!work) return null
  const expired = work.expired || time === 'Go ahead ended'
  const go = !expired && work.mode.startsWith('Go ahead')
  const own = work.source === 'This chat' && raw !== null && raw !== 'above'
  if (notice) return expired && <Goes returnTo={notice}><div className="chat-ask">
    <strong>Go ahead ended</strong><span>{names.ask}{work.source && <> · <Words>{work.source}</Words></>}</span>
    {own ? <Button size="snug" off={setting.off} onPress={() => { setting.change('above', raw) }}>Use default</Button>
      : <Button size="snug" href={settingsHref('permissions')}>Permissions</Button>}
    <Refused what="Permissions unchanged.">{setting.refused}</Refused>
  </div></Goes>
  const elsewhere = !go && own && mode(parent?.raw ?? null) === 'go'
  const codex = 'account' in row.place && row.place.account.program === 'codex'
  const label = expired ? names.ask : go ? `Go ahead · ${time || 'Always'}` : work.mode
  return <Button look="quiet" size="small" onPress={open}>
    <span className={go ? 'permission-warning' : undefined}>{elsewhere ? 'Go ahead is off for this chat but on by default' : label}{go && work.mode.slice(names.go.length)}{!elsewhere && work.source && <> · <Words>{work.source}</Words></>}{codex && ' · Codex can run commands in its workspace without asking. It always asks for extra access.'}</span>
  </Button>
}
