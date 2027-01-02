import { activeScreen } from '../../parts/panes/active.ts'
import { use, useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { textOf } from '../../parts/drafts.ts'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem } from '../../parts/menu.tsx'
import { AllOff } from '../../parts/off.tsx'
import { askOfDraft, goneAnswer, questionOf } from '../../parts/question.tsx'
import { Refused } from '../../parts/refused.tsx'
import { isShown } from '../../parts/stays-shown.ts'
import { useThrowAway } from '../../parts/thrown-away.ts'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import type { ChatSaid } from '../../wire/ChatSaid.ts'
import type { ModelView } from '../../wire/ModelView.ts'
import { KeyChatFoot } from '../keys/chat-spend.tsx'
import { inSmallWindow, mayAttach, taken } from '../files/drop.tsx'
import {
  AfterMessage, ChatUsage, ContextUsed, Fine, useHandoff, isBusy, issueFrom, modelOf, More, NOT_KEPT, OtherModel, paidSays, plainSetting, plainWords, Said, settingOfDraft, Trouble, Tune, useChatTools, useLimitWait, useTuner, useWish, TEXT_ONLY, waitsFor, whyHeld, whyNoSending, WORDS, Write, Where,
  type ChatProps, type ChatWriting, type GoingAlong,
} from './from-chats.ts'
import { Changed, type Undoing } from './changed.tsx'
import { toTalk, toTheTop } from './frame.tsx'
import { Live, type IssuesHere } from './live.tsx'
import type { BelowAll } from './made-of.ts'
import { Asks, Offer, Rests, Step } from './offer.tsx'
import { PageHeadTabs, type PageTab } from './tabs.tsx'
import { ask, cut, intoLine, memberName, type LeadName } from './words.ts'
import './plan.css'

/** The draft that says which issue the next message is about, among those of the chat. */
export const ABOUT = 'about'

/** Where the answer to each of these is told, in `saving`. */
export const takePlace = (offer: number) => `take ${String(offer)}`
export const leavePlace = (offer: number) => `leave ${String(offer)}`
export const askPlace = (ask: number) => `answer ${String(ask)}`

/** Puts the number of an issue into the line of the chat. What stands in the line stays. */
export function askAbout(writing: Pick<ChatWriting, 'write'>, issue: string) {
  writing.write(ABOUT, issue, '', 'choice')
}

/** Writes the beginning of a message into the line of the chat, below what stands there. */
export function writeInto(writing: Pick<ChatWriting, 'write' | 'drafts'>, words: string) {
  writing.write(WORDS, intoLine(textOf(writing, WORDS), words))
}

/** Leads into the line of the chat, with the caret at its end. `elsewhere`: what to do if the chat
    has no room beside the page, such as opening it on the page of the chats. */
export function goToLine(elsewhere?: () => void) {
  // The words that were just written into it come first.
  const screen = activeScreen()
  requestAnimationFrame(() => {
    if (screen !== activeScreen()) return
    const line = screen.querySelector<HTMLTextAreaElement>('.lead-talk .chat-write textarea')
    if (!line || !isShown(line)) {
      elsewhere?.()
      return
    }
    line.focus()
    line.setSelectionRange(line.value.length, line.value.length)
  })
}

export type LeadChat = Omit<ChatProps, 'panes' | 'putAway' | 'moves' | 'isNow'>

export interface TalkProps extends IssuesHere, Undoing {
  /** For `aria-controls` on the button that opens this panel. */
  id?: string | undefined
  lead: LeadName
  /** Its `portrait`. */
  face: string | null
  /** The name of the project that it leads. */
  project: string
  /** Its chat, as the page of the chats has it. */
  chat: LeadChat
  below: BelowAll
  onTakeOffer: (offer: number, then: () => void) => void
  onLeaveOffer: (offer: number, then: () => void) => void
  onAnswer: (ask: number, answer: string, then: () => void) => unknown
  /** One sentence below the line: what a message can set off, and what not. */
  foot: string
  /** The same chat on the page Chats. */
  onChats: () => void
  /** `beside` another page it says what it leads, and can be closed. On the page of the plan it
      stays, and has pages of its own. */
  place: { is: 'beside'; onClose: () => void; returnTo: ReturnTo; wasClosed?: () => true | undefined } | { is: 'plan'; tabs?: readonly PageTab[]; tab?: string }
}

