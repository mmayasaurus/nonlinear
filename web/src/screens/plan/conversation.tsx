import { Fragment, useMemo, useState } from 'react'
import { Button } from '../../parts/button.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { TextLink } from '../../parts/link.tsx'
import { issueId } from '../../parts/pieces.ts'
import { toast } from '../../parts/toast.tsx'
import { Refused } from '../../parts/refused.tsx'
import { useAnswer, useBasics, useRows, useSend, useStore, useWhichData } from '../../store/hooks.tsx'
import type { AskView } from '../../wire/AskView.ts'
import type { ChatOffer } from '../../wire/ChatOffer.ts'
import { Chat } from '../chats/chat.tsx'
import { useOlder } from '../history/titles.ts'
import { addressOf } from '../shell/screen.ts'
import { useUndoing } from '../shell/undoing.tsx'
import type { ChatProps } from './from-chats.ts'
import { activeLead } from './lead-set.tsx'
import { Live } from './live.tsx'
import type { BelowAll, NotesTaken } from './made-of.ts'
import { Asks, Long, Offer } from './offer.tsx'
import { ABOUT } from './talk.tsx'
import { ask, leadName, memberName, tookInWords, type LeadName } from './words.ts'

export const planHref = (project: number, notes?: number) =>
  addressOf('/project/:project/:page?', { project }) + '?way=orchestrator' + (notes === undefined ? '' : '&notes=' + String(notes))

/** The card and the list of edited titles make the same decision, against the same version. */
export function useTake() {
  const undoing = useUndoing()
  const taking = useSend()
  const known = useBasics()
  const nameOf = (number: number) => memberName(known, number)
  const take = ({ seal, offer }: ChatOffer, taken: NotesTaken, then: () => void) => {
    taking.send({ window: { chats: { take_offer: { id: offer.id, seal, taken: [...taken] } } } }, (result) => {
      if (result) {
        const text = tookInWords({ ...offer, state: 'taken' }, nameOf) + '.'
        if (result.events.length === 0) toast({ text })
        else undoing.changed(text, result.events, result.issues)
      }
      then()
    })
  }
  return { taking, take, nameOf, undo: undoing.undo }
}

interface DecisionProps {
  item: ChatOffer
  project: number
  lead: LeadName
  face: string | null
  off: string | undefined
  returnTo: ReturnTo
}

function Decision({ item, project, ...card }: DecisionProps) {
  const { taking, take, nameOf, undo } = useTake()
  const data = useWhichData()
  const undoing = useUndoing()
  const leaving = useSend(undoing.sent)
  const { offer, seal, taken, undone, undo_event: event } = item
  const ids = taken?.issues ?? []
  const [show, expand] = useState(false)
  return (
    <Offer
      {...card}
      {...{ offer, taking, leaving, nameOf, undone }}
      created={taken?.issues.length}
      reviewHref={item.notes ? planHref(project, offer.id) : undefined}
      onTake={(then) => { take(item, [], then) }}
      onLeave={(then) => {
        leaving.send({ window: { chats: { leave_offer: { id: offer.id, seal } } } }, (decision) => {
          if (decision !== undefined) undoing.changed('Declined the proposal.', [decision], [])
          then()
        })
      }}
      after={
        <>
          <div className="lead-card-acts">
            {taken && !undone && ids.map((issue) => <TextLink key={issue} href={addressOf('/issue/:issue', { issue })}>{issue}</TextLink>)}
            {event !== null && <Button look="text" off={card.off} onPress={() => { undo(event, Math.max(0, ids.length - 1), undefined, data) }}>Undo</Button>}
            <Button look="text" aria-expanded={show} onPress={() => { expand(!show) }}>{show ? 'Hide suggestion' : 'Show original suggestion'}</Button>
          </div>
          {show && <Original item={item} nameOf={nameOf} />}
        </>
      }
    />
  )
}

/** Closed suggestions can still be read, even after a different agent takes the role. */
function Original({ item: { offer: { what, why } }, nameOf }: { item: ChatOffer; nameOf: (id: number) => string }) {
  if ('make_issues' in what) return (
    <ol className="lead-lines">
      {what.make_issues.issues.map(({ title: suggestion, description }, index) => (
        <li key={index}>
          <strong><Long>{suggestion}</Long></strong>
          <p><Long>{description}</Long></p>
        </li>
      ))}
    </ol>
  )
  const action = 'trash' in what ? `Move ${what.trash.issue} to Trash`
    : 'give_to' in what ? `Give ${what.give_to.issue} to ${nameOf(what.give_to.crew)}`
    : 'end_claim' in what ? `End the claim on ${what.end_claim.issue}`
    : `Mark ${what.mark_done.issue} as done`
  return <div><p><Long>{action}</Long></p>{why && <p><Long>{why}</Long></p>}</div>
}

