import { MenuItem } from '../../parts/actions/offer.tsx'
import { activeScreen, usePaneSize } from '../../parts/panes/active.ts'
import { Actions } from '../../parts/actions/actions.tsx'
import { SeveralAgents } from '../../parts/actions/agent.tsx'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { Ago, useClock, When } from '../../parts/ago.tsx'
import { offToWrite } from '../../parts/away.ts'
import { Button } from '../../parts/button.tsx'
import type { Drafting, Sending } from '../../parts/drafts.ts'
import { Empty } from '../../parts/empty.tsx'
import { restKeys, type ReturnTo } from '../../parts/hanging.ts'
import { useNextLine } from '../../parts/lines.ts'
import { Leads } from '../../parts/link.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Tick } from '../../parts/tick.tsx'
import { accountChoices, AskAccounts, HowItRuns } from './account-state.tsx'
import { listed } from '../../parts/listed.ts'
import { Words } from '../../parts/long-words.tsx'
import { bringIntoSight } from '../../parts/scrolled.ts'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import { agentOfDraft, isWritingAbout } from './agent-draft.ts'
import { roomHref } from '../rooms/words.ts'
import { AgentMenu } from './agent-menu.tsx'
import { FoldersCard, type FoldersCardProps } from './folders-page.tsx'
import { CrewScreen } from './head.tsx'
import { HeardAt } from './heard.tsx'
import { No } from './no.tsx'
import type { AccountView } from '../../wire/AccountView.ts'
import type { CrewMember } from '../../wire/CrewMember.ts'
import type { RetiredView } from '../../wire/RetiredView.ts'
import type { CrewLinks } from './types.ts'
import { doingNow } from './words.ts'

export interface CrewPageProps {
  /** In the order in which they stand. */
  members: readonly CrewMember[]
  running?: ReadonlyMap<number, string>
  tasks?: (agent: CrewView) => ReactNode
  total?: string
  countsProblem?: string | undefined
  retired: readonly RetiredView[]
  accounts: readonly AccountView[]
  links: CrewLinks
  /** Those that were asked to stop and haven't stopped yet, by the numbers of their `CrewView`. */
  askedToStop?: readonly number[]
  /** Whose work is open beside the list: the number of a `CrewView`. */
  chosen?: number | null
  /** That work: a `WorkStrip`. */
  beside?: ReactNode
  contextSettings?: ReactNode
  onContext?: (crew: CrewView) => void
  /** The drafts of the page: what somebody wrote in the form about an agent and didn't save. */
  writing: Drafting
  /** What the page's `useThrowAway` gave, if a form over it throws words away too. */
  drop?: ((name: string) => void) | undefined
  onMove?: (agents: CrewView[], account: AccountView, done: () => void) => void
  onAskAgain?: () => void
  moving?: boolean
  moveRefused?: string | undefined
  onMoveChanged?: () => void
  onAdd: () => void
  onChange: (crew: CrewView) => void
  onShowSignOn: (crew: CrewView) => void
  paused?: ReactNode
  onPause?: (crew?: CrewView) => void
  onTakeBack?: (crew: CrewView) => void
  onRetire: (crew: CrewView) => void
  onBringBack: (gone: RetiredView) => void
  /** How far that has come, for each agent by its number. `isSaving` is set in the same moment
      as `onBringBack` is called. A no stands on the line of that agent until it is sent again.
      Drop it when the agent isn't retired any more: else it stands there the next time. */
  bringingBack?: Readonly<Record<number, Sending>>
  /** How it stands with "Names in folders", the page behind this one, and where that is. */
  folders?: FoldersCardProps | undefined
  off?: string | undefined
}

