import { useCallback, useState, type ReactNode } from 'react'
import { StatusMark } from '../../icons/marks.tsx'
import { Ago } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { copyHere } from '../../parts/copy.ts'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { useNextLine } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { Segments } from '../../parts/segments.tsx'
import { Settings, SettingsLine } from '../../parts/settings.tsx'
import type { SeenOn } from '../../wire/SeenOn.ts'
import type { ToolAccount } from '../../wire/ToolAccount.ts'
import type { ToolInventory } from '../../wire/ToolInventory.ts'
import type { ToolQuestion } from '../../wire/ToolQuestion.ts'
import type { ToolRow } from '../../wire/ToolRow.ts'
import { CrewScreen } from '../crew/head.tsx'
import { programs } from '../crew/words.ts'
import { AsNamed } from '../said/folder-name.tsx'
import { counted } from '../said/said.ts'
import { MoreOptions } from '../team/step.tsx'
import './tools.css'

const tabs = [{ id: 'tools', name: 'Tools' }, { id: 'skills', name: 'Skills' }] as const
type Tab = (typeof tabs)[number]['id']
interface Props {
  inventory: ToolInventory
  accountsHref: string
  tab: Tab
  onTab: (tab: Tab) => void
  checking: boolean
  onCheck: () => void
  off: string | undefined
  problem: string | undefined
  answers: (question: ToolQuestion) => ReactNode
}

const state = { on: 'On', off: 'Off', signed_out: 'Signed out', not_known: 'Not known' }
const kind = { tool: 'MCP server', connector: 'Connector', plug_in: 'Plug-in', skill: 'Skill' }

function source(on: SeenOn) {
  const { at } = on
  if (at === 'folder') return on.plugin ? 'In a plug-in' : 'In the program’s folder'
  if (at === 'shared_folder') return 'In the shared skills folder'
  if (at === 'not_said') return 'Location unknown'
  if ('address' in at) {
    const { host, port } = at.address
    return <AsNamed>{port === 443 || port === 80 ? host : `${host}:${String(port)}`}</AsNamed>
  }
  return <>On this Mac · <AsNamed>{at.program.file}</AsNamed>{on.version !== null && <> · <AsNamed>{on.version}</AsNamed></>}</>
}

function detail(row: ToolRow, accounts: ToolAccount[], id: number) {
  if (row.missing.includes(id)) return 'Not listed'
  if (row.kind === 'plug_in') {
    const first = row.on[0]
    const program = first && accounts[first.account]?.program
    if (program && program !== accounts[id]?.program) return `Only for ${programs[program].title}`
  }
  if (row.on.every((on) => on.in_folder)) return 'Only in one folder'
  return 'Not known'
}

// Never put a name, address or argument from another program into a command.
function SetUp({ account, off, returnTo }: { account: ToolAccount; off: boolean; returnTo: ReturnTo }) {
  const [copied, setCopied] = useState<boolean>()
  const { program } = account
  const line = program === 'kimi' ? '/mcp-config'
    : !off && (program === 'claude' || program === 'codex' || program === 'antigravity' || program === 'grok')
      ? `${programs[program].command} mcp add --help` : undefined
  return (
    <div className="tools-account" ref={useGoesAway<HTMLDivElement>(returnTo)}>
      <strong><AsNamed>{account.label}</AsNamed></strong>
      <p>{off ? 'Turn the server on in this account’s MCP settings.' : 'Add the server to this account with the settings from its maker.'}</p>
      {line && <>
        <p>{program === 'kimi' ? 'Open MCP settings in Kimi Code' : 'For setup help in Terminal'} · <code>{line}</code></p>
        <Button size="small" look="text" label={`${copied ? 'Copied' : 'Copy'} instructions for ${account.label}`} onPress={() => {
          copyHere(line).then(() => { setCopied(true) }, () => { setCopied(false) })
        }}>{copied ? 'Copied' : 'Copy'}</Button>
        {copied === false && <p role="alert">Couldn’t copy the line. Select it and press ⌘C.</p>}
      </>}
    </div>
  )
}

