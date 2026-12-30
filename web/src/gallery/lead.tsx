import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Portrait } from '../icons/portraits.tsx'
import { Button } from '../parts/button.tsx'
import { Empty } from '../parts/empty.tsx'
import { LinksProvider } from '../parts/link.tsx'
import { PageHead } from '../parts/page-head.tsx'
import { useThrowAway } from '../parts/thrown-away.ts'
import { toast, Toasts } from '../parts/toast.tsx'
import type { ChatDoes, GoingAlong } from '../screens/chats/props.ts'
import { changed as withTuning } from '../screens/chats/wish.ts'
import { Issues } from '../screens/issues/issues.tsx'
import { usualView, type View } from '../screens/issues/view.ts'
import { AskAbout, Beside, pressAsk } from '../screens/plan/beside.tsx'
import { ASK_FOR_PLAN, GoalNew, takeLinePlace, takeWishPlace, type UseGoalField } from '../screens/plan/goal-new.tsx'
import { PlanFrame, toTheTop } from '../screens/plan/frame.tsx'
import { Log } from '../screens/plan/log.tsx'
import type { BelowAll, FailedView, GoalView, LiveIssue, MainFailsView, NotesView, OfferState, PlanShown, PlanView, RunningPiece } from '../screens/plan/made-of.ts'
import { Notes, sayMade } from '../screens/plan/notes.tsx'
import { LeadSet, NobodyLeads } from '../screens/plan/lead-set.tsx'
import { LEAVE, PlanChanged } from '../screens/plan/plan-changed.tsx'
import { GO_ON, PAUSE, PlanRuns, STOP } from '../screens/plan/plan-runs.tsx'
import { LOOK, PlanWaits, whoPlace } from '../screens/plan/plan-waits.tsx'
import { MainFails, PlanFailed } from '../screens/plan/several.tsx'
import { ABOUT, goToLine, Talk, writeInto, type LeadChat, type TalkProps } from '../screens/plan/talk.tsx'
import { isStillAtWork, justChanged, leadName } from '../screens/plan/words.ts'
import { BehindYes, Yes } from '../screens/plan/yes.tsx'
import { useLook, worn } from '../theme/look.ts'
import type { ChatPage } from '../wire/ChatPage.ts'
import type { ChatSaid } from '../wire/ChatSaid.ts'
import type { CrewView } from '../wire/CrewView.ts'
import { asked as look } from './asked.ts'
import { accounts, models, more } from './chats-samples.ts'
import { OneIssue } from './issue.tsx'
import {
  began, changedAt, changes, FACE, failed as firstFailed, failedPieces, few, goal as firstGoal, LEAD, leadSamples, live, log, mainFails, mainPieces, notes as firstNotes, paused, pausedAt,
  plan as firstPlan, PROJECT, question, running, same, shown as firstShown, stopped, stoppedPieces, type LeadSample,
} from './lead-samples.ts'
import { did, useMadeUpDrafts, useServer } from './lead-server.ts'
import { known, today } from './made-up.ts'
import './lead.css'

const asked = new URLSearchParams(window.location.search)
const say = (text: string) => { toast({ text }) }
/** What the owner calls it: `&unnamed=1` has no name, and `&lead=…` another one. */
const NAMED = asked.has('unnamed') ? null : (asked.get('lead') ?? LEAD)
const NOT_NOW = 'Not while Nonlinear doesn’t answer'

/** What the tests do to what is there, as somebody else would: `window.lead`. */
export interface Others {
  issues: (by: (now: LiveIssue[]) => LiveIssue[]) => void
  page: (by: (now: ChatPage) => ChatPage) => void
  below: (by: (now: BelowAll) => BelowAll) => void
  off: (why: string | null) => void
  /** From now on an undo finds that somebody has changed the priority since. */
  changedSince: () => void
  goal: (by: (now: GoalView) => GoalView) => void
  notes: (by: (now: NotesView | null) => NotesView | null) => void
  /** Its question comes with its newest message. */
  ask: () => void
  plan: (by: (now: PlanView) => PlanView) => void
  pieces: (by: (now: RunningPiece[]) => RunningPiece[]) => void
  running: (by: (now: GoalView) => GoalView) => void
  failed: (by: (now: FailedView | null) => FailedView | null) => void
  main: (by: (now: MainFailsView | null) => MainFailsView | null) => void
  shown: (by: (now: PlanShown) => PlanShown) => void
  /** Lets go of a no, by its place: only for a goal that is being written. */
  forget: (place: string) => void
  /** Who is in the crew, on the pages with a question. */
  crew: (by: (now: CrewView[]) => CrewView[]) => void
}