/** The chat with a project's orchestrator, as a panel beside the page that one looks at. It is
    the same chat everywhere, so what stands in its line goes along. */
type Panel = Pick<TalkProps, 'id' | 'lead' | 'face' | 'project' | 'chat' | 'below' | 'foot' | 'onChats' | 'place' | keyof IssuesHere>
export function Talk(props: TalkProps | Panel) {
  return <One key={props.chat.page.chat.id} {...props} />
}

function One(props: TalkProps | Panel) {
  const { id, lead, face, project, below, foot, onChats, place, issueOf, hrefOf, known } = props
  const { page, models, accounts, more = {}, moreOfChat, writing, files = [], saving = {}, does, off, pictureOf,
    afterMessage, companyKeys, keyPrices, accountsHref, onBrowseKeyModels, onManageKeys, isLoading, modelProblem, textOnly } = props.chat
  const actions = 'onTakeOffer' in props ? props : undefined
  const { chat, said } = page
  const here = { issueOf, hrefOf, known }
  const sent = actions?.saving ?? {}
  const model = modelOf(chat, models)
  const about = model && more[model.id]
  const limitWait = useLimitWait(page)
  const [opens, setOpens] = useState<'tune' | 'fine' | 'goes_on' | 'too' | 'sees' | null>(null)
  const { box, ...tools } = useChatTools(props.chat, setOpens)
  // Whoever closes it did so here. Else the keys rest.
  const beside = place.is === 'beside' ? place : undefined
  const panel = useGoesAway<HTMLElement>(beside?.returnTo ?? toTheTop, beside?.wasClosed)
  const field = () => panel.current?.querySelector<HTMLTextAreaElement>('.chat-write textarea')
  /** Where the focus goes from what hangs on the chat. A narrower window can have hidden the chat. */
  const toLine = () => {
    const line = field()
    return line && isShown(line) ? line : toTalk()
  }
  const drop = useThrowAway(writing)
  const handoff = useHandoff({ page, does, saving, writing, drop, off: off ?? props.chat.sendOff, box, reveal: tools.reveal, returnTo: toLine })
  const menu = <>
    {tools.menu}
    {does.onRefresh && <MenuItem off={handoff.off} onAction={handoff.now}>Refresh context…</MenuItem>}
  </>
  const issue = writing.drafts[ABOUT]?.text ?? null
  const other = useWish(aModel, model, String(chat.id), saving.model, does.onOtherModel)
  /** Another model that the server doesn't have yet. */
  const chosen = other.open
  const tuner = useTuner({ page, writing, drop, saving: saving.tune, onTune: does.onTune })
  const paid = paidSays(model, about, page.tuning)
  /** What was typed for a question that is over, or for a setting that this model doesn't have. */
  const gone = (draft: string) => {
    const asked = askOfDraft(draft)
    if (asked !== null) {
      const one = said.flatMap((it) => below[it.id]?.asks ?? []).find(({ id }) => id === asked)
      return sent[askPlace(asked)]?.isSaving ? null : goneAnswer(one, page.more)
    }
    const setting = settingOfDraft(draft)
    if (setting === undefined || model?.can.some((one) => plainSetting(one).name === setting)) return null
    const label = models.flatMap(({ can }) => can.map(plainSetting)).find((one) => one.name === setting)?.label ?? setting
    return `in “${label}”, which ${chat.model} doesn’t have`
  }
  const isTuning = opens === 'tune' || opens === 'fine'
  const letGo = () => {
    writing.throwAway(ABOUT)
    field()?.focus()
  }
  const nos: [string, string | undefined][] = [
    ['Not changed.', isTuning ? undefined : tuner.refused ?? tuner.refusedLine],
    [NOT_KEPT, isTuning ? undefined : saving.usual?.refused],
    ['Not changed.', isTuning ? undefined : saving.money?.refused],
    ['It stays with this model.', saving.model?.refused],
    ['Not asked.', saving.ask_too?.refused],
    ['Access unchanged.', saving.work_pane?.refused],
  ]
  const whyNotNow = opens === 'goes_on' ? undefined : saving.ask_too?.isSaving ? 'Not before the last one has begun' : opens === 'sees' ? whyHeld(files) : undefined
  const away = about?.runs?.is === 'on_computer' && about.runs.away !== undefined ? about.runs.computer : undefined

  return (
    <aside
      ref={panel}
      {...(id !== undefined && { id })}
      className="lead-talk"
      aria-label={`Talk with ${lead.name}`}
      // A page beside it takes what is pasted anywhere on it. This is for the chat.
      onPaste={(event) => { event.stopPropagation() }}
      // Or the page beside it would lay its own ground over everything, and take the file.
      onDragEnter={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        event.stopPropagation()
      }}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        event.dataTransfer.dropEffect = off === undefined && !textOnly && !inSmallWindow(event.target) ? 'copy' : 'none'
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return
        // Or the web view would leave the page and open the file. And it isn't for the page beside.
        event.preventDefault()
        event.stopPropagation()
        // What hangs on this chat, as a small window does, isn't the chat.
        if (inSmallWindow(event.target)) return
        const { files: dropped, folders } = taken(event.dataTransfer)
        if (mayAttach(dropped, folders, textOnly ? TEXT_ONLY : off)) does.onAddFiles(dropped)
      }}
    >
      <header className={place.is === 'plan' ? 'lead-head lead-head-plan' : 'lead-head'}>
        <Portrait name={lead.start} face={face} size={place.is === 'plan' ? 32 : 21} silent />
        <h2><Words>{lead.start}</Words></h2>
        {place.is === 'beside' && <span className="lead-leads">leads <span><Words>{project}</Words></span><span>this project</span></span>}
        <span className="lead-panes">
          {place.is === 'plan' ? (
            <>
              <Menu label={`More about ${lead.name}`} width={272} button={<IconButton icon="more" label={`More about ${lead.name}`} size={28} />}>{menu}</Menu>
              <PageHeadTabs label={`Pages of ${lead.name}`} tabs={place.tabs ?? []} tab={place.tab} />
              <IconButton icon="comment" label="Open in Chats" size={28} onPress={onChats} />
            </>
          ) : (
            <>
              <IconButton icon="whole" label="Open in Chats" size={28} onPress={onChats} />
              <Menu label={`More about ${lead.name}`} width={272} button={<IconButton icon="more" label={`More about ${lead.name}`} size={28} />}>
                {menu}
                {does.onAskToo && <MenuItem icon="comment" off={off} onAction={() => { setOpens('too') }}>Ask another model too…</MenuItem>}
                <MenuItem icon="todo" onAction={() => { does.onMakeIssue(issueFrom(page)) }}>Create issue from reply</MenuItem>
              </Menu>
              <IconButton icon="close" iconSize={14} label="Close the panel" size={28} onPress={place.onClose} />
            </>
          )}
        </span>
      </header>

      <div className="handoff-layout">
      <div className="chat-main">
      {tools.search}
      <div ref={box} className="chat-said" role="group" aria-label="Conversation" tabIndex={0}>
        <div>
          {page.more && (
            <>
              <More look="quiet" size="small" again isPending={saving.older?.isSaving ?? false} onPress={does.onOlder} off={off}>Show what was said before</More>
              <Refused what="Not shown.">{saving.older?.refused}</Refused>
            </>
          )}
          <ol>
            {said.flatMap((one, i) => {
              if (one.by === 'note' && page.refresh?.note === one.id) return []
              const its = below[one.id]
              const card = { lead, face, off, returnTo: toLine }
              return [
                tools.day(i, one.at),
                <Said key={one.id} one={one} {...tools.message(one.id)}
                  onHandoff={handoff.open} onRestore={one.id === page.boundary ? handoff.restore : undefined} model={lead.start} waitsFor={limitWait.waitsFor ?? waitsFor(page, moreOfChat, away)} isLast={one === tools.last} pictureOf={pictureOf} />,
                afterMessage && <AfterMessage key={`after ${String(one.id)}`} id={one.id} render={afterMessage} returnTo={toLine} />,
                ...(its?.rests ?? []).map((line) => <Rests key={`rests ${line.key}`} line={line} />),
                ...(its?.steps ?? []).map((step) => <Step key={`step ${step.key}`} step={step} />),
                its?.issues && <Live key={`${String(one.id)} issues`} ids={its.issues} said={one.at} {...here} />,
                ...(its?.did ?? []).map((did, i) => {
                  const row = did.issue === null ? undefined : issueOf(did.issue)
                  return actions && <Changed key={`${String(one.id)} did ${String(did.lines[0]?.event ?? i)}`} {...actions} did={did} all={its?.did ?? []} titleOf={(id) => issueOf(id)?.title ?? ''} who={lead.name} off={off} issue={row && { kind: row.status_kind, href: hrefOf(row.id) }} />
                }),
                ...(its?.offers ?? []).map((offer) => actions && (
                  <Offer
                    key={`offer ${String(offer.id)}`}
                    {...card}
                    offer={offer}
                    nameOf={(crew) => memberName(known, crew)}
                    taking={sent[takePlace(offer.id)]}
                    leaving={sent[leavePlace(offer.id)]}
                    onTake={(then) => { actions.onTakeOffer(offer.id, then) }}
                    onLeave={(then) => { actions.onLeaveOffer(offer.id, then) }}
                  />
                )),
                ...(its?.asks ?? []).map((one) => actions && (
                  <Asks key={`ask ${String(one.id)}`} {...card} ask={one} writing={writing} sending={sent[askPlace(one.id)]} onAnswer={(words, then) => actions.onAnswer(one.id, words, then)} />
                )),
              ]
            })}
          </ol>
          <div role="status" className="chat-between">
            <AllOff value={off}>
              {!limitWait.hidesCard && <Trouble {...{ page, accounts, companyKeys, accountsHref, model, moreOfChat, saving, does }} returnTo={toLine} more={about} onOther={() => { setOpens('goes_on') }} />}
            </AllOff>
          </div>
        </div>
      </div>
      <Heard said={said} below={below} name={lead.start} />

      <div className="chat-lost"><YouWereWriting {...writing} drop={drop} gone={gone} /></div>

      <div className="chat-nos">
        {tools.workQuestion}
        {handoff.notice}
        {props.chat.projectFoot}
        {nos.map(([what, no], i) => <Refused key={i} what={what}>{no}</Refused>)}
      </div>

      {tools.end}
      <AllOff value={off}>
        <ChatUsage {...{ page, models, accounts, companyKeys, more }} isShown={props.chat.showAccountUsage} off={off ?? props.chat.sendOff} onOther={() => { setOpens('goes_on') }} />
        <AboutIssue issue={issue} onLetGo={letGo} kind={(issue === null ? undefined : here.issueOf(issue)?.status_kind) ?? 'todo'} field={field}>
          {(chip) => (
            <Write said={said}
              to={lead.name}
              {...{ writing, files, saving }}
              does={{
                ...does,
                onSay: (words, then) =>
                  does.onSay(ask(issue, words), () => {
                    then()
                    if (issue !== null) writing.putAway(ABOUT, issue)
                  }),
              }}
              isBusy={isBusy(chat)}
              notNow={whyNoSending(page, about, companyKeys)}
              textOnly={textOnly ?? false}
              noPictures={about?.pictures === false}
              onAskOther={does.onAskToo ? () => { setOpens('sees') } : undefined}
              tune={
                <>
                  {chip}
                  <Tune
                    contextSettings={props.chat.contextSettings}
                    {...{ page, tuner, model, accounts, companyKeys, writing, saving, does }}
                    more={about}
                    isOpen={opens === 'tune'}
                    onOpen={(isOpen) => { setOpens((now) => (isOpen ? 'tune' : now === 'tune' ? null : now)) }}
                    onOther={() => { setOpens('goes_on') }}
                    onFine={() => { setOpens('fine') }}
                  />
                </>
              }
              foot={
                <>
                  {tools.foot(<ContextUsed page={page} off={handoff.off} onRefresh={does.onRefresh && handoff.now} />)}
                  <div>{foot}</div>
                  {!chat.work && afterMessage && ('key' in chat.place
                    ? <KeyChatFoot place={chat.place} said={page.said} more={page.more} companyKeys={companyKeys} />
                    : <Where talks={false} place={chat.place} runs={about?.runs} />)}
                  {paid !== undefined && <div className="costs-money"><Words>{paid}</Words></div>}
                </>
              }
            />
          )}
        </AboutIssue>
      </AllOff>

      </div>
      {handoff.panel}
      </div>
      {opens === 'fine' && model && (
        <Fine {...{ model, tuner, saving, off }} more={about} onUsual={does.onUsual} onMoney={does.onMoney} onClose={() => { setOpens(null) }} returnTo={toLine} />
      )}
      {(opens === 'goes_on' || opens === 'too' || opens === 'sees') && (
        <OtherModel
          what={opens}
          current={props.chat}
          {...{ models, accounts, more, isLoading, modelProblem, companyKeys, keyPrices, onManageKeys }}
          onBrowseKeyModels={onBrowseKeyModels && ((row) => { setOpens(null); onBrowseKeyModels(row, other.want) })}
          off={off ?? whyNotNow}
          {...(opens === 'sees' && { along: goAlong(textOf(writing, WORDS), files) })}
          last={opens === 'goes_on' && chosen ? { place: chosen.place, model: chosen.name } : chat}
          isChosen={chosen !== undefined}
          onSignIn={does.onSignIn}
          onPick={(one) => {
            const words = textOf(writing, WORDS)
            if (opens === 'goes_on') other.want(one)
            else if (opens === 'too') does.onAskToo?.(one, null, () => undefined)
            else does.onAskToo?.(one, { words: ask(issue, words), files: files.map(({ key }) => key) }, () => {
              writing.takeOut(WORDS, words)
              if (issue !== null) writing.putAway(ABOUT, issue)
            })
            setOpens(null)
          }}
          onClose={() => { setOpens(null) }}
          returnTo={toLine}
        />
      )}
    </aside>
  )
}