function SetupHelp({ name, accounts, add, off, returnTo }: {
  name: string
  accounts: ToolAccount[]
  add: Set<number>
  off: Set<number>
  returnTo: ReturnTo
}) {
  const [help, setHelp] = useState(false)
  return (
    <div ref={useGoesAway<HTMLDivElement>(returnTo)}>
      <Button size="small" look="text" label={`Use it everywhere: ${name}`} aria-expanded={help} onPress={() => { setHelp(!help) }}>Use it everywhere</Button>
      {help && <>
        <p>Set up each account separately, then choose Check now here.</p>
        {accounts.map((account, id) => (add.has(id) || off.has(id)) && (
          <SetUp key={JSON.stringify([account.label, account.program, off.has(id)])} account={account} off={off.has(id)} returnTo={returnTo} />
        ))}
      </>}
    </div>
  )
}

function Entry({ row, accounts }: { row: ToolRow; accounts: ToolAccount[] }) {
  const [open, setOpen] = useState(false)
  const button = useGoesAway<HTMLButtonElement>()
  const on = new Set(row.on.filter((one) => one.state === 'on' && !one.in_folder).map((one) => one.account))
  const unknown = accounts.filter((_, id) => detail(row, accounts, id) === 'Not known' && !row.on.some((one) => one.account === id)).length
  const folder = row.on.every((one) => one.in_folder)
  const off = new Set(row.on.filter((one) => one.state === 'off' && !one.in_folder && !on.has(one.account)).map((one) => one.account))
  const add = new Set(row.missing)
  if (!folder) {
    for (const one of row.on) {
      if (one.in_folder && !accounts[one.account]?.unknown.includes(row.kind)
        && !row.on.some((other) => other.account === one.account && !other.in_folder)) add.add(one.account)
    }
  }
  const missing = add.size > 0 || off.size > 0
  const first = row.on[0]
  const only = first && accounts[first.account]
  // One alias can be off while another on the very same account still works.
  const needsHelp = row.on.find((one) => !one.in_folder && !on.has(one.account))
  const account = needsHelp && accounts[needsHelp.account]
  const versions = new Set(row.on.flatMap((one) => one.version === null ? [] : [one.version]))
  const summary = () => {
    if (folder) return 'Only in one folder'
    if (needsHelp && account) return <>{state[needsHelp.state]} on <AsNamed>{account.label}</AsNamed></>
    if (on.size === accounts.length) return on.size === 1 ? 'On your account' : `On all ${String(on.size)} accounts`
    if (row.kind === 'plug_in' && only && !missing && !unknown) return `Only for ${programs[only.program].title}`
    const names = accounts.filter((_, i) => on.has(i)).map((one) => one.label)
    return <>On {on.size} of {accounts.length} accounts{names.length > 0 && <> · <AsNamed>{names.join(', ')}</AsNamed></>}{unknown > 0 && <>. Not known for {unknown}.</>}</>
  }
  return (
    <SettingsLine
      name={<AsNamed>{row.name}</AsNamed>} id={row.id} beside={<span className="tools-kind">{kind[row.kind]}</span>}
      mark={<StatusMark kind={folder ? 'todo' : missing ? 'progress' : on.size === accounts.length ? 'done' : 'todo'} silent />}
      state={<>{summary()}{versions.size > 1 && ' · Different versions'}</>}
      action={
        <Button
          ref={button} look="quiet" size="small" aria-expanded={open} again
          label={`${open ? 'Hide' : 'Show'} accounts for ${row.name}`}
          onPress={() => { setOpen(!open) }}
        >{open ? 'Hide accounts' : 'Show accounts'}</Button>
      }
    >
      {open && (
        <div className="tools-open">
          {accounts.map((account, id) => {
            const entries = row.on.filter((one) => one.account === id)
            return (
              <div key={account.label} className="tools-account">
                <strong><AsNamed>{account.label}</AsNamed></strong> · <Words>{programs[account.program].title}</Words>
                {entries.length === 0 && <p>{detail(row, accounts, id)}</p>}
                {entries.map((one, i) => (
                  <p key={i}>
                    {state[one.state]}{one.in_folder && ' in one folder'} · {source(one)}
                    {one.name !== row.name && <> · <AsNamed>{one.name}</AsNamed></>}
                    {one.from && <> · From <Words>{one.from === 'cursor' ? 'Cursor' : programs[one.from.program].title}</Words></>}
                    {one.plugin && <> · Plug-in <AsNamed>{one.plugin}</AsNamed></>}
                    {one.has_secret && ' · Private settings hidden'}
                  </p>
                ))}
                {entries.length > 0 && <p>{account.agents.length ? <>Agents on this account · <AsNamed>{account.agents.join(', ')}</AsNamed></> : 'No agents on this account.'}</p>}
              </div>
            )
          })}
          {missing && row.kind === 'tool' && (
            <SetupHelp name={row.name} accounts={accounts} add={add} off={off} returnTo={() => button.current} />
          )}
        </div>
      )}
    </SettingsLine>
  )
}

