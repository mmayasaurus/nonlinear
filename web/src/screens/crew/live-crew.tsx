import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Empty } from '../../parts/empty.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import { restKeys, useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { useThrowAway } from '../../parts/thrown-away.ts'
import { isOnItsWay } from '../../parts/on-its-way.ts'
import { Button } from '../../parts/button.tsx'
import { taskCounts } from '../../parts/side-tabs/running.ts'
import { toast } from '../../parts/toast.tsx'
import { useAnswer, useBasics, useDrafts, useNotNow, useSend, useStore, useUnsaved } from '../../store/hooks.tsx'
import { changesOf, roomKey } from '../../store/ops.ts'
import type { AccountView } from '../../wire/AccountView.ts'
import type { AgentWork } from '../../wire/AgentWork.ts'
import type { CrewMember } from '../../wire/CrewMember.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { Had } from '../../wire/Had.ts'
import type { NewCrew } from '../../wire/NewCrew.ts'
import type { Op } from '../../wire/Op.ts'
import { rulesPageOf } from '../house-rules/live.tsx'
import { roomHref, useRoomSidebar } from '../rooms/live.tsx'
import { useIsBuilt, useKept } from '../shell/around.ts'
import { useNonLink } from '../preferences/non-link.ts'
import { useChoice, useGo, useWords } from '../shell/router.tsx'
import { useUndoing } from '../shell/undoing.tsx'
import { isWritingAbout } from './agent-draft.ts'
import { AgentForm, type ChangedMeanwhile } from './agent-form.tsx'
import { AgentRetire } from './agent-retire.tsx'
import { AgentSignOn, type AgentSignOnProps } from './agent-sign-on.tsx'
import { useBringingBack, useRetiredOnce } from './bringing-back.ts'
import { agentLine, lineOrNext } from './crew-page.tsx'
import { LiveShift } from './live-shift.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { ContextDefaults, CrewContext } from '../chats/context.tsx'
import { CrewScreen } from './head.tsx'
import { ACCOUNTS, askAgain, byCrew, byWork, CREW, useAfterYes, useClosesWithItsData, useClosesWithYes, useCrewLinks, useForgets } from './live-asks.ts'
import { byAsks, useFoldersCard } from './live-folders.tsx'
import { LivePause, LiveTakeBack } from './live-pause.tsx'
import { Profile } from './profile.tsx'
import { runningAs } from './words.ts'
import { WorkStrip } from './work-strip.tsx'

// The page "Crew" with what the store has.

interface SignOn {
  what: 'sign-on'
  crew: CrewView
  isNew?: true
  returnTo?: ReturnTo
}
type Open =
  | { what: 'context'; crew: CrewView; returnTo: ReturnTo }
  | { what: 'pause'; crew: CrewView | undefined; returnTo: ReturnTo | undefined }
  | { what: 'undo'; crew: CrewView; returnTo: ReturnTo }
  | { what: 'add' }
  /** `before`: the page that led to this form, and that comes back after it. */
  | { what: 'change'; id: number; before?: SignOn }
  | SignOn
  | { what: 'retire'; crew: CrewView; returnTo: ReturnTo }

/** Of somebody who is new, until their work is asked for as well. */
const noWork: AgentWork = { has: [], checks: [], owns: [], lately: [], pulls: [], pulls_in_all: 0, waiting_on_you: 0, held_by: [] }

export function useMembers() {
  const { crew } = useBasics()
  // Who is on shift changes with the time alone, so the store asks for it anew each minute.
  const { answer, problem } = useAnswer(CREW, byWork)
  // Who somebody is comes from what every page has: with what was changed here already on top,
  // and together with those who are retired. Only what they are at comes from the other answer,
  // which takes longer, and by the clock also whether they are on shift.
  const members = useMemo(() => crew.map((one): CrewMember => {
    const its = answer?.find((other) => other.crew.id === one.id)
    return {
      crew: { ...one, on_shift: its?.crew.on_shift ?? one.on_shift },
      working: its?.working ?? false,
      last_heard: its?.last_heard ?? null,
      work: its?.work ?? noWork,
      ...(its?.plan && its.crew.account === one.account && { plan: its.plan }),
    }
  }), [crew, answer])
  return { members, answer, problem }
}

/** A portrait on a row or card opens a work strip. Keep the number so that
    it follows a rename and never opens for somebody else with the old name. */