/** Everything about a project's orchestrator, with made-up data: `gallery.html?only=lead&show=board`.
    Others: `issue`, and `offers` in a panel that is as wide as a chat, `notes` that become issues,
    a `goal` that is being written, a `plan` that waits for the yes, one with a crew that is too small (`few`),
    the frame in which the `yes` is given, what `changed` since, a plan while it `run`s, is `paused` or `stopped`,
    an issue that `failed` three times, a `main` branch that fails, the `log`,
    and a project that has `none` (`&signed=0`: no AI account is signed in). `&off=1`, `&wait=1` (nothing is answered before the event `gallery-answer`),
    `&stays=1` (the page shows for a while longer what has an answer), `&closed=1` (the panel is closed at first), `&unnamed=1` (the owner gave it no name). What was
    asked for is in `window.did`. */
export function LeadScreens() {
  // As in the app, the look is there before anything is drawn. Without it there are no lines around the
  // boxes yet, and all that measures itself measures something else.
  useState(() => Object.assign(document.documentElement.dataset, worn(look(), window.matchMedia('(prefers-color-scheme: dark)').matches)))
  useLook(look())
  const show = asked.get('show') ?? 'board'
  const page = (Object.hasOwn(pages, show) ? pages[show] : undefined)?.() ?? <BesideBoard />
  return (
    <LinksProvider openLink={(address) => { say(`This would open ${address}`) }} issue={titleOf}>
      <div className="gallery-lead">
        <main tabIndex={-1}>{page}</main>
      </div>
      <Toasts />
    </LinksProvider>
  )
}

const pages: Readonly<Record<string, () => ReactNode>> = {
  issue: () => <BesideIssue />, offers: () => <Offers />, notes: () => <NotesPage />, goal: () => <GoalPage />,
  none: () => <NonePage />, plan: () => <PlanPage />, few: () => <PlanPage isFew />, yes: () => <YesPage />, changed: () => <ChangedPage />,
  run: () => <RunPage sample={leadSamples.run} first={running} />,
  paused: () => <RunPage sample={leadSamples.paused} first={paused} goal={{ state: 'paused', paused_at: pausedAt }} />,
  stopped: () => <RunPage sample={leadSamples.stopped} first={stoppedPieces} goal={{ state: 'stopped', stopped }} />,
  failed: () => <FailedPage />, main: () => <MainPage />, log: () => <LogPage />,
}

function titleOf(id: string) {
  const one = live.find((row) => row.id === id)
  return one && { title: one.title, href: `#${id}` }
}

export const tabs = ['Issues', 'Plan', 'Room', 'Pages', 'Settings'].map((name) => ({ id: name.toLowerCase(), name, href: `#${name.toLowerCase()}` }))

export function Head({ page, isLed = true, crew: all = known.crew, children }: { page: string; isLed?: boolean; crew?: typeof known.crew; children?: ReactNode }) {
  return (
    <PageHead title={PROJECT} tabs={tabs} page={page}>
      <span className="gallery-lead-faces">
        {isLed && <Portrait name={LEAD} face={FACE} size={24} />}
        {all.map(({ id, name, portrait }) => <Portrait key={id} name={name} face={portrait} size={24} />)}
      </span>
      {children}
      <Button look="primary" icon="plus" onPress={() => { say('This would open a new issue') }}>New issue</Button>
    </PageHead>
  )
}