export function Answers({ question: { pair, first, second }, refused, saving, off, onAnswer, isOwn }: {
  question: ToolQuestion
  refused: string | undefined
  saving: boolean
  off: string | undefined
  isOwn?: () => boolean
  onAnswer: (same: boolean | null) => void
}) {
  const change = !first || !second ? 'Clear answer' : pair.same ? 'No, two tools' : 'Yes, same'
  const named = (words: string) => `${words}: ${[first, second].flatMap((one) => one?.name ?? []).join(' and ') || 'two tools not found'}`
  return (
    <span className="tools-answers" ref={useGoesAway<HTMLSpanElement>(undefined, isOwn)}>
      <Button size="small" label={named(change)} off={off} isPending={saving} onPress={() => { onAnswer(change === 'Clear answer' ? null : !pair.same) }}>{change}</Button>
      {pair.same === null && <Button size="small" label={named('No, two tools')} off={off} isPending={saving} onPress={() => { onAnswer(false) }}>No, two tools</Button>}
      {refused !== undefined && <span role="alert">{refused}</span>}
    </span>
  )
}

function Comparison({ question, accounts, answers }: { question: ToolQuestion; accounts: ToolAccount[]; answers: Props['answers'] }) {
  const { pair, first, second } = question
  const a = first?.at
  const b = second?.at
  const describe = (one: SeenOn | null) => one === null ? 'Tool not found in this check.' : <><AsNamed>{accounts[one.account]?.label ?? ''}</AsNamed> · <AsNamed>{one.name}</AsNamed> · {source(one)}</>
  return (
    <SettingsLine name={pair.same === null ? 'Are these the same?' : pair.same ? 'Same tool' : 'Separate tools'} action={answers(question)} isNow>
      <p>{describe(first)}</p>
      <p>{describe(second)}</p>
      {(!first || !second) && <p>This answer can still affect how other tools are grouped.</p>}
      {typeof a === 'object' && typeof b === 'object' && <>
        {'address' in a && 'address' in b && a.address.host === b.address.host && <p>The addresses differ. Paths and private settings stay hidden.</p>}
        {'program' in a && 'program' in b && a.program.file === b.program.file && <p>The commands differ. Only the program name is shown.</p>}
      </>}
      {pair.same === null && <p>Your answer changes how these tools appear in this list.</p>}
    </SettingsLine>
  )
}

const PART = 100

/** All of them, a hundred at a time: the next ones come before somebody gets to the end. */
function Entries({ rows, accounts }: { rows: readonly ToolRow[]; accounts: ToolAccount[] }) {
  const [many, setMany] = useState(PART)
  const watch = useCallback((end: HTMLLIElement) => {
    const near = new IntersectionObserver(([it]) => { if (it?.isIntersecting) setMany((now) => now + PART) }, { root: end.closest('.settings'), rootMargin: '800px' })
    near.observe(end)
    return () => { near.disconnect() }
  }, [])
  return (
    <>
      {rows.slice(0, many).map((row) => <Entry key={row.id} row={row} accounts={accounts} />)}
      {many < rows.length && <li key={many} ref={watch} aria-hidden="true" />}
    </>
  )
}

function AccountActions({ children }: { children: ReactNode }) {
  return <div className="tools-actions" ref={useGoesAway<HTMLDivElement>()}>{children}</div>
}