/** Of several models the last one counts. */
const aModel = {
  waits: (has: ModelView | undefined, had: ModelView | undefined, to: ModelView) => has?.id === had?.id && has?.id !== to.id,
  after: (_: ModelView | undefined, to: ModelView): ModelView | undefined => to,
  both: (_: ModelView, last: ModelView) => last,
}

/** What goes along to another model, as a sentence. */
function goAlong(words: string, files: readonly GoingAlong[]): string {
  const what = files.length > 1 ? 'the files' : 'the picture'
  if (words.trim() !== '') return `What you wrote and ${what} go along.`
  return files.length > 1 ? 'The files are included.' : 'The picture is included.'
}

/** What came to somebody who has to press something, by a key for each: a question, or an offer. */
const comingOf = (below: BelowAll, name: string) =>
  Object.values(below).flatMap(({ asks = [], offers = [] }) => [
    ...asks.flatMap(({ id, answer, question }) => (answer === null ? [[`ask ${String(id)}`, `${name} asks you: ${cut(questionOf(question).asked, 300)}`] as const] : [])),
    // The list of notes stands on the page of the plan, which says so by itself.
    ...offers.flatMap((offer) => (offer.state === 'open' && !('make_issues' in offer.what) ? [[`offer ${String(offer.id)}`, `${name} offers something: ${offer.words.button}.`] as const] : [])),
  ])