/** The crew: who is on shift, what each one is doing, and what it runs on. */
export function CrewPage({ members, running, total, countsProblem, retired, accounts, links, askedToStop = [], chosen = null, beside, writing, drop, onAdd, bringingBack = {}, folders, off, ...does }: CrewPageProps) {
  const paid = accounts.filter(({ signed_in, own_key }) => signed_in === 'paid_key' && !own_key).map(({ label }) => label)
  const isPaid = ({ crew }: CrewMember) => crew.account !== null && paid.includes(crew.account)
  const list = useRef<HTMLElement>(null)
  const pane = usePaneSize()
  const compact = pane && pane.width < 560
  const { willComeBack } = useFocusInCrew(list, chosen, members)
  const lines = useNextLine()
  const [choosingAccount, chooseAccount] = useState(false)
  const [checked, setChecked] = useState<number[]>([])
  const [to, setTo] = useState<AccountView | null>(null)
  const selected = members.map(({ crew }) => crew).filter(({ id }) => checked.includes(id))
  if (choosingAccount && !selected.length) chooseAccount(false)
  const target = accounts.find(({ program, id }) => program === to?.program && id === to.id)
  const moving = selected.filter(({ account }) => account !== target?.label)
  const switches = target && moving.some((one) =>
    one.family !== target.family || accounts.some((old) => old.label === one.account && old.program !== target.program))
  const clear = () => {
    if (list.current?.querySelector('.crew-move')?.contains(document.activeElement)) {
      list.current.querySelector<HTMLElement>('[data-selected] input')?.focus()
    }
    chooseAccount(false)
    setChecked([])
    setTo(null)
    does.onMoveChanged?.()
  }
  return (
    <CrewScreen page="crew" menu={compact && does.onPause && <MenuItem icon="pause" off={off} onAction={does.onPause}>Pause new work…</MenuItem>} action={<>
      {!compact && does.onPause && <Button icon="pause" off={off} onPress={() => { does.onPause?.() }}>Pause new work…</Button>}
      <AddAgent writing={writing} onAdd={onAdd} off={off} />
    </>}>
      <PaidKey names={members.filter(isPaid).map(({ crew }) => crew.name)} href={links.accounts} />
      <div className="crew-body">
        <section className="crew-list" aria-label="Crew" ref={list} tabIndex={-1} data-place="crew" data-plain-list
          onKeyDown={(event) => {
            if (event.key === 'Escape' && selected.length && !does.moving && event.currentTarget.contains(event.target as Node)) {
              event.stopPropagation()
              clear()
            }
          }}
        >
          <div className="crew-inside">
          {does.paused}
          <YouWereWriting {...writing} {...(drop && { drop })} gone={(name) => whoseWords(name, members, retired)} />
          {countsProblem && <p role="alert">{countsProblem}</p>}
          {members.length === 0 ? (
            <div className="crew-empty">
              <Empty icon="crew" title="No agents yet">
                Give an agent a name here, and then tell it that name.
              </Empty>
            </div>
          ) : (
            <>
              {total && <h2 className="crew-counts">{members.length} {members.length === 1 ? 'agent' : 'agents'}, {total}</h2>}
              <div className="crew-titles crew-columns" aria-hidden="true">
                <span>Agent</span>
                <span>Strengths</span>
                <span>Right now</span>
                <span>Account</span>
                <span>Last heard from</span>
              </div>
              <ul ref={lines}>
                {members.map((member) => (
                  <Member
                    key={member.crew.id}
                    member={member}
                    selected={does.onMove && checked.includes(member.crew.id)}
                    moving={does.moving}
                    onSelect={(on) => {
                      does.onMoveChanged?.()
                      setTo(null)
                      setChecked((ids) => on ? [...ids, member.crew.id] : ids.filter((id) => id !== member.crew.id))
                    }}
                    running={running?.get(member.crew.id)}
                    tasks={running?.get(member.crew.id) && does.tasks?.(member.crew)}
                    href={links.agent(member.crew.id)}
                    isChosen={member.crew.id === chosen}
                    isPaid={isPaid(member)}
                    isAskedToStop={askedToStop.includes(member.crew.id)}
                    menu={selected.length > 1 && checked.includes(member.crew.id) ? (
                      <Actions name={`${String(selected.length)} selected agents`}>
                        <SeveralAgents count={selected.length} off={does.moving ? 'Moving agents…' : off}
                          move={() => { requestAnimationFrame(() => { chooseAccount(true) }) }} clear={clear} />
                      </Actions>
                    ) : (
                      <AgentMenu give={links.give?.(member.crew)} href={links.agent(member.crew.id)} room={roomHref({ one: member.crew.id })}
                        rulesHref={links.rules?.(member.crew.id)}
                        name={member.crew.name}
                        onContext={does.onContext && (() => { does.onContext?.(member.crew) })}
                        off={off}
                        isWriting={isWritingAbout(writing.drafts, member.crew.id)}
                        returnTo={() => list.current}
                        onPause={does.onPause && (() => { does.onPause?.(member.crew) })}
                        onTakeBack={does.onTakeBack && (() => { does.onTakeBack?.(member.crew) })}
                        onChange={() => { does.onChange(member.crew) }}
                        onShowSignOn={() => { does.onShowSignOn(member.crew) }}
                        onRetire={() => { does.onRetire(member.crew) }}
                      />
                    )}
                  />
                ))}
              </ul>
            </>
          )}
          <AllRetired
            retired={retired}
            bringingBack={bringingBack}
            off={off}
            onBringBack={(one) => {
              willComeBack(one.id)
              does.onBringBack(one)
            }}
          />
          {does.contextSettings}
          {folders && <FoldersCard {...folders} />}
          </div>
          {selected.length > 0 && (
            <div className="crew-move" role="group" aria-label="Move agents">
              <div>
                <strong role="status">{selected.length} selected</strong>
                <Picker
                  label="Move to another account" isOpen={choosingAccount} onOpenChange={chooseAccount}
                  none="Move to another account"
                  caret
                  width={460}
                  choices={accountChoices(accounts)}
                  value={target?.label ?? null}
                  isDisabled={does.moving ?? false}
                  foot={does.onAskAgain && <AskAccounts ask={does.onAskAgain} />}
                  onChange={(label) => { does.onMoveChanged?.(); setTo(accounts.find((one) => one.label === label) ?? null) }}
                />
                {target && <Button look="primary" off={off} isDisabled={!moving.length} isPending={does.moving ?? false}
                  onPress={() => { does.onMove?.(moving, target, clear) }}>Move</Button>}
                <Button look="quiet" isDisabled={does.moving ?? false} onPress={clear} label="Clear selection" icon="close">Esc</Button>
              </div>
              {target && (
                <p>
                  {switches && 'The new account may use a different model. '}
                  {moving.some(({ on_shift }) => on_shift) && 'Current runs keep their account until they finish. '}
                  <HowItRuns account={target} href={links.accounts} />
                </p>
              )}
              {does.moveRefused && <No>{does.moveRefused}</No>}
            </div>
          )}
        </section>
        {beside && <div className="crew-beside">{beside}</div>}
      </div>
    </CrewScreen>
  )
}