export function ToolsPage({ inventory, accountsHref, tab, onTab, checking, onCheck, problem, off, answers }: Props) {
  const { accounts, rows, questions, at } = inventory
  const lines = useNextLine()
  const skills = tab === 'skills'
  const shown = rows.filter((row) => (row.kind === 'skill') === skills)
  const folder: ToolRow[] = []
  const main: ToolRow[] = []
  for (const row of shown) {
    if (row.on.every((on) => on.in_folder)) folder.push(row)
    else main.push(row)
  }
  if (main.length === 0) {
    for (const row of folder) main.push(row)
    folder.length = 0
  }
  const have = new Set(shown.flatMap((row) => row.on.map((on) => on.account))).size
  const concern = (row: ToolRow) => row.on.some((on) => on.state !== 'on') ? 0 : row.missing.length ? 1 : 2
  main.sort((a, b) => concern(a) - concern(b) || a.name.localeCompare(b.name))
  const unknown = accounts.filter((account) => account.unknown.some((k) => skills ? k === 'skill' : k === 'tool' || k === 'plug_in'))
  const pending = skills ? [] : questions.filter(({ pair }) => pair.same === null)
  const answered = skills ? [] : questions.filter(({ pair }) => pair.same !== null)
  const more = answered.length + folder.length
  const compare = (one: ToolQuestion) => <Comparison key={one.pair.one + one.pair.other} question={one} accounts={accounts} answers={answers} />
  const action = accounts.length > 0 && (
    <AccountActions>
      <Segments label="Show" choices={tabs} value={tab} onChange={onTab} />
      <Button look="text" data-setting="check-tools" off={off} isPending={checking} onPress={onCheck}>Check now</Button>
    </AccountActions>
  )
  return (
    <CrewScreen page="tools" action={action}>
      <Settings
        label={skills ? 'Skills' : 'Tools and plug-ins'} place={tab} lines={lines}
        intro={accounts.length > 0 && <>
          {shown.length > 0 && <>{skills ? counted(shown.length, 'skill') : counted(shown.length, 'tool or plug-in', 'tools and plug-ins')} in {counted(have, 'account')}. </>}
          {skills ? 'Skills stay in their accounts. They’re grouped here by folder name, so the guides may differ.' : 'Tools are also called MCP servers. A plug-in can include tools and skills.'}
          {' '}Check now reads local settings again. It starts nothing and doesn’t check sign-ins.
        </>}
        foot={accounts.length > 0 && <>Checked <Ago at={at} />. These lists show what’s configured. Online connectors and project settings may be missing.</>}
      >
        {problem !== undefined && <li className="tools-note" role="alert">{problem}</li>}
        {!accounts.length && (
          <SettingsLine
            name="Add an AI account to see its tools and skills."
            action={<AccountActions><Button href={accountsHref}>AI accounts</Button></AccountActions>}
          />
        )}
        {accounts.length > 0 && shown.length === 0 && (
          <SettingsLine name={skills ? 'No skills found' : 'No tools or plug-ins found'} state={unknown.length ? 'Some lists couldn’t be read.' : 'Check your AI program’s settings, then choose Check now.'} />
        )}
        {unknown.map((account) => (
          <SettingsLine key={account.label} name={account.label} state={`Some ${skills ? 'skills' : account.unknown.flatMap((k) => k === 'tool' ? 'tools' : k === 'plug_in' ? 'plug-ins' : []).join(' or ')} may be missing`}>
            <p>Nonlinear couldn’t read the whole list. Check it in <Words>{programs[account.program].title}</Words>.</p>
          </SettingsLine>
        ))}
        {pending.map(compare)}
        <Entries key={tab} rows={main} accounts={accounts} />
        {more > 0 && (
          <li className="tools-more">
            <MoreOptions key={tab} count={more} about={[answered.length > 0 && 'Your answers', folder.length > 0 && 'In one folder'].filter(Boolean).join(' · ')}>
              <ul>
                {answered.map(compare)}
                <Entries rows={folder} accounts={accounts} />
              </ul>
            </MoreOptions>
          </li>
        )}
      </Settings>
    </CrewScreen>
  )
}