/** The chat of the orchestrator, as the store of the window would give it. */
export function useLead(sample: LeadSample, first: Readonly<Record<string, string>> = {}) {
  const [page, setPage] = useState(sample.page)
  const [below, setBelow] = useState(sample.below)
  const [issues, setIssues] = useState<LiveIssue[]>(live)
  const [files, setFiles] = useState<readonly GoingAlong[]>([])
  const [off, setOff] = useState<string | undefined>(asked.has('off') ? NOT_NOW : undefined)
  const writing = useMadeUpDrafts({ ...first, ...(asked.get('typed') !== null && { words: asked.get('typed') ?? '' }) })
  const server = useServer()
  const next = useRef(1000)
  const isChanged = useRef(false)
  const [changed, setChanged] = useState<TalkProps['changed']>()
  /** Takes back whatever has this event, and all of the same step. */
  const takeBack = (event: number) => {
    setBelow((all) => {
      const step = Object.values(all).flatMap(({ did = [] }) => did.flatMap(({ lines }) => lines)).find((line) => line.event === event)?.step
      return Object.fromEntries(Object.entries(all).map(([id, its]) => [id, {
        ...its,
        did: (its.did ?? []).map((did) => ({ ...did, lines: did.lines.map((line) => (line.event === event || (step != null && line.step === step) ? { ...line, undone: true } : line)) })),
      }]))
    })
  }
  const offer = (id: number, state: OfferState) => {
    setBelow((all) => Object.fromEntries(Object.entries(all).map(([said, its]) => [said, { ...its, offers: (its.offers ?? []).map((it) => (it.id === id ? { ...it, state } : it)) }])))
  }
  const others = useEffectEvent((): Partial<Others> => ({
    issues: setIssues,
    page: setPage,
    below: setBelow,
    off: (why) => { setOff(why ?? undefined) },
    changedSince: () => { isChanged.current = true },
    ask: () => { const last = page.said.at(-1); if (last) setBelow((all) => ({ ...all, [last.id]: { asks: [question] } })) },
  }))
  useEffect(() => {
    const there = window as unknown as { lead?: Partial<Others> }
    there.lead = { ...there.lead, ...others() }
  }, [page])

  const one = (by: ChatSaid['by'], words: string, state: ChatSaid['state']): ChatSaid => ({ id: ++next.current, by, words, files: [], state, model: null, at: Date.now() })
  const nothing = (what: string) => (...given: unknown[]) => { did(what, ...given.filter((it) => typeof it !== 'function')) }
  const does: ChatDoes = {
    onSay: (words, then) => {
      did('say', words)
      server.send('say', () => {
        then()
        setPage((now) => ({ ...now, chat: { ...now.chat, state: 'writes' }, said: [...now.said, one('owner', words, 'whole'), one('model', '', 'coming')] }))
      })
    },
    onStop: () => { did('stop'); server.send('stop', () => { setPage((now) => ({ ...now, chat: { ...now.chat, state: 'quiet' }, said: now.said.map((it) => (it.state === 'coming' ? { ...it, state: 'stopped' as const } : it)) })) }) },
    onGoOn: nothing('go on'),
    onAskAgain: nothing('ask again'),
    onOlder: nothing('older'),
    onAddFiles: (added) => {
      did('files', added.map(({ name }) => name))
      setFiles((now) => [...now, ...added.map((file, i): GoingAlong => ({ key: `${file.name} ${String(now.length + i)}`, name: file.name, size: file.size, isPicture: file.type.startsWith('image/'), state: 'here' }))])
    },
    onLeaveOut: (key) => { setFiles((now) => now.filter((file) => file.key !== key)) },
    onRename: nothing('rename'),
    onTune: (tuning, instructions, then) => { did('tune', tuning); server.send('tune', () => { setPage((now) => ({ ...now, tuning: withTuning(now.tuning, tuning), instructions: instructions ?? now.instructions })); then() }) },
    onUsual: nothing('usual'),
    onMoney: nothing('money'),
    onOtherModel: (model, then) => { did('model', model.name); server.send('model', () => { then(); setPage((now) => ({ ...now, tuning: {}, chat: { ...now.chat, model: model.name, place: model.place } })) }) },
    onAskToo: (model, given, then) => { did('ask too', model.name, given?.words); server.send('ask_too', then) },
    onMakeIssue: (issue) => { did('issue', issue); say('This would open a new issue') },
    onTrash: nothing('trash'),
    onSignIn: nothing('sign in'),
  }
  const chat: LeadChat = { page, models, accounts, more, writing, files, saving: server.saving, does, off }
  const talk: Omit<TalkProps, 'place'> = {
    lead: leadName({ shown_name: NAMED }),
    face: FACE,
    project: PROJECT,
    chat,
    below,
    foot: sample.foot,
    onChats: () => { did('chats'); say('This would open the same chat under Chats') },
    issueOf: (id) => issues.find((row) => row.id === id),
    hrefOf: (id) => `#${id}`,
    known,
    ownerName: 'Owner',
    faceOf: (name) => known.crew.find((it) => it.name === name)?.portrait ?? null,
    saving: server.saving,
    changed,
    onKeep: () => { did('keep'); setChanged(undefined) },
    onTakeOffer: (id, then) => { did('take', id); server.send(`take ${String(id)}`, () => { then(); offer(id, 'taken') }) },
    onLeaveOffer: (id, then) => { did('leave', id); server.send(`leave ${String(id)}`, () => { then(); if (!asked.has('stays')) offer(id, 'left') }) },
    onAnswer: (id, answer, then) => {
      did('answer', id, answer)
      server.send(`answer ${String(id)}`, () => {
        then()
        setBelow((all) => Object.fromEntries(Object.entries(all).map(([said, its]) => [said, { ...its, asks: (its.asks ?? []).map((it) => (it.id === id ? { ...it, answer, answered_at: Date.now() } : it)) }])))
      })
    },
    onUndo: (event, anyway) => {
      did('undo', event, anyway)
      server.send(`undo ${String(event)}`, () => {
        if (isChanged.current && anyway === null) {
          setChanged({ event, shown: 'mark-1', since: [{ what: 'TST-23', field: 'priority', called: 'priority', now: 'Urgent', back: 'Medium', by: 'agent-a', at: Date.now() - 60_000, also: null }] })
          return
        }
        setChanged(undefined)
        takeBack(event)
      })
    },
  }
  return { talk, writing, issues, server, off, setBelow, setIssues }
}