/** Where the focus goes in the list of the crew when what had it is gone. */
export function useFocusInCrew(list: RefObject<HTMLElement | null>, chosen: number | null, members: readonly CrewMember[]) {
  // When the strip closes, whoever had the focus in it goes back to the agent it was about.
  const last = useRef(chosen)
  useEffect(() => {
    const before = last.current
    last.current = chosen
    if (chosen !== null || before === null || document.activeElement !== document.body) return
    const row = list.current?.querySelector<HTMLElement>(`[data-agent="${String(before)}"] .crew-line`)
    ;(row ?? list.current)?.focus()
  }, [chosen, list])
  // Whoever was brought back from here stands in another list now, and the button that had
  // the focus is gone. The focus goes along, to the line of that agent. A second Enter that was
  // meant for the button would open its work there, so the keys rest.
  const cameBack = useRef<number | null>(null)
  useLayoutEffect(() => {
    const id = cameBack.current
    if (id === null || !members.some(({ crew }) => crew.id === id)) return
    cameBack.current = null
    const has = document.activeElement
    if (has && has !== document.body && has.tagName !== 'MAIN') return
    agentLine(id)?.focus()
    restKeys()
  }, [members])
  return { willComeBack: (id: number) => { cameBack.current = id } }
}

/** "Add an agent". What was begun and not saved is kept, and the button says so. */
export function AddAgent({ writing, onAdd, off }: Pick<CrewPageProps, 'writing' | 'onAdd' | 'off'>) {
  return isWritingAbout(writing.drafts, undefined) ? (
    <Button data-setting="add-agent" look="primary" icon="write" onPress={onAdd} off={offToWrite(off)} label="Resume adding an agent">
      Resume draft
    </Button>
  ) : (
    <Button data-setting="add-agent" look="primary" icon="plus" onPress={onAdd} off={offToWrite(off)}>
      Add an agent
    </Button>
  )
}

