import { useLayoutEffect, useMemo, useState } from 'react'
import { Empty } from '../../parts/empty.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import type { ReturnTo } from '../../parts/hanging.ts'
import { toast } from '../../parts/toast.tsx'
import { useAnswer, useBasics, useDrafts, useNotNow, useSend, useStore, useUnsaved } from '../../store/hooks.tsx'
import { changesOf } from '../../store/ops.ts'
import type { AccountView } from '../../wire/AccountView.ts'
import type { CrewMember } from '../../wire/CrewMember.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { Had } from '../../wire/Had.ts'
import type { NewCrew } from '../../wire/NewCrew.ts'
import type { Op } from '../../wire/Op.ts'
import { useChoice } from '../shell/router.tsx'
import { useUndoing } from '../shell/undoing.tsx'
import { AgentForm, type ChangedMeanwhile } from './agent-form.tsx'
import { AgentRetire } from './agent-retire.tsx'
import { AgentSignOn } from './agent-sign-on.tsx'
import { useBringingBack } from './bringing-back.ts'
import { agentLine, CrewPage, lineOrNext } from './crew-page.tsx'
import { CrewScreen } from './head.tsx'
import { ACCOUNTS, byCrew, byWork, CREW, closeAfterYes, isOnItsWay, useAskedEvery, useCrewLinks, useForgets } from './live-asks.ts'
import { WorkStrip } from './work-strip.tsx'

// The page "Crew" with what the store has.

type Open =
  | { what: 'add' }
  | { what: 'change'; id: number }
  | { what: 'sign-on'; crew: CrewView; isNew?: true; returnTo?: ReturnTo }
  | { what: 'retire'; crew: CrewView; returnTo: ReturnTo }

const nobody: readonly CrewMember[] = []

export function LiveCrew() {
  const { retired: gone, teams } = useBasics()
  const off = useNotNow()
  const links = useCrewLinks()
  const { answer, problem } = useAnswer(CREW, byWork)
  // Who is on shift, and when they were last heard from, changes with the time alone.
  useAskedEvery(CREW, 60_000)
  const asked = useAnswer(ACCOUNTS, byCrew)
  const accounts = asked.answer?.accounts ?? (asked.problem === undefined ? undefined : [])
  const writing = useDrafts('crew')
  const members = answer ?? nobody
  // The two lists come with two answers, and whoever comes back stands in both for a moment. One
  // step from one list to the other is what the focus goes along with.
  const retired = useMemo(() => gone.filter(({ id }) => !members.some(({ crew }) => crew.id === id)), [gone, members])
  const [chosen, choose] = useChoice('agent', '', useMemo(() => members.map(({ crew }) => String(crew.id)), [members]))
  const { bringingBack, bringBack } = useBringingBack(retired)
  const [open, setOpen] = useState<Open | null>(null)
  /** Only this window. A yes may come when another one is open. */
  const close = () => { setOpen((now) => (now === open ? null : now)) }

  if (!answer) {
    return (
      <CrewScreen page="crew" links={links}>
        {problem !== undefined && <div className="crew-empty"><Empty icon="crew" title="The crew can’t be shown now">{problem}</Empty></div>}
      </CrewScreen>
    )
  }
  const crew = members.map((one) => one.crew)
  const member = members.find((one) => String(one.crew.id) === chosen)
  const form = { crew, retired, accounts, teams, accountsHref: links.accounts, writing, off, onClose: close }
  return (
    <>
      <CrewPage
        members={members}
        retired={retired}
        accounts={accounts ?? []}
        links={links}
        off={off}
        writing={writing}
        chosen={member?.crew.id ?? null}
        beside={member && <Beside member={member} onClose={() => { choose('') }} />}
        onAdd={() => { setOpen({ what: 'add' }) }}
        onChange={({ id }) => { setOpen({ what: 'change', id }) }}
        onShowSignOn={(one) => { setOpen({ what: 'sign-on', crew: one }) }}
        onRetire={(one) => { setOpen({ what: 'retire', crew: one, returnTo: lineOrNext(one.id) }) }}
        onBringBack={({ id }) => { bringBack(id) }}
        bringingBack={bringingBack}
      />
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
      {open?.what === 'change' && <Changing key={open.id} id={open.id} form={form} />}
      {open?.what === 'sign-on' && (
        <AgentSignOn
          crew={crew.find(({ id }) => id === open.crew.id) ?? open.crew}
          accounts={accounts}
          accountsHref={links.accounts}
          isNew={open.isNew ?? false}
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

/** The work of one agent, all of it: the list has only the first twenty lines of each. Who that is,
    and when they were last heard from, is as the list has it, so the two never disagree. */
function Beside({ member, onClose }: { member: CrewMember; onClose: () => void }) {
  const { teams } = useBasics()
  const { answer } = useAnswer({ window: { work_of: { crew: member.crew.id } } }, byWork)
  const names = useMemo(() => new Map(teams.flatMap(({ statuses }) => statuses).map(({ id, name }) => [id, name])), [teams])
  return <WorkStrip member={{ ...member, work: answer?.work ?? member.work }} links={useCrewLinks()} statusName={({ status }) => names.get(status)} onClose={onClose} place="crew-work" />
}

interface FormProps {
  form: {
    crew: readonly CrewView[]
    retired: Parameters<typeof AgentForm>[0]['retired']
    accounts: readonly AccountView[] | undefined
    teams: Parameters<typeof AgentForm>[0]['teams']
    accountsHref: string
    writing: Drafting
    off: string | undefined
    onClose: () => void
  }
}

const isAdding = (op: Op) => typeof op === 'object' && 'owner' in op && typeof op.owner === 'object' && 'add_crew' in op.owner
const isChanging = (id: number) => (op: Op) => changesOf(op).some(({ what }) => 'crew' in what && what.crew === id)

function Adding({ form, onAdded }: FormProps & { onAdded: (id: number, agent: NewCrew) => void }) {
  const { send, isSaving, refused, forget } = useSend()
  const wasSent = isOnItsWay(useUnsaved(), isAdding)
  const writing = useForgets(form.writing, refused, forget)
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
          closeAfterYes(() => {
            if (id === undefined) form.onClose()
            else onAdded(id, agent)
          })
        })
      }}
    />
  )
}