/** The panel, and the button that opens and closes it. */
export function usePanel(talk: Omit<TalkProps, 'place'>, issue: string | null = null) {
  const [isOpen, setOpen] = useState(!asked.has('closed'))
  const panelId = useId()
  const button = useRef<HTMLButtonElement>(null)
  return {
    ask: (
      <AskAbout
        ref={button}
        isOpen={isOpen}
        panelId={panelId}
        onPress={() => { pressAsk({ isOpen, issue, writing: talk.chat.writing, onOpen: () => { setOpen(true) }, onClose: () => { setOpen(false) } }) }}
      />
    ),
    panel: isOpen && <Talk id={panelId} {...talk} place={{ is: 'beside', onClose: () => { setOpen(false) }, returnTo: () => button.current }} />,
  }
}

function BesideBoard() {
  const [view, setView] = useState<View>({ ...usualView, layout: 'board' })
  const { talk, issues, off } = useLead(leadSamples.board)
  const { ask, panel } = usePanel(talk)
  return (
    <>
      <Head page="issues">{ask}</Head>
      <Beside panel={panel}>
        <Issues
          label={`Issues of ${PROJECT}`}
          kept="Kept for this project"
          rows={issues}
          lit={panel ? justChanged(talk.chat.page.said, talk.below) : []}
          {...{ known, today, view }}
          onView={setView}
          usual={usualView}
          showsProject={false}
          {...(off !== undefined && { off })}
          empty={<Empty title="There is nothing here yet" icon="list" />}
          onSearchEverything={(typed) => { say(`This would search everything for ${typed}`) }}
          whoIsOpen={null}
          onWho={(who) => { say(`This would show what ${who} is working on`) }}
          onOpen={(id) => { say(`This would open ${id}`) }}
          onEdit={() => { say('This would change it') }}
          onTrash={(ids) => { say(`${String(ids.length)} in the trash`) }}
        />
      </Beside>
    </>
  )
}