export function useWorkBeside() {
  const { members } = useMembers()
  const [id, choose] = useKept<number | null>('work', null)
  const member = members.find((one) => one.crew.id === id)
  useEffect(() => {
    if (id !== null && !member) choose(null)
  }, [id, member, choose])
  return {
    onWho: (name: string) => {
      const next = members.find((one) => one.crew.name === name)?.crew.id
      choose(next === id ? null : next ?? null)
    },
    whoIsOpen: member?.crew.name,
    beside: member && <Beside member={member} onClose={() => { choose(null) }} />,
  }
}

export function LiveCrew() {
  const { crew, retired, teams } = useBasics()
  const off = useNotNow()
  const links = useCrewLinks()
  const { members, answer, problem } = useMembers()
  const store = useStore()
  const undoing = useUndoing()
  const move = useSend(undoing.sent)
  const onAskAgain = () => { askAgain(store, ACCOUNTS) }
  const { answer: counts, problem: countsProblem } = useAnswer({ window: 'running_counts' }, { parts: ['running', 'crew'] })
  const running = new Map(counts?.map(({ agent, helpers, commands }) => [agent, taskCounts(helpers, commands, true)]))
  const total = taskCounts(
    counts?.reduce((n, one) => n + one.helpers, 0) ?? 0,
    counts?.reduce((n, one) => n + one.commands, 0) ?? 0,
  )
  const asked = useAnswer(ACCOUNTS, byCrew)
  const accounts = asked.answer?.accounts ?? (asked.problem === undefined ? undefined : [])
  const writing = useDrafts('crew')
  const folders = useFoldersCard()
  // A name and what somebody is good at are one line each.
  const drop = useThrowAway({ ...writing, between: () => ' ' })
  const [chosen, choose] = useChoice('agent', '', useMemo(() => crew.map(({ id }) => String(id)), [crew]))
  // Whoever is retired leaves the address too. Else their work would open by itself once they
  // are back.
  const last = useRef(chosen)
  useEffect(() => {
    const before = last.current
    last.current = chosen
    if (chosen === '' && before !== '' && !crew.some(({ id }) => String(id) === before)) choose('')
  }, [chosen, choose, crew])
  const { bringingBack, bringBack } = useBringingBack(retired)
  useRetiredOnce(crew)
  const [open, setOpen] = useState<Open | null>(null)
  /** Only this window. A yes may come when another one is open. */
  const close = () => { setOpen((now) => (now === open ? null : now)) }
  /** After the form of an agent. One that was retired meanwhile signs on nowhere. */
  const closeChange = ({ id, before }: { id: number; before?: SignOn }) => {
    setOpen((now) => (now === open ? (crew.some((one) => one.id === id) && before) || null : now))
  }
  // While the replacement data loads, the forms below disappear but this page stays.
  useClosesWithItsData(open !== null, close)
  // A newly added agent can be missing from the list for a moment. A retired one can't sign on.
  if (open?.what === 'sign-on' && retired.some(({ id }) => id === open.crew.id)) setOpen(null)
  const editing = open?.what === 'context' ? crew.find((one) => one.id === open.crew.id) : undefined
  useLayoutEffect(() => {
    if (open?.what !== 'context' || editing) return
    restKeys()
    queueMicrotask(close)
  })

  if (!answer) {
    if (problem === undefined) return <CrewScreen page="crew" isLoading />
    return (
      <CrewScreen page="crew">
        <div className="crew-body">
          <div className="crew-list">
            <div className="crew-inside">
              <div className="crew-empty"><Empty icon="crew" title="The crew can’t be shown now">{problem}</Empty></div>
              <CrewContext />
            </div>
          </div>
        </div>
      </CrewScreen>
    )
  }
  const member = members.find((one) => String(one.crew.id) === chosen)
  const form = { onAskAgain, crew, retired, accounts, teams, accountsHref: links.accounts, writing, drop, off, onClose: close }
  return (
    <>
      {open?.what === 'pause' && <LivePause returnTo={open.returnTo} start={open.crew ? { crew: open.crew.id } : 'all'} onClose={close} />}
      {open?.what === 'undo' && <LiveTakeBack returnTo={open.returnTo} crew={open.crew} onClose={close} />}
      {member ? (
        <Profile key={member.crew.id} crew={runningAs(member)}
          onPause={() => { setOpen({ what: 'pause', crew: member.crew, returnTo: undefined }) }}
          onSignOn={() => { setOpen({ what: 'sign-on', crew: member.crew }) }}
        >
          <Beside member={member} running={running.get(member.crew.id)} profile />
        </Profile>
      ) : <LiveShift
        onPause={(crew) => { setOpen({ what: 'pause', crew, returnTo: crew && lineOrNext(crew.id) }) }}
        onTakeBack={(crew) => { setOpen({ what: 'undo', crew, returnTo: lineOrNext(crew.id) }) }}
        members={members}
        onAskAgain={onAskAgain}
        moving={move.isSaving}
        moveRefused={move.refused}
        onMoveChanged={move.changed}
        onMove={(agents, target, done) => {
          const account = { program: target.program, id: target.id }
          move.send({ window: { move_crew: { crew: agents.map(({ id }) => id), account } } }, (events) => {
            done()
            undoing.changed(`Moved ${String(agents.length)} ${agents.length === 1 ? 'agent' : 'agents'} to ${target.label}.`, events ?? [], [])
          })
        }}
        running={running}
        tasks={(agent) => <CrewTasks crew={agent} />}
        total={total}
        countsProblem={countsProblem}
        retired={retired}
        accounts={accounts ?? []}
        links={links}
        contextSettings={<CrewContext />}
        onContext={(one) => { setOpen({ what: 'context', crew: one, returnTo: lineOrNext(one.id) }) }}
        folders={folders}
        off={off}
        writing={writing}
        drop={drop}
        onAdd={() => { setOpen({ what: 'add' }) }}
        onChange={({ id }) => { setOpen({ what: 'change', id }) }}
        onShowSignOn={(one) => { setOpen({ what: 'sign-on', crew: one }) }}
        onRetire={(one) => { setOpen({ what: 'retire', crew: one, returnTo: lineOrNext(one.id) }) }}
        onBringBack={({ id }) => { bringBack(id) }}
        bringingBack={bringingBack}
      />}
      {open?.what === 'context' && editing && (
        <Dialog isOpen title={`Memory and rules for ${editing.name}`} close="Close" onClose={close} returnTo={open.returnTo}>
          <ContextDefaults agent={editing.id} />
        </Dialog>
      )}
      {open?.what === 'add' && (
        <Adding
          form={form}
          onAdded={(id, { account_label: account, ...agent }) => {
            // The list may not have it yet, but this is what was saved.
            const made = { ...agent, id, account, teams_in_trash: [], on_shift: false }
            setOpen((now) => (now === open ? { what: 'sign-on', crew: made, isNew: true, returnTo: () => agentLine(id) } : now))
          }}
        />
      )}
      {open?.what === 'change' && <Changing key={open.id} id={open.id} form={{ ...form, onClose: () => { closeChange(open) } }} />}
      {open?.what === 'sign-on' && (
        <SigningOn
          crew={crew.find(({ id }) => id === open.crew.id) ?? open.crew}
          accounts={accounts}
          accountsHref={links.accounts}
          isNew={open.isNew ?? false}
          // The button that has the focus then is gone by the time this page is back.
          onChooseAccount={() => { setOpen({ what: 'change', id: open.crew.id, before: { returnTo: () => agentLine(open.crew.id), ...open } }) }}
          off={off}
          onClose={close}
          {...(open.returnTo && { returnTo: open.returnTo })}
        />
      )}
      {open?.what === 'retire' && (
        <Retiring key={open.crew.id} crew={open.crew} isHere={crew.some(({ id }) => id === open.crew.id)} off={off} returnTo={open.returnTo} onClose={close} />
      )}
    </>
  )
}