/** Where words were written whose agent isn't in the list any more. */
export function whoseWords(name: string, members: readonly CrewMember[], retired: readonly RetiredView[]): string | null {
  const about = agentOfDraft(name)
  if (about?.id === undefined || (about.part !== 'name' && about.part !== 'strengths')) return null
  if (members.some(({ crew }) => crew.id === about.id)) return null
  const what = about.part === 'name' ? 'a new name for' : 'strengths for'
  const one = retired.find(({ id }) => id === about.id)
  return one ? `${what} ${one.name}, which is retired now` : `${what} an agent that isn’t in the crew any more`
}

type AllRetiredProps = Required<Pick<CrewPageProps, 'retired' | 'bringingBack' | 'onBringBack'>> & Pick<CrewPageProps, 'off'>

/** Whoever is retired, below the crew. */
export function AllRetired({ retired, bringingBack, onBringBack, off }: AllRetiredProps) {
  const lines = useNextLine()
  if (retired.length === 0) return null
  return (
    <section className="crew-retired" data-setting="retired" aria-label="Retired">
      <h2>Retired</h2>
      <ul ref={lines}>
        {retired.map((one) => <Retired key={one.id} one={one} sending={bringingBack[one.id]} off={off} onBringBack={() => { onBringBack(one) }} />)}
      </ul>
    </section>
  )
}

/** The line of an agent in the list, if it is there. For the `returnTo` of what comes up by
    itself about an agent, such as how a new one signs on. */
export function agentLine(id: number): HTMLElement | null {
  return activeScreen().querySelector<HTMLElement>(`.crew-row[data-agent="${String(id)}"] .crew-line`)
}

/** For the `returnTo` of the question before an agent is retired. After a no the agent is still
    there, and the focus goes back to its line. After a yes it has
    left the list: then it is the line that stood after it, else the one before, else the list.
    Ask for it once, when the question opens: it notes who stands where at that moment. */
export function lineOrNext(id: number): ReturnTo {
  const all = [...activeScreen().querySelectorAll<HTMLElement>('.crew-row')].map((row) => Number(row.dataset['agent']))
  const at = all.indexOf(id)
  const others = at < 0 ? [] : [...all.slice(at + 1), ...all.slice(0, at).reverse()]
  return () =>
    agentLine(id) ??
    others.map(agentLine).find((line) => line !== null) ??
    activeScreen().querySelector<HTMLElement>('.crew-list')
}

/** Agents that cost money with every request. It stays until none does. */
export function PaidKey({ names, href }: { names: readonly string[]; href: string }) {
  if (names.length === 0) return null
  return (
    <div className="crew-paid" role="status">
      <Icon name="key" size={19} color="stuck" />
      <p>
        <strong>
          <Words>{listed(names)}</Words> {names.length === 1 ? 'runs' : 'run'} on a paid key.
        </strong>{' '}
        Each request costs money, and your plan isn’t used.
      </p>
      <Button href={href}>Sign in with your plan</Button>
    </div>
  )
}