function BesideIssue() {
  const { talk } = useLead(leadSamples.issue, asked.has('closed') ? {} : { [ABOUT]: asked.get('about') ?? 'TST-14' })
  const { ask, panel } = usePanel(talk, 'TST-14')
  return <OneIssue around={(page) => page} given={{ ask, panel }} onCall={(...call) => { did('the issue', ...call) }} />
}

/** As wide as a chat on the page of the chats. */
function Offers() {
  const { talk } = useLead(leadSamples.offers)
  return (
    <>
      <h1 className="unseen">What it offers</h1>
      <div className="gallery-lead-wide">
        <Talk {...talk} place={{ is: 'beside', onClose: () => { say('This would close it') }, returnTo: () => null }} />
      </div>
    </>
  )
}

/** The pages beside the plan. They aren't built yet, so they only show with `&tabs=1`. */
const planTabs = asked.has('tabs') ? ['Chat', 'Log', 'Permissions'].map((name) => ({ id: name.toLowerCase(), name, href: `#${name.toLowerCase()}` })) : []
const planPlace = { is: 'plan', tabs: planTabs, tab: 'chat' } as const

/** What the tests do to one more thing, beside what `useLead` gives them. */
export function useOthers(name: string, set: unknown) {
  useEffect(() => {
    const there = window as unknown as { lead?: Record<string, unknown> }
    there.lead = { ...there.lead, [name]: set }
  }, [name, set])
}

const onTalk = () => { did('talk'); say('This would open the chat') }

/** Where the focus goes when the narrow chat closes: to the visible "Talk about it" button, else
    the page's title, else the page itself. */
const talkReturnTo = () =>
  [...document.querySelectorAll<HTMLElement>('.lead-top-talk button')].find((one) => one.getClientRects().length > 0)
  ?? toTheTop()
  ?? document.querySelector<HTMLElement>('main')

/** Opens the chat in place of the plan in a narrow window, keeping the same draft, and restores
    focus to the plan when closed. */
function usePlanTalk(talk: Omit<TalkProps, 'place'>) {
  const [isTalkOpen, setTalkOpen] = useState(false)
  const returning = useRef(false)
  const wasOpen = useRef(false)
  useLayoutEffect(() => {
    if (wasOpen.current && !isTalkOpen) {
      if (returning.current) {
        returning.current = false
        talkReturnTo()?.focus()
      } else if (!document.activeElement || document.activeElement === document.body || !document.activeElement.isConnected) {
        const line = document.querySelector<HTMLElement>('.lead-talk textarea')
        ;(line && line.getClientRects().length > 0 ? line : talkReturnTo())?.focus()
      }
    }
    wasOpen.current = isTalkOpen
  }, [isTalkOpen])
  const openTalk = () => {
    did('talk')
    returning.current = false
    setTalkOpen(true)
    goToLine()
  }
  const closeTalk = () => {
    returning.current = true
    setTalkOpen(false)
  }
  const onWide = () => {
    returning.current = false
    setTalkOpen(false)
  }
  const onNarrow = () => {
    talkReturnTo()?.focus()
  }
  return {
    onTalk: openTalk,
    frame: {
      isTalkOpen,
      onWide,
      onNarrow,
      talk: (
        <Talk
          {...talk}
          place={
            isTalkOpen
              ? { is: 'beside', onClose: closeTalk, returnTo: talkReturnTo }
              : planPlace
          }
        />
      ),
    },
  }
}

function NotesPage() {
  const { talk, server, off } = useLead(leadSamples.notes)
  const chat = usePlanTalk(talk)
  const writing = useMadeUpDrafts()
  const [notes, setNotes] = useState<NotesView | null>(firstNotes)
  useOthers('notes', setNotes)
  return (
    <>
      <Head page="plan" />
      <PlanFrame writing={writing} notes={notes ?? undefined} {...chat.frame}>
        {notes ? (
          <Notes
            {...{ notes, writing, off }}
            onTalk={chat.onTalk}
            lead={talk.lead}
            face={FACE}
            project={PROJECT}
            sending={server.saving['make']}
            onNotNow={() => { did('not now') }}
            onMake={(taken, then) => {
              did('make', taken)
              server.send('make', () => {
                then()
                if (!asked.has('stays')) setNotes(null)
                sayMade(taken.length, notes.status, () => { did('undo all'); setNotes(notes) })
              })
            }}
          />
        ) : <Empty title="Nothing waits here" icon="list" />}
      </PlanFrame>
    </>
  )
}