function Changing({ id, form }: FormProps & { id: number }) {
  const store = useStore()
  const undoing = useUndoing()
  const { send, isSaving, refused, forget } = useSend()
  const calls = useUnsaved({ crew: id })
  // Two values for one thing stand in this form, and not in the window's own question.
  useLayoutEffect(() => store.showsItself(({ op, state }) => state === 'changed' && isChanging(id)(op)), [store, id])
  const clash = calls.find(({ state, both }) => state === 'changed' && both)
  const dropClashes = () => {
    for (const { state, drop } of calls) if (state === 'changed') drop()
  }
  const refusedHere = clash ? undefined : refused
  const writing = useForgets(form.writing, refusedHere, forget)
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
      isSaving={isSaving || isOnItsWay(calls, () => true)}
      refused={refusedHere}
      changed={changed}
      onChosen={dropClashes}
      onClose={close}
      onChange={(changes, then) => {
        dropClashes()
        send({ edit: [{ what: { crew: id }, changes }] }, (events) => {
          then()
          closeAfterYes(form.onClose)
          undoing.changed(`${was.name} was changed.`, events ?? [])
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

/** Asks for all that the agent has first: the list has only the first twenty lines. */
function Retiring({ crew, isHere, off, returnTo, onClose }: RetiringProps) {
  const { answer, problem } = useAnswer({ window: { work_of: { crew: crew.id } } }, byWork)
  const { send, isSaving, refused, forget } = useSend()
  // Once it is retired there is no such answer any more, and the question may still stand here.
  const [last, setLast] = useState(answer)
  if (answer && answer !== last) setLast(answer)
  const [isDone, setDone] = useState(false)
  // After the yes the question stays until the list has let go of the agent, so that the focus
  // goes to the next line. If somebody else retired it, there is nothing to ask any more.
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
      isSaving={isSaving || isDone}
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
        send({ owner: { trash: [{ kind: 'crew', id: String(crew.id), had }] } }, () => { setDone(true) })
      }}
    />
  )
}