// Crew needs only the counts. The room asks for the list when somebody opens it.
function CrewTasks({ crew }: { crew: CrewView }) {
  const room = { one: crew.id }
  const built = useIsBuilt()
  const go = useGo()
  const sidebar = useRoomSidebar(room, true, true)
  const box = useGoesAway<HTMLDivElement>(() => agentLine(crew.id))
  if (!built('/rooms')) return null
  return (
    <div ref={box} className="crew-tasks">
      <Button size="small" label={`View background tasks for ${crew.name}`} onPress={() => {
        sidebar.open({ kind: 'tasks', selected: undefined })
        go.to(roomHref(room))
      }}>View background tasks</Button>
    </div>
  )
}

/** The work of one agent, all of it: the list has only what each of them does now. Who that is,
    and when they were last heard from, is as the list has it, so the two never disagree. */
export function Beside({ member, onClose, extra, running, profile = false }: { profile?: boolean; member: CrewMember; running?: string | undefined; onClose?: (() => void) | undefined; extra?: ReactNode }) {
  const { teams } = useBasics()
  const { answer, problem } = useAnswer({ window: { work_of: { crew: member.crew.id } } }, byWork)
  // An answer from before stays while the next one is on its way, also if that one fails.
  const missing = problem !== undefined ? { problem } : answer ? undefined : 'loading'
  // Beside an issue the full answer can come before the crew list knows this agent.
  const shown = member.work === noWork && answer
    ? { ...answer, crew: { ...member.crew, on_shift: answer.crew.on_shift } }
    : { ...member, work: answer?.work ?? member.work }
  const names = useMemo(() => new Map(teams.flatMap(({ statuses }) => statuses).map(({ id, name }) => [id, name])), [teams])
  const isBuilt = useIsBuilt()
  const { answer: asks } = useAnswer(shown.work.waiting_on_you > 0 ? 'ask_list' : undefined, byAsks)
  const [room] = useWords('room')
  const direct = { one: shown.crew.id }
  const links = useCrewLinks(asks)
  const questions = profile && links.askedBy(shown.crew).map(({ href, question }) =>
    <TextLink key={href} href={href}><Words>{question}</Words></TextLink>)
  return (
    <WorkStrip profile={profile}
      member={shown} running={running} isKnown={shown.work !== noWork} missing={missing} links={links}
      messageHref={isBuilt('/rooms') && room !== roomKey(direct) ? roomHref(direct) : undefined}
      rulesHref={isBuilt('/crew/:page?', 'rules') ? rulesPageOf('gets', String(shown.crew.id)) : undefined}
      statusName={({ status }) => names.get(status)} onClose={onClose} extra={profile ? <>{questions}{running && <CrewTasks crew={shown.crew} />}</> : extra} place="crew-work"
    />
  )
}