/** VoiceOver hears an answer once, when it is whole, and that there is something to press below it. */
function Heard({ said, below, name }: { said: readonly ChatSaid[]; below: BelowAll; name: string }) {
  const last = said.findLast(({ by }) => by === 'model')
  const [was, setWas] = useState(last)
  const [words, setWords] = useState('')
  /** What is new in this moment. The same as before isn't said again. */
  let answer: string | undefined
  if (was !== last) {
    setWas(last)
    if (last?.state === 'coming' && was?.id !== last.id) answer = `${name} is writing.`
    else if (last && last.state !== 'coming' && (was?.id === last.id ? was.state === 'coming' : was === undefined || last.id > was.id)) {
      // It can also be whole when it comes, or end without a word.
      const says = plainWords(last.words)
      answer = says === '' ? '' : `${name}: ${says}`
    }
  }
  let came: string[] = []
  const [hadBelow, setHadBelow] = useState(below)
  if (hadBelow !== below) {
    setHadBelow(below)
    const had = new Set(comingOf(hadBelow, name).map(([key]) => key))
    came = comingOf(below, name).flatMap(([key, says]) => (had.has(key) ? [] : says))
  }
  // In the same moment as an answer a question stands behind that.
  if (answer !== undefined || came.length > 0) setWords([answer ?? '', ...came].filter((one) => one !== '').join(' '))
  return <p className="unseen lead-heard" role="status">{words}</p>
}