function GoalPage() {
  const { talk, server, off } = useLead(leadSamples.goal)
  const chat = usePlanTalk(talk)
  const writing = useMadeUpDrafts()
  const drop = useThrowAway({ drafts: writing.drafts, throwAway: writing.throwAway, write: writing.begin })
  const [goal, setGoal] = useState(firstGoal)
  useOthers('goal', setGoal)
  useOthers('forget', server.forget)
  const next = useRef(100)
  /** As `useField` of the store. */
  const field: UseGoalField = (name, shown) => {
    const draft = writing.drafts[name]
    const save = () => {
      if (!draft) return
      const { from, text } = draft
      if (text === from) {
        writing.throwAway(name)
        return
      }
      did('save', name, from, text)
      server.send(name, () => {
        if (shown !== from) {
          toast({ text: 'It was changed while you were writing', note: 'The window would ask here which one stays.', wrong: true })
          return
        }
        setGoal((now) => ({ ...now, text: name.endsWith('text') ? text : now.text, done_means: now.done_means.map((line) => (name.endsWith(` line ${String(line.id)}`) ? { ...line, text } : line)) }))
        writing.putAway(name, text)
      })
    }
    return {
      value: draft?.text ?? shown, isWritten: draft !== undefined, state: undefined,
      onChange: (text) => { writing.begin(name, text, shown) }, saveTyped: save, saveShown: save, reset: () => { writing.throwAway(name) },
    }
  }
  return (
    <>
      <Head page="plan" />
      <PlanFrame {...{ writing, goal, drop }} {...chat.frame}>
        <GoalNew
          {...{ goal, writing, drop, off }}
          onTalk={chat.onTalk}
          lead={talk.lead}
          face={FACE}
          project={PROJECT}
          useField={field}
          saving={server.saving}
          saved={Object.values(server.saving).some(({ isSaving }) => isSaving) ? 'saving' : 'saved'}
          onAddLine={(text, name, then) => {
            did('add', text)
            server.send(name, () => { then(); setGoal((now) => ({ ...now, done_means: [...now.done_means, { id: ++next.current, text }] })) })
          }}
          onTakeLine={(id) => { did('take line', id); server.send(takeLinePlace(id), () => { setGoal((now) => ({ ...now, done_means: now.done_means.filter((line) => line.id !== id) })) }) }}
          onTakeWish={(id) => { did('take wish', id); server.send(takeWishPlace(id), () => { setGoal((now) => ({ ...now, wishes: now.wishes.filter(({ said }) => said !== id) })) }) }}
          onAsk={() => { did('ask for a plan'); server.send(ASK_FOR_PLAN, () => { say('This would ask for a plan') }) }}
          onNotNow={() => { did('not now') }}
        />
      </PlanFrame>
    </>
  )
}

/** One more than on the board: whoever checks what the others did. */
const runsOn = ['Claude, account 1', 'Claude, account 2', 'Codex', 'GLM', 'Codex']
const crew: CrewView[] = [...known.crew, { id: 6, name: 'agent-f', family: 'model', portrait: 'skein-red', strengths: '', account: 'Codex', teams: [], teams_in_trash: [], on_shift: true }].map((one, i) => ({ ...one, account: runsOn[i] ?? null }))