interface MemberProps {
  selected: boolean | undefined
  moving: boolean | undefined
  onSelect: (on: boolean) => void
  tasks: ReactNode
  running: string | undefined
  member: CrewMember
  href: string
  isChosen: boolean
  isPaid: boolean
  isAskedToStop: boolean
  menu: ReactNode
}

function Member({ selected, moving, onSelect, member: { crew, last_heard, work }, running, tasks, href, isChosen, isPaid, isAskedToStop, menu }: MemberProps) {
  const nowDoing = doingNow(work, crew.on_shift, isAskedToStop)
  const { color } = nowDoing
  const words = running && !work.has.length && !work.checks.length ? nowDoing.word : nowDoing.words
  const isLoud = color !== 'ink' && color !== 'mut'
  // On the ground of the one that is chosen some colors would be hard to read.
  const now = { color: `var(--${isChosen && color !== 'mut' ? 'ink' : color})` }
  return (
    <li className="crew-row" data-key={crew.id} data-actions data-agent={crew.id} data-chosen={isChosen || undefined} data-selected={selected || undefined}>
      <Leads href={href} className="crew-line crew-columns" current={isChosen}>
        <span className="crew-who">
          <Portrait name={crew.name} face={crew.portrait} size={38} silent />
          <span>
            <strong><Words>{crew.name}</Words></strong>
            <small className="crew-family">{crew.family}</small>
            {running && <small>{running}</small>}
            <small className="crew-now-below" style={isLoud ? now : undefined} data-loud={isLoud || undefined}>{words}</small>
          </span>
        </span>
        <span className="crew-good"><Words>{crew.strengths}</Words></span>
        <span className="crew-now" style={now}>{words}</span>
        <span className="crew-runs">
          {isPaid ? (
            <span className="crew-costs">
              <Icon name="key" size={17} />
              <Words>{`${crew.account ?? ''}, on a paid key`}</Words>
            </span>
          ) : (
            <Words>{crew.account ?? 'No accounts yet'}</Words>
          )}
        </span>
        <span className="crew-heard">
          {last_heard === null ? 'Not yet' : crew.on_shift ? <HeardAt at={last_heard} begins /> : <When at={last_heard} />}
        </span>
      </Leads>
      {selected !== undefined && (
        <span className="crew-select" data-key={`select ${String(crew.id)}`}>
          <Tick hideLabel label={`Select ${crew.name}`} isSelected={selected} isDisabled={moving ?? false} onChange={onSelect} />
        </span>
      )}
      <span className="crew-more">{menu}</span>
      {tasks}
    </li>
  )
}

interface RetiredProps {
  one: RetiredView
  sending: Sending | undefined
  onBringBack: () => void
  off: string | undefined
}

function Retired({ one: { id, name, portrait, since, finished }, sending, onBringBack, off }: RetiredProps) {
  const { isSaving = false, refused } = sending ?? {}
  const isNew = useClock((now) => now - since < 60_000)
  // The line gets higher with a no, and the last one can stand at the edge.
  const line = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (refused !== undefined && line.current) bringIntoSight(line.current)
  }, [refused])
  return (
    <li className="crew-gone" data-key={`retired ${String(id)}`} ref={line}>
      <span className="crew-gone-face">
        <Portrait name={name} face={portrait} size={38} silent />
      </span>
      <span>
        <strong><Words>{name}</Words></strong>
        <small>
          Retired {isNew ? 'just now' : <Ago at={since} />}. It finished {finished}{' '}
          {finished === 1 ? 'issue' : 'issues'} in the last 30 days.
        </small>
        {refused !== undefined && !isSaving && <small><No>{refused}</No></small>}
      </span>
      <Button icon="undo" onPress={onBringBack} isPending={isSaving} off={off} label={`Reactivate ${name}`}>
        Reactivate
      </Button>
    </li>
  )
}