interface AboutIssueProps {
  issue: string | null
  /** The kind of its status. */
  kind: string
  onLetGo: () => void
  field: () => HTMLTextAreaElement | null | undefined
  children: (chip: ReactNode) => ReactNode
}

/** The issue that the next message is about. It stands in the line, before the words. Backspace
    there takes it out, as a letter. */
function AboutIssue({ issue, kind, onLetGo, field, children }: AboutIssueProps) {
  const around = useRef<HTMLDivElement>(null)
  const chip = useWidth(around, '--lead-chip')
  const off = use(AllOff)
  const onKeyDown = (event: KeyboardEvent) => {
    const line = field()
    if (event.key !== 'Backspace' || issue === null || !line || event.target !== line) return
    // A key does as little as the button does.
    if (off !== undefined || line.selectionStart !== 0 || line.selectionEnd !== 0) return
    event.preventDefault()
    onLetGo()
  }
  return (
    <div ref={around} className="lead-write" data-about={issue ?? undefined} onKeyDown={onKeyDown}>
      <p className="unseen" role="status">{issue !== null && `Your next message is about ${issue}.`}</p>
      {children(
        issue !== null && (
          <span ref={chip} className="lead-chip">
            <Button size="tiny" icon={<StatusMark kind={kind} size={15} silent />} label={`About ${issue}. Take it out`} onPress={onLetGo}>
              {issue}
            </Button>
          </span>
        ),
      )}
    </div>
  )
}

/** Notes how wide something is, for a style of what stands around it. */
function useWidth(around: RefObject<HTMLElement | null>, name: string) {
  const watching = useRef<ResizeObserver | null>(null)
  useEffect(() => () => { watching.current?.disconnect() }, [])
  return useCallback((one: HTMLElement | null) => {
    watching.current?.disconnect()
    if (!one) return
    const note = () => { around.current?.style.setProperty(name, `${String(Math.ceil(one.getBoundingClientRect().width))}px`) }
    note()
    watching.current = new ResizeObserver(note)
    watching.current.observe(one)
  }, [around, name])
}