interface FormProps {
  form: {
    onAskAgain: () => void
    crew: readonly CrewView[]
    retired: Parameters<typeof AgentForm>[0]['retired']
    accounts: readonly AccountView[] | undefined
    teams: Parameters<typeof AgentForm>[0]['teams']
    accountsHref: string
    writing: Drafting
    drop: (name: string) => void
    off: string | undefined
    onClose: () => void
  }
}

const ADDING: Op = { owner: { add_crew: { name: '', family: '', portrait: null, strengths: '', account_label: null, teams: [] } } }
const isChanging = (id: number) => (op: Op) => changesOf(op).some(({ what }) => 'crew' in what && what.crew === id)

function Adding({ form, onAdded }: FormProps & { onAdded: (id: number, agent: NewCrew) => void }) {
  const { send, isSaving, refused, changed, forget } = useSend()
  const calls = useUnsaved()
  const wasSent = isOnItsWay(calls, ADDING)
  const afterYes = useAfterYes(form.onClose)
  useClosesWithYes(calls, ADDING, (drafts) => isWritingAbout(drafts, undefined), afterYes)
  const writing = useForgets(form.writing, refused, changed)
  const close = () => {
    if (refused !== undefined) forget()
    form.onClose()
  }
  return (
    <AgentForm
      {...form}
      writing={writing}
      isSaving={isSaving || wasSent}
      refused={refused}
      onClose={close}
      onAdd={(agent, then) => {
        send({ owner: { add_crew: agent } }, (id) => {
          then()
          // Without a number the answer came too late to say which one it is. It is in the list.
          afterYes(id === undefined ? undefined : () => { onAdded(id, agent) })
        })
      }}
    />
  )
}