function Question({ question, chat, writing, ...card }: Omit<DecisionProps, 'item' | 'project'> & {
  question: AskView
  chat: number
  writing: ChatProps['writing']
}) {
  const sending = useSend()
  return (
    <Asks
      {...card}
      {...{ writing, sending }}
      ask={question}
      onAnswer={(words, then) => sending.send({ window: { chats: { say: { chat, words, files: [], purpose: { answer_to: question.id } } } } }, then)}
    />
  )
}

/** The same answer, current issue rows and buttons appear in Chats and next to the project. */
export function useConversation(props: ChatProps) {
  const store = useStore()
  const known = useBasics()
  const rows = useRows()
  const chat = props.page.chat
  const project = known.projects.find(({ id }) => id === chat.lead_project)
  const crew = known.crew.find(({ id }) => id === chat.lead_crew)
  const active = !!project && !!crew && activeLead(project, known.crew) === crew
  const sendOff = active ? undefined : project
    ? 'This chat is read-only. Open the project’s Plan tab to continue.'
    : 'This chat is read-only because the project is unavailable.'
  const lead = leadName(active ? project : { shown_name: null })
  const face = (active ? project.orchestrator_face : undefined) ?? crew?.portrait ?? null
  const { answer, problem } = useAnswer({ window: { chats: { offers: { chat: chat.id } } } }, { parts: ['chats', 'projects', 'crew', 'trash', 'teams'], anyIssue: true })
  const offers = useMemo(() => new Map(answer?.map((one) => [one.answer, one])), [answer])
  // While the last block comes in, it is neither prose nor a button. Only the server can make it a card.
  const said = useMemo(() => props.page.said.map((one) => {
    if (one.by !== 'model' || one.state !== 'coming') return one
    const at = one.words.search(/^```nonlinear\s*$/m)
    return at === -1 ? one : { ...one, words: one.words.slice(0, at) }
  }), [props.page.said])
  const mentioned = useMemo(() => {
    const teams = new Set(known.teams.map(({ prefix }) => prefix))
    return new Map(said.flatMap((one) => {
      if (one.by !== 'model' || one.state !== 'whole') return []
      const ids = [...new Set(one.words.match(issueId))].filter((id) => teams.has(id.slice(0, id.indexOf('-'))))
      return [[one.id, { ids, said: one.at, question: one.ask }] as const]
    }))
  }, [said, known.teams])
  const older = useOlder([...mentioned.values()].flatMap(({ ids }) => ids))
  const here = useMemo(() => ({
    known,
    issueOf: (id: string) => store.row(id) ?? older.rows.get(id),
    hrefOf: (issue: string) => addressOf('/issue/:issue', { issue }),
  }), [known, store, older.rows])
  const below = useMemo<BelowAll>(() => Object.fromEntries([...mentioned].map(([id, { question }]) => {
    const item = offers.get(id)
    return [id, { offers: item ? [item.offer] : [], asks: question ? [question] : [] }]
  })), [mentioned, offers])
  const afterMessage = (id: number, returnTo: ReturnTo) => {
    const about = mentioned.get(id)
    const item = offers.get(id)
    if (!about?.ids.length && !item && !about?.question) return null
    const card = { lead, face, returnTo, off: props.off ?? sendOff }
    return (
      <Fragment key={'below ' + String(id)}>
        {about && about.ids.length > 0 && <Live {...here} {...about} older={older} />}
        {item && chat.lead_project !== undefined && <Decision key={item.offer.id} {...card} item={item} project={chat.lead_project} />}
        {about?.question && <Question {...card} question={about.question} chat={chat.id} writing={props.writing} />}
      </Fragment>
    )
  }
  const projectFoot = <Refused what="Couldn’t check the suggestions.">{problem}</Refused>
  return { here, lead, face, project, active, rows, below, offers: answer, chat: { ...props, page: { ...props.page, said }, afterMessage, projectFoot, sendOff } }
}

export function ProjectConversation(props: ChatProps) {
  const { project, chat } = useConversation(props)
  const { writing, does } = chat
  const issue = writing.drafts[ABOUT]?.text ?? null
  return (
    <Chat
      {...chat}
      does={{
        ...does,
        onSay: (words, then) => does.onSay(ask(issue, words), () => {
          then()
          if (issue !== null) writing.putAway(ABOUT, issue)
        }),
      }}
      projectFoot={
        <>
          {chat.projectFoot}
          {project && <TextLink href={planHref(project.id)}>{project.name} · Plan</TextLink>}
          {chat.sendOff && <div>{chat.sendOff}</div>}
          {issue !== null && <Button look="text" icon="close" onPress={() => { writing.throwAway(ABOUT) }}>Stop asking about {issue}</Button>}
        </>
      }
    />
  )
}
