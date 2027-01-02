import { activeScreen } from '../../parts/panes/active.ts'
import { use, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { Button } from '../../parts/button.tsx'
import { useGoesAway, useSentIt, type ReturnTo } from '../../parts/hanging.ts'
import { useVeilIsGone } from '../../parts/veil-is-gone.ts'
import { Words } from '../../parts/long-words.tsx'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import { Refused } from '../../parts/refused.tsx'
import { useAnswer, useBasics, useDrafts, useNotNow, useSend } from '../../store/hooks.tsx'
import type { ChatOffer } from '../../wire/ChatOffer.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import { LiveChat, useKeyModels, useSharedChatsData } from '../chats/live.tsx'
import { Problem } from '../panes/sending.tsx'
import { useGo, useWords } from '../shell/router.tsx'
import { useUndoing } from '../shell/undoing.tsx'
import { Assign } from './assign.tsx'
import { useConversation, useTake } from './conversation.tsx'
import { PlanFrame, Sheet, SheetHead, toTalk, toTheTop } from './frame.tsx'
import { chatHref, type ChatProps } from './from-chats.ts'
import { ImportNotes } from './import-notes.tsx'
import { activeLead, NobodyLeads } from './lead-set.tsx'
import { Live } from './live.tsx'
import { Notes } from './notes.tsx'
import { LeadPanel } from './panel.tsx'
import { askAbout, goToLine, Talk } from './talk.tsx'
import { goneFrom, leadName } from './words.ts'

export function useProjectChat(project: ProjectView) {
  const { crew } = useBasics()
  const eligible = activeLead(project, crew)
  const { answer, problem } = useAnswer(eligible ? { window: { chats: { plan: { project: project.id } } } } : undefined, { parts: ['projects', 'chats', 'crew', 'trash'] })
  return { answer: eligible ? answer : null, problem, eligible }
}

/** The orchestrator lives on the project's Plan tab. No conversation is created by looking at it. */
export function ProjectOrchestrator({ project }: { project: ProjectView }) {
  const { answer, problem, eligible } = useProjectChat(project)
  const writing = useDrafts(`project-${String(project.id)}`)
  const [choosing, choose] = useState(false)
  const off = useNotNow()
  const change = useRef<HTMLButtonElement>(null)
  const setup = () => { choose(true) }
  const controls = (
    <div className="lead-card-acts">
      <Button ref={change} off={off} onPress={setup}>{answer || !eligible ? 'Change orchestrator…' : 'Set up chat…'}</Button>
      <Remove project={project} />
    </div>
  )
  return (
    <>
      {answer === null && <YouWereWriting {...writing} gone={(name) => goneFrom(name, undefined, undefined)} />}
      {!project.orchestrator ? <NobodyLeads onChoose={setup} off={off} /> : answer === undefined ? <Problem>{problem}</Problem> : answer === null ? (
        <div className="lead-none">
          <div>
            {eligible ? (
              <>
                <h2 tabIndex={-1}>Set up a chat with <Words>{leadName(project).name}</Words></h2>
                <p>Choose a model to start this project’s chat.</p>
              </>
            ) : (
              <>
                <h2 tabIndex={-1}>Choose another orchestrator</h2>
                <p>This agent no longer works on the project. Choose someone from one of its teams.</p>
              </>
            )}
            {controls}
          </div>
        </div>
      ) : <ProjectTalk key={answer} project={project} id={answer} controls={controls} />}
      {choosing && <Assign project={project} chat={answer} close={() => { choose(false) }} returnTo={() => change.current ?? activeScreen().querySelector<HTMLElement>('.lead-none-choose button')} />}
    </>
  )
}

function Remove({ project }: { project: ProjectView }) {
  const undoing = useUndoing()
  const removing = useSend(undoing.sent)
  const sent = useSentIt(removing.isSaving)
  const button = useGoesAway<HTMLButtonElement>(toTheTop, sent.isOwn)
  const off = useNotNow()
  return (
    <>
      <Button
        ref={button}
        look="quiet"
        off={off}
        isPending={removing.isSaving}
        onPress={() => {
          sent.sent()
          removing.send({ edit: [{ what: { project: project.id }, changes: [{ field: 'orchestrator', from: project.orchestrator, to: null }] }] }, (events) => {
            sent.taken()
            undoing.changed(`Removed the orchestrator from ${project.name}. The conversation stays in Chats.`, events ?? [], [])
          })
        }}
      >Remove orchestrator</Button>
      <Refused what="The orchestrator stays.">{removing.refused}</Refused>
    </>
  )
}

interface Place {
  project: ProjectView
  panel?: { id: string; turn: number | undefined; onClose: () => void; returnTo: ReturnTo; wasClosed: () => true | undefined; issue: string | null }
  controls?: ReactNode
}

export function ProjectTalk({ id, ...place }: Place & { id: number }) {
  const off = useNotNow()
  const shared = useSharedChatsData()
  const { keyDialog, browseKeyModels } = useKeyModels(shared.companyKeys)
  return (
    <>
      <LiveChat {...shared} chat={id} off={off} onBrowseKeyModels={browseKeyModels}>
        {(chat) => <Inside {...place} props={chat} />}
      </LiveChat>
      {keyDialog}
    </>
  )
}

function Inside({ project, panel, controls, props }: Place & { props: ChatProps }) {
  const { here, lead, face, chat, below, rows, offers, active } = useConversation(props)
  const go = useGo()
  const [choice, review] = useWords('notes')
  // A retry in Not saved may finish on a different list or after this page has gone.
  const reviewing = useRef<{ choice: string; review: typeof review } | null>(null)
  useLayoutEffect(() => {
    reviewing.current = { choice, review }
    return () => { reviewing.current = null }
  }, [choice, review])
  const [talkOn, setTalkOn] = useState<string | null>(null)
  const isTalkOpen = talkOn === choice
  const writing = useDrafts(`project-${String(project.id)}`)
  const onTalk = () => { setTalkOn(choice); goToLine() }
  const onClose = () => {
    setTalkOn(null)
    requestAnimationFrame(() => { toTalk()?.focus() })
  }
  const leadPanel = use(LeadPanel)
  const free = useVeilIsGone(0, panel ? null : 0)
  const ask = useEffectEvent(() => {
    if (project.id !== chat.page.chat.lead_project) return
    const issue = panel ? panel.issue : leadPanel?.takeIssue(project.id)
    if (issue) askAbout(chat.writing, issue)
    if (panel || issue) goToLine(panel ? undefined : onTalk)
  })
  useEffect(() => {
    if (active && (panel?.turn !== undefined || free)) ask()
  }, [panel?.turn, active, free])
  const lists = offers?.filter(({ notes, offer }) => notes && offer.state === 'open') ?? []
  const item = lists.find(({ offer }) => String(offer.id) === choice)
  const off = chat.off
  const beside = panel !== undefined
  const issues = useMemo(() => {
    if (beside) return null
    const ids = rows.filter((row) => row.project === project.id && row.finished_at === null).map(({ id }) => id)
    return ids.length ? <ul><Live {...here} ids={ids} /></ul> : <p className="lead-intro">There are no open issues in this project.</p>
  }, [rows, here, project.id, beside])
  if (!active || project.id !== chat.page.chat.lead_project) return <Problem>The orchestrator has changed. Open the project’s Plan tab again.</Problem>
  const talk = (
    <Talk
      {...here}
      {...{ chat, lead, face, below }}
      id={panel?.id}
      project={project.name}
      onChats={() => { go.to(chatHref(chat.page.chat.id)) }}
      place={panel ? { is: 'beside', ...panel } : isTalkOpen ? { is: 'beside', onClose, returnTo: toTalk } : { is: 'plan' }}
      foot="You decide whether to make each suggested change."
    />
  )
  if (panel) return talk
  return (
    <PlanFrame talk={talk} writing={writing} notes={item?.notes ?? undefined} lists={offers ? lists.flatMap(({ notes }) => notes ?? []) : null} isTalkOpen={isTalkOpen} onWide={() => { setTalkOn(null) }}>
      {item?.notes ? (
        <Review
          key={item.offer.id}
          item={item}
          notes={item.notes}
          {...{ lead, face, writing, off, onTalk }}
          project={project.name}
          onMade={() => { if (reviewing.current?.choice === String(item.offer.id)) reviewing.current.review('') }}
          onNotNow={() => { review('') }}
        />
      ) : (
        <Sheet>
          <SheetHead {...{ lead, face, onTalk }} over={<Words>{project.name}</Words>} title="Open issues" />
          <div className="lead-card-acts">
            <ImportNotes {...{ project, chat, writing }} />
            {lists.map(({ offer, notes }) => (
              <Button key={offer.id} onPress={() => { review(String(offer.id)) }}>Review issues… ({notes?.found.length})</Button>
            ))}
          </div>
          {issues}
          {controls}
        </Sheet>
      )}
    </PlanFrame>
  )
}

/** One list of suggested issues. Each sends for itself, so what was refused for one isn't said at the next.
    Once the list is left, by whichever way, a refused request stands in "Not saved". */
function Review({ item, onMade, ...list }: Omit<ComponentProps<typeof Notes>, 'sending' | 'onMake'> & { item: ChatOffer; onMade: () => void }) {
  const { taking, take } = useTake()
  return <Notes {...list} sending={taking} onMake={(taken, then) => { take(item, taken, () => { then(); onMade() }) }} />
}