function PlanPage({ isFew = false }: { isFew?: boolean }) {
  const { talk, writing, server, off } = useLead(isFew ? leadSamples.few : leadSamples.plan)
  const chat = usePlanTalk(talk)
  const its = isFew ? crew.slice(0, 2) : crew
  const drafts = useMadeUpDrafts()
  const [plan, setPlan] = useState(isFew ? few : firstPlan)
  useOthers('plan', setPlan)
  return (
    <>
      <Head page="plan" {...(isFew && { crew: its })} />
      <PlanFrame writing={drafts} {...chat.frame}>
        <PlanWaits
          {...{ plan, off }}
          onTalk={chat.onTalk}
          crew={its}
          ownerName="Owner"
          onAdd={() => { did('add an agent'); say('This would open the crew') }}
          goal={{ ...firstGoal, state: 'waits_for_yes' }}
          lead={talk.lead}
          face={FACE}
          saving={server.saving}
          onWho={(key, before, to, then) => {
            did('who', key, before, to)
            server.send(whoPlace(key), () => { setPlan((now) => ({ ...now, version: now.version + 1, pieces: now.pieces.map((one) => (one.key === key ? { ...one, who: to } : one)) })); then() }, then)
          }}
          onWrite={(words) => { did('write', words); writeInto(writing, words); goToLine(chat.onTalk) }}
          onLook={() => { did('look'); server.send(LOOK, () => { say('This would open the window of the Mac for your yes') }) }}
          onNotNow={() => { did('not now') }}
        />
      </PlanFrame>
    </>
  )
}

/** What "Pause" and "Stop everything" do, wherever they stand. */
function useRun(server: ReturnType<typeof useServer>, first: RunningPiece[], before: Partial<GoalView> = {}) {
  const [pieces, setPieces] = useState(first)
  const [goal, setGoal] = useState<GoalView>({ ...firstGoal, state: 'running', ...before })
  useOthers('pieces', setPieces)
  useOthers('running', setGoal)
  return {
    pieces, goal, saving: server.saving,
    onPause: () => { did('pause'); server.send(PAUSE, () => { setGoal((now) => ({ ...now, state: 'paused', paused_at: Date.now() })) }) },
    onGoOn: () => { did('go on'); server.send(GO_ON, () => { say('This would open the window of the Mac for your yes') }) },
    onStop: () => {
      did('stop everything')
      server.send(STOP, () => {
        setGoal((now) => ({ ...now, state: 'stopped', stopped: { ...(now.stopped ?? stopped), at: Date.now() } }))
        setPieces((all) => all.map((one) => (isStillAtWork(one) ? { ...one, state: { stopped: { doing: null } } } : one)))
      })
    },
  }
}

function RunPage({ sample, first, goal: before }: { sample: LeadSample; first: RunningPiece[]; goal?: Partial<GoalView> }) {
  const { talk, writing, server, off } = useLead(sample)
  const chat = usePlanTalk(talk)
  const drafts = useMadeUpDrafts()
  const run = useRun(server, first, before)
  return (
    <>
      <Head page="plan" />
      <PlanFrame writing={drafts} {...chat.frame}>
        <PlanRuns
          {...{ ...run, crew, off }}
          onTalk={chat.onTalk}
          ownerName="Owner"
          since={began}
          lead={talk.lead}
          face={FACE}
          onWrite={(words) => { did('write', words); writeInto(writing, words); goToLine(chat.onTalk) }}
        />
      </PlanFrame>
    </>
  )
}

function ChangedPage() {
  const { talk, server, off } = useLead(leadSamples.changed)
  const chat = usePlanTalk(talk)
  const drafts = useMadeUpDrafts()
  return (
    <>
      <Head page="plan" />
      <PlanFrame writing={drafts} {...chat.frame}>
        <PlanChanged
          {...{ changes, crew, same, off }}
          onTalk={chat.onTalk}
          goal={{ ...firstGoal, state: 'running' }}
          at={changedAt}
          ownerName="Owner"
          lead={talk.lead}
          face={FACE}
          saving={server.saving}
          onLeave={() => { did('leave the changes'); server.send(LEAVE, () => { say('This would leave the plan as it was') }) }}
          onLook={() => { did('look'); server.send(LOOK, () => { say('This would open the window of the Mac for your yes') }) }}
        />
      </PlanFrame>
    </>
  )
}