function Changing({ id, form }: FormProps & { id: number }) {
  const store = useStore()
  const undoing = useUndoing()
  const { send, isSaving, refused, changed: onChanged, forget } = useSend(undoing.sent)
  const calls = useUnsaved({ crew: id })
  const afterYes = useAfterYes(form.onClose)
  const changing: Op = { edit: [{ what: { crew: id }, changes: [] }] }
  useClosesWithYes(calls, changing, (drafts) => isWritingAbout(drafts, id), afterYes)
  // Two values for one thing stand in this form, and not in the window's own question.
  useLayoutEffect(() => store.showsItself(({ op, state }) => state === 'changed' && isChanging(id)(op)), [store, id])
  const clash = calls.find(({ state, both }) => state === 'changed' && both)
  const dropClashes = () => {
    for (const { state, drop } of calls) if (state === 'changed') drop()
  }
  const refusedHere = clash ? undefined : refused
  const writing = useForgets(form.writing, refusedHere, onChanged)
  // As it stood when the form opened, if it is retired meanwhile. The form says so then.
  const now = form.crew.find((one) => one.id === id)
  const [last, setLast] = useState(now)
  if (now && now !== last) setLast(now)
  const was = now ?? last
  if (!was) return null
  const close = () => {
    // What was written stays a draft. The answer to it is over.
    dropClashes()
    if (refusedHere !== undefined) forget()
    form.onClose()
  }
  const changed: ChangedMeanwhile | undefined = clash?.both && {
    agent: id,
    answer: clash.key,
    field: clash.both.field as ChangedMeanwhile['field'],
    there: clash.both.now as ChangedMeanwhile['there'],
  }
  return (
    <AgentForm
      {...form}
      writing={writing}
      was={was}
      isSaving={isSaving || isOnItsWay(calls, changing)}
      refused={refusedHere}
      changed={changed}
      onChosen={dropClashes}
      onClose={close}
      onChange={(changes, then) => {
        dropClashes()
        send({ edit: [{ what: { crew: id }, changes }] }, (events) => {
          then()
          afterYes()
          undoing.changed(`${was.name} was changed.`, events ?? [], [])
        })
      }}
    />
  )
}

interface RetiringProps {
  crew: CrewView
  /** It is still in the crew. */
  isHere: boolean
  off: string | undefined
  returnTo: ReturnTo
  onClose: () => void
}

/** Asks for all that the agent has first: the list has only what it does now. */
function Retiring({ crew, isHere, off, returnTo, onClose }: RetiringProps) {
  const undoing = useUndoing()
  const { answer, problem } = useAnswer({ window: { work_of: { crew: crew.id } } }, byWork)
  const { send, isSaving, refused, forget } = useSend(undoing.sent)
  // Once it is retired there is no such answer any more, and the question may still stand here.
  const [last, setLast] = useState(answer)
  if (answer && answer !== last) setLast(answer)
  // After the yes the question stays until the list is there anew, so that the focus goes to the
  // next line. If somebody else retired it, there is nothing to ask any more.
  const isOnTheWay = isOnItsWay(useUnsaved(), { owner: { trash: [{ kind: 'crew', id: String(crew.id) }] } })
  const isOver = !isHere && !isSaving
  const cantAsk = isHere && !last && problem !== undefined ? problem : undefined
  useLayoutEffect(() => {
    if (cantAsk !== undefined) toast({ text: `${crew.name} can’t be retired now.`, note: cantAsk, wrong: true })
    if (isOver || cantAsk !== undefined) onClose()
  })
  if (!last || isOver) return null
  const { work } = last
  return (
    <AgentRetire
      crew={last.crew}
      work={work}
      off={off}
      isSaving={isSaving || isOnTheWay}
      refused={refused}
      returnTo={returnTo}
      onClose={() => {
        if (refused !== undefined) forget()
        onClose()
      }}
      onRetire={(seen) => {
        // Only these claims end. If it has another one by then, the server says no.
        const had: Record<string, Had> = {}
        for (const { id, claim } of [...work.has, ...work.checks]) {
          if (claim && seen.includes(id)) had[id] = { crew: claim.crew, since: claim.since }
        }
        send({ owner: { trash: [{ kind: 'crew', id: String(crew.id), had }] } }, (events) => {
          // The list shows it, with the way back. This is for ⌘Z.
          undoing.noted(events ?? [], [], `${crew.name} was retired.`)
        })
      }}
    />
  )
}

/** Whoever left the first agent for later has never been asked about the link. */
function SigningOn(props: Omit<AgentSignOnProps, 'link'>) {
  const everyday = useBasics().copy === 'everyday'
  const { non, failure, isLinking, make } = useNonLink()
  const link = typeof non === 'string' ? (everyday ? non : undefined) : { non, failure, isLinking, onLink: make }
  return <AgentSignOn {...props} link={link} />
}