/** What a page that asks something needs beside its question. */
function useAsked(sample: LeadSample, first: RunningPiece[]) {
  const { talk, server, off } = useLead(sample)
  const chat = usePlanTalk(talk)
  const writing = useMadeUpDrafts()
  const [its, setIts] = useState(crew)
  useOthers('crew', setIts)
  const run = useRun(server, first, { state: 'waits_for_you' })
  const page = { ...run, crew: its, ownerName: 'Owner', lead: talk.lead, face: FACE, writing, sending: server.saving['ask'], off, onTalk: chat.onTalk }
  return { chat, server, writing, page }
}

function FailedPage() {
  const { chat, server, writing, page } = useAsked(leadSamples.failed, failedPieces)
  const [failed, setFailed] = useState<FailedView | null>(firstFailed)
  useOthers('failed', setFailed)
  return (
    <>
      <Head page="plan" />
      <PlanFrame writing={writing} failed={failed ?? undefined} {...chat.frame}>
        {failed ? (
          <PlanFailed {...page} failed={failed} onAnswer={(answer, then) => { did('answer', answer); server.send('ask', () => { then(); if (!asked.has('stays')) setFailed(null) }) }} />
        ) : <Empty title="Nothing waits here" icon="list" />}
      </PlanFrame>
    </>
  )
}

function MainPage() {
  const { chat, server, writing, page } = useAsked(leadSamples.main, mainPieces)
  const [fails, setFails] = useState<MainFailsView | null>(mainFails)
  useOthers('main', setFails)
  return (
    <>
      <Head page="plan" />
      <PlanFrame writing={writing} {...chat.frame}>
        {fails ? (
          <MainFails {...page} fails={fails} onAnswer={(way, then) => { did('answer', way); server.send('ask', () => { then(); if (!asked.has('stays')) setFails(null) }) }} />
        ) : <Empty title="Nothing waits here" icon="list" />}
      </PlanFrame>
    </>
  )
}

function LogPage() {
  return (
    <>
      <Head page="plan" />
      <Log lines={log} lead={leadName({ shown_name: NAMED })} face={FACE} ownerName="Owner" planHref="#plan" />
    </>
  )
}

/** In the app the frame is drawn by the Mac's own part. Here it stands on the page, to look at. */
function YesPage() {
  const server = useServer()
  const [shown, setShown] = useState(firstShown)
  const [isOpen, setOpen] = useState(true)
  const [its, setIts] = useState(crew)
  useOthers('shown', setShown)
  useOthers('crew', setIts)
  return (
    <>
      <Head page="plan" />
      <BehindYes goal={shown.goal} steps={shown.plan.pieces.length} lead={leadName({ shown_name: LEAD })} face={FACE} onTalk={onTalk} />
      {isOpen && (
        <Yes
          {...{ shown }}
          crew={its}
          ownerName="Owner"
          sending={server.saving['yes']}
          off={asked.has('off') ? NOT_NOW : undefined}
          onYes={(seal, covers, then) => { did('yes', seal, covers); server.send('yes', () => { then(); if (!asked.has('stays')) setOpen(false) }) }}
          onNo={() => { did('no'); setOpen(false) }}
        />
      )}
    </>
  )
}

function NonePage() {
  const writing = useMadeUpDrafts()
  const server = useServer()
  const [isOpen, setOpen] = useState(false)
  const [isGiven, setGiven] = useState(false)
  const isSigned = asked.get('signed') !== '0'
  const [off, setOff] = useState<string | undefined>(asked.has('off') ? NOT_NOW : undefined)
  useOthers('off', setOff)
  return (
    <>
      <Head page="plan" isLed={isGiven} />
      {isGiven ? <Empty title="Now somebody leads this project" icon="check" /> : <NobodyLeads off={off} onChoose={() => { setOpen(true) }} />}
      {isOpen && (
        <LeadSet
          {...{ crew, writing, off, more }}
          project={PROJECT}
          retired={[]}
          models={isSigned ? models : []}
          accounts={isSigned ? accounts : []}
          accountsHref="#accounts"
          sending={server.saving['lead']}
          onGive={(lead, then) => { did('give', lead); server.send('lead', () => { then(); setOpen(false); setGiven(true) }) }}
          onClose={() => { setOpen(false) }}
          returnTo={() => document.querySelector<HTMLElement>('.lead-none .button')}
        />
      )}
    </>
  )
}
