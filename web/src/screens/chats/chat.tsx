import { use, useEffect, useEffectEvent, useId, useRef, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { isComposing } from '../../parts/composing.ts'
import { textOf } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuRule } from '../../parts/menu.tsx'
import { AllOff } from '../../parts/off.tsx'
import { Refused } from '../../parts/refused.tsx'
import { addQuoteToDraft, composeWithQuotes, mayHoldPasswords, readQuotesDraft, removeSentQuotesFromDraft } from '../../parts/side-tabs/code-quote.ts'
import type { SidebarQuotePayload } from '../../parts/side-tabs/code-tabs.tsx'
import { companyOfChat } from '../../parts/side-tabs/live-chat-sidebar.tsx'
import { SecretQuoteDialog } from '../../parts/side-tabs/quote-tags.tsx'
import { SideLayout } from '../../parts/side-tabs/side-tabs.tsx'
import { SidebarToggle } from '../../parts/side-tabs/toggle.tsx'
import { useThrowAway } from '../../parts/thrown-away.ts'
import { Title } from '../../parts/title.tsx'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import type { ChatPage } from '../../wire/ChatPage.ts'
import type { ChatSaid } from '../../wire/ChatSaid.ts'
import type { ModelView } from '../../wire/ModelView.ts'
import { inSmallWindow, mayAttach, taken } from '../files/drop.tsx'
import { useAfterMenu } from '../issue/in-place.tsx'
import { KeyChatFoot } from '../keys/chat-spend.tsx'
import { Fine } from './fine.tsx'
import { useFollowing } from './following.ts'
import { plainWords } from './heard.ts'
import { ChatLeaving, Goes } from './keeps-focus.tsx'
import type { MoreOfChat, RunsAt } from './not-in-wire.ts'
import { OtherModel, WorkProject } from './pick.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { NAME, settingOfDraft, WORDS, type ChatProps, type GoingAlong } from './props.ts'
import { More, Said } from './said.tsx'
import { Trouble, whyNoSending } from './trouble.tsx'
import { LeftOf, NOT_KEPT, paidSays, Tune } from './tune.tsx'
import { useTuner } from './tuner.ts'
import { Where } from './where.tsx'
import { chatName, isBusy, issueFrom, modelOf, placeIcon, placeName, plainSetting, WORK_NOTICE } from './words.ts'
import { useWish } from './wish.ts'
import { whyHeld, Write } from './write.tsx'
import './chat.css'

/** Of several models the last one counts. */
const aModel = {
  waits: (has: ModelView | undefined, had: ModelView | undefined, to: ModelView) => has?.id === had?.id && has?.id !== to.id,
  after: (_: ModelView | undefined, to: ModelView): ModelView | undefined => to,
  both: (_: ModelView, last: ModelView) => last,
}

/** One chat. It fills what it stands in, from 320 pixels on, and several of them can stand on one
    page: nothing in it is there only once. */
export function Chat(props: ChatProps) {
  // Nothing goes over to another chat: no open window, and no name that is being changed.
  return <One key={props.page.chat.id} {...props} />
}

function One({ page, contextSettings, projectName, models, isLoading, textOnly = false, accounts, companyKeys, keyPrices, accountsHref, onBrowseKeyModels, onManageKeys, onAddKey, more = {}, moreOfChat, writing, files = [], saving = {}, does, off, pictureOf, panes, putAway, moves, isNow = false, sidebar }: ChatProps) {
  const { chat, said } = page
  const model = modelOf(chat, models)
  const about = model && more[model.id]
  const name = chatName(chat)
  const [opens, setOpens] = useState<'tune' | 'fine' | 'goes_on' | 'too' | 'sees' | 'work' | null>(null)
  const [project, setProject] = useState<number | null>(null)
  const review = () => { does.onWork?.(null) }
  const [isNaming, setNaming] = useState(false)
  const [pendingSecret, setPendingSecret] = useState<SidebarQuotePayload | null>(null)
  /** Esc ended the naming, and with it this no of the server. */
  const [endedNo, setEndedNo] = useState<string>()
  const renameNo = saving.rename?.refused === endedNo ? undefined : saving.rename?.refused
  const last = said.at(-1)
  const box = useFollowing(said[0]?.id, last?.id, said.findLast(({ by }) => by === 'owner')?.id)
  const leaving = use(ChatLeaving)
  // To the trash, for example: then the page has the focus.
  const section = useGoesAway<HTMLElement>(leaving?.returnTo, () => (saving.trash?.isSaving ?? false) || (leaving?.isOwn?.() ?? false))
  const menu = useRef<HTMLButtonElement>(null)
  // The field comes once the menu has given the focus back.
  const begun = useRef('')
  const naming = useAfterMenu(() => { setNaming(true) }, (letters) => { writing.write(NAME, begun.current + letters) }, menu)
  const place = placeName(chat.place, accounts, about?.runs, companyKeys?.keys)
  const isAway = about?.runs?.is === 'on_computer' && about.runs.away !== undefined
  const words = textOf(writing, WORDS)
  const quotes = opens === 'sees' ? readQuotesDraft(writing) : []
  const along = composeWithQuotes(quotes, words)
  const field = () => section.current?.querySelector<HTMLElement>('.chat-write textarea')
  const other = useWish(aModel, model, String(chat.id), saving.model, does.onOtherModel)
  /** Another model that the server doesn't have yet. */
  const chosen = other.open
  const drop = useThrowAway(writing)
  const tuner = useTuner({ page, writing, drop, saving: saving.tune, onTune: does.onTune })
  const paid = paidSays(model, about, page.tuning)
  /** What was typed for a setting that this model doesn't have. */
  const gone = (draft: string) => {
    const setting = settingOfDraft(draft)
    if (setting === undefined || model?.can.some((one) => plainSetting(one).name === setting)) return null
    const label = models.flatMap(({ can }) => can.map(plainSetting)).find((one) => one.name === setting)?.label ?? setting
    return `in “${label}”, which ${chat.model} doesn’t have`
  }
  /** The small windows say it themselves as long as they are open. */
  const isTuning = opens === 'tune' || opens === 'fine'
  const nos: [string, string | undefined][] = [
    ['Not changed.', isTuning ? undefined : tuner.refused ?? tuner.refusedLine],
    [NOT_KEPT, isTuning ? undefined : saving.usual?.refused],
    ['Not changed.', isTuning ? undefined : saving.money?.refused],
    ['It stays with this model.', saving.model?.refused],
    ['Not asked.', saving.ask_too?.refused],
    ['Not in Trash.', saving.trash?.refused],
    ['Access unchanged.', saving.work_pane?.refused],
  ]
  /** Each of these begins a chat of its own, so none may take the place of another. */
  const whyNotNow = opens === 'goes_on' ? undefined : saving.ask_too?.isSaving ? 'Not before the last one has begun' : opens === 'sees' ? whyHeld(files) : undefined
  /** Nothing has answered here yet, so it stands in the middle. */
  const isFirstStart = chat.state === 'starts' && !moreOfChat?.line && !said.some(({ by }) => by === 'model')
  const company = sidebar?.company ?? companyOfChat(chat.place, about?.runs, companyKeys)

  const pickModel = (one: ModelView) => {
    if (opens === 'goes_on') other.want(one)
    else if (opens === 'too') does.onAskToo?.(one, null, () => undefined)
    else if (opens === 'sees') does.onAskToo?.(one, { words: along, files: files.map(({ key }) => key) }, () => {
      writing.takeOut(WORDS, words)
      removeSentQuotesFromDraft(writing, quotes)
    })
  }

  const handleQuote = (payload: SidebarQuotePayload) => {
    if (mayHoldPasswords(payload.path, payload.code, payload.serverFlagged)) {
      setPendingSecret(payload)
    } else {
      addQuoteToDraft(writing, payload)
    }
  }

  const handleOpenQuote = sidebar
    ? (quote: { path: string; from: number; to: number; issue?: string | undefined; folder?: string | undefined }) => {
        const issue = quote.issue ?? sidebar.quoteIssue
        if (!issue) return
        sidebar.controller.open({
          kind: 'diff',
          issue,
          folder: quote.folder,
          path: quote.path,
          lines: quote.from > 0 ? { from: quote.from, to: quote.to } : undefined,
        })
      }
    : undefined

  const defaultOverview = sidebar && (
    <div className="stabs-overview">
      <div className="stabs-chat-overview">
        <div className="stabs-chat-meta">
          <Icon {...placeIcon(chat.place, about?.runs)} size={20} />
          <span>
            <strong><Words>{chat.model}</Words></strong>
            <small><Words>{place}</Words></small>
          </span>
        </div>
        <div>
          <h2>Follow code beside this chat</h2>
          <p>Open a Changes tab to inspect an issue’s work folder and quote lines into your messages.</p>
        </div>
        <div>
          <Button size="snug" icon="code" onPress={() => { sidebar.controller.open({ kind: 'changes' }) }}>
            Open Changes tab
          </Button>
        </div>
      </div>
    </div>
  )

  const talkColumn = (
    <div className="chat-main">
      <header className="chat-head">
        <Icon {...placeIcon(chat.place, about?.runs)} size={17} />
        {isNaming ? (
          <Name
            {...{ writing, off, name: chat.name }}
            isSaving={saving.rename?.isSaving ?? false}
            refused={renameNo}
            onRename={(to, then) => {
              setEndedNo(undefined)
              does.onRename(to, then)
            }}
            returnTo={() => menu.current}
            onDone={() => {
              setNaming(false)
              setEndedNo(saving.rename?.refused)
            }}
          />
        ) : (
          <>
            <h2 className="chat-name">
              <Title lines={1}>{name}</Title>
            </h2>
            <span className="chat-place" data-away={isAway || undefined}>· <Words>{place}</Words>{isAway && ' · No answer'}</span>
          </>
        )}
        <span className="chat-panes">
          {sidebar && (
            <SidebarToggle
              isOpen={sidebar.controller.state.open}
              runningCount={sidebar.runningCount}
              onToggle={() => { sidebar.controller.toggle() }}
            />
          )}
          {panes}
          <Menu
            label={`More about ${name}`}
            width={272}
            button={
              <IconButton
                ref={menu}
                icon="more"
                label={`More about ${name}`}
                size={28}
                onFocus={naming.onFocus}
              />
            }
          >
            {moves}
            {moves !== undefined && <MenuRule />}
            <MenuItem icon="write" off={off} onAction={() => {
              begun.current = textOf(writing, NAME)
              naming.begin()
            }}>
              {writing.drafts[NAME] ? 'Go on renaming' : 'Rename'}
            </MenuItem>
            {does.onAskToo && <MenuItem icon="comment" off={off} onAction={() => { setOpens('too') }}>Ask another model too…</MenuItem>}
            <MenuItem icon="todo" onAction={() => { does.onMakeIssue(issueFrom(page)) }}>Make an issue from this</MenuItem>
            <MenuItem
              icon="folder"
              off={off ?? (chat.work || model?.can_work ? undefined : 'Unavailable for this model here')}
              onAction={() => { if (chat.work) review(); else { setProject(null); setOpens('work') } }}
            >
              {chat.work ? 'Project access…' : 'Work in a project…'}
            </MenuItem>
            <MenuRule />
            <MenuItem icon="trash" off={off} onAction={does.onTrash}>Move to Trash</MenuItem>
          </Menu>
          {putAway}
        </span>
      </header>
      {!isNaming && renameNo !== undefined && <div className="chat-no"><Refused what="Not renamed.">{renameNo}</Refused></div>}

      <div ref={box} className="chat-said" role="group" aria-label="What was said" tabIndex={0}>
        <div>
          {page.more && (
            <>
              <More look="quiet" size="small" again isPending={saving.older?.isSaving ?? false} onPress={does.onOlder} off={off}>Show what was said before</More>
              <Refused what="Not shown.">{saving.older?.refused}</Refused>
            </>
          )}
          <ol>
            {said.map((one) => (
              <Said
                key={one.id}
                one={one}
                model={chat.model}
                waitsFor={waitsFor(page, moreOfChat, isAway ? place : undefined)}
                isLast={one === last}
                pictureOf={pictureOf}
                onOpenQuote={handleOpenQuote}
              />
            ))}
          </ol>
          {/* VoiceOver only reads out what comes into something that it knows. */}
          <div role="status" className="chat-between" data-first={isFirstStart || undefined}>
            {!moreOfChat?.line && <Starts page={page} took={moreOfChat?.startTook} runs={about?.runs} isFirst={isFirstStart} />}
            <AllOff value={off}>
              <Trouble
                {...{ page, accounts, companyKeys, accountsHref, model, moreOfChat, saving, does }}
                returnTo={field}
                more={about}
                onOther={() => { setOpens('goes_on') }}
              />
            </AllOff>
          </div>
        </div>
      </div>
      <Heard said={said} model={chat.model} />

      <div className="chat-lost"><YouWereWriting {...writing} drop={drop} gone={gone} /></div>

      {/* Right above the line to write in, so it is seen wherever one reads. */}
      <div className="chat-nos">
        <div role="status">
          {chat.work?.asking && (
            <Goes returnTo={field}>
              <div className="chat-ask">
                <Icon name="folder" size={16} />
                <strong>May I?</strong>
                <span>Waiting for your answer on this Mac.</span>
                <Button size="snug" onPress={review} off={off} isPending={saving.work_pane?.isSaving ?? false}>Review request…</Button>
              </div>
            </Goes>
          )}
        </div>
        {nos.map(([what, no], i) => <Refused key={i} what={what}>{no}</Refused>)}
      </div>

      <AllOff value={off}>
        <Write
          to={chat.model}
          {...{ writing, files, saving, does }}
          isBusy={isBusy(chat)}
          notNow={whyNoSending(page, about, companyKeys)}
          noPictures={about?.pictures === false}
          textOnly={textOnly}
          onAskOther={does.onAskToo ? () => { setOpens('sees') } : undefined}
          onOpenQuote={handleOpenQuote}
          tune={
            <Tune
              {...{ page, contextSettings, tuner, model, accounts, companyKeys, writing, saving, does }}
              more={about}
              isOpen={opens === 'tune'}
              onOpen={(isOpen) => { setOpens((now) => (isOpen ? 'tune' : now === 'tune' ? null : now)) }}
              onOther={() => { setOpens('goes_on') }}
              onFine={() => { setOpens('fine') }}
            />
          }
          foot={
            <>
              {chat.work ? (
                <Goes returnTo={field}>
                  <div className="work-foot">
                    <span className="work-project"><Words>{projectName ?? String(chat.work.project)}</Words></span>
                    <span className="work-folder" title={chat.work.path}><Words>{chat.work.folder}</Words></span>
                    {chat.work.branch && <span>Branch <bdi><Words>{chat.work.branch}</Words></bdi></span>}
                    {chat.work.own_copy && <span>Own copy</span>}
                    <Button look="quiet" size="small" onPress={review}>{chat.work.mode}…</Button>
                  </div>
                </Goes>
              ) : 'key' in chat.place ? (
                <KeyChatFoot place={chat.place} said={page.said} more={page.more} companyKeys={companyKeys} />
              ) : (
                <Where talks place={chat.place} runs={about?.runs} does={isAway ? 'Nothing goes anywhere else while it’s away.' : textOnly ? model?.note ?? 'Text only.' : undefined} />
              )}
              {'account' in chat.place && <LeftOf page={page} accounts={accounts} />}
              {paid !== undefined && <div className="costs-money"><Words>{paid}</Words></div>}
            </>
          }
        />
      </AllOff>
    </div>
  )

  return (
    <section
      ref={section}
      className="chat"
      aria-label={`Chat: ${name}`}
      data-chat={chat.id}
      data-now={isNow || undefined}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        event.dataTransfer.dropEffect = !textOnly && off === undefined && !inSmallWindow(event.target) ? 'copy' : 'none'
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return
        // Or the web view would leave the page and open the file.
        event.preventDefault()
        // What hangs on this chat, as a small window does, isn't the chat.
        if (textOnly || inSmallWindow(event.target)) return
        const { files: dropped, folders } = taken(event.dataTransfer)
        if (mayAttach(dropped, folders, off)) does.onAddFiles(dropped)
      }}
    >
      {sidebar ? (
        <SideLayout
          controller={sidebar.controller}
          defaultWidth={sidebar.defaultWidth}
          isActiveSurface={sidebar.isActiveSurface ?? isNow}
          supportsTasks={sidebar.supportsTasks}
          availableFiles={sidebar.availableFiles}
          renderTab={(tab) => sidebar.renderTab(tab, {
            onQuote: handleQuote,
            onOpenOwnTab: (issue, folder, change) => {
              sidebar.controller.open({ kind: 'diff', issue, folder, path: change.path, was: change.was })
            },
            defaultOverview,
          })}
        >
          {talkColumn}
        </SideLayout>
      ) : (
        talkColumn
      )}

      {opens === 'work' && (
        <Dialog
          isOpen
          title="Work in a project"
          sub={WORK_NOTICE}
          onClose={() => { setOpens(null) }}
          returnTo={() => menu.current}
          actions={
            <Button look="primary" off={project === null ? 'Choose a project first' : off} onPress={() => {
              if (project !== null) {
                setOpens(null)
                does.onWork?.(project)
              }
            }}>Choose folder…</Button>
          }
        >
          <WorkProject value={project} onChange={setProject} />
        </Dialog>
      )}

      <SecretQuoteDialog
        filePath={pendingSecret?.path ?? null}
        company={company}
        onCancel={() => { setPendingSecret(null) }}
        onConfirm={() => {
          if (pendingSecret) addQuoteToDraft(writing, pendingSecret)
          setPendingSecret(null)
        }}
      />

      {opens === 'fine' && model && (
        <Fine
          model={model}
          more={about}
          tuner={tuner}
          saving={saving}
          onUsual={does.onUsual}
          onMoney={does.onMoney}
          onClose={() => { setOpens(null) }}
          returnTo={field}
          off={off}
        />
      )}
      {(opens === 'goes_on' || opens === 'too' || opens === 'sees') && (
        <OtherModel
          what={opens}
          {...{ models, accounts, companyKeys, keyPrices, more, isLoading }}
          off={off ?? whyNotNow}
          {...(opens === 'sees' && { along: goAlong(along, files) })}
          last={opens === 'goes_on' && chosen ? { place: chosen.place, model: chosen.name } : chat}
          isChosen={chosen !== undefined}
          onSignIn={does.onSignIn}
          onBrowseKeyModels={
            onBrowseKeyModels
              ? (row) => {
                  setOpens(null)
                  onBrowseKeyModels(row, pickModel)
                }
              : undefined
          }
          onManageKeys={onManageKeys}
          onAddKey={onAddKey}
          onPick={(one) => {
            pickModel(one)
            setOpens(null)
          }}
          onClose={() => { setOpens(null) }}
          returnTo={field}
        />
      )}
    </section>
  )
}

/** What goes along to another model, as a sentence. */
function goAlong(words: string, files: readonly GoingAlong[]): string {
  const what = files.length > 1 ? 'the files' : 'the picture'
  if (words.trim() !== '') return `What you wrote and ${what} go along.`
  return files.length > 1 ? 'The files go along.' : 'The picture goes along.'
}

/** What a message of the owner's that wasn't sent yet waits for. */
function waitsFor({ chat: { state } }: ChatPage, more: MoreOfChat | undefined, away: string | undefined): string {
  if (away !== undefined) return `Waits for ${away}`
  if (more?.line) return `Waits for ${more.line.computer}`
  if (state === 'starts') return 'Waits until it’s ready'
  return state === 'writes' ? 'Waits until this answer is over' : 'Not sent yet'
}

/** That a model on this Mac is starting: that can take a while, and one can write already. */
function Starts({ page: { chat }, took, runs, isFirst }: { page: ChatPage; took: number | undefined; runs: RunsAt | undefined; isFirst: boolean }) {
  if (chat.state !== 'starts') return null
  return (
    <div className="chat-starts">
      {isFirst && <Icon {...placeIcon(chat.place, runs)} size={40} />}
      <strong><Words>{chat.model}</Words> is starting</strong>
      <p>
        {took !== undefined && `Last time that took ${String(took)} seconds. `}You can write already. It answers as soon as it’s ready.
      </p>
    </div>
  )
}

/** VoiceOver hears an answer once, when it is whole, and not word by word. */
function Heard({ said, model }: { said: readonly ChatSaid[]; model: string }) {
  const last = said.findLast(({ by }) => by === 'model')
  const [was, setWas] = useState(last)
  const [words, setWords] = useState('')
  if (was !== last) {
    setWas(last)
    if (last?.state === 'coming' && was?.id !== last.id) setWords(`${last.model ?? model} is writing.`)
    else if (last && last.state !== 'coming' && (was?.id === last.id ? was.state === 'coming' : was === undefined || last.id > was.id)) {
      // It can also be whole when it comes, or end without a word.
      const says = plainWords(last.words)
      setWords(says === '' ? '' : `${last.model ?? model}: ${says}`)
    }
  }
  return <p className="unseen" role="status">{words}</p>
}

interface NameProps extends Pick<ChatProps, 'writing' | 'off'> {
  name: string
  isSaving: boolean
  /** Why the server said no to the last one. */
  refused: string | undefined
  onRename: ChatProps['does']['onRename']
  /** Where the focus goes if it is still in here at the end. */
  returnTo: ReturnTo
  onDone: () => void
}

/** The name, where it stands. Enter and leaving it save. Esc takes the old one back. */
function Name({ name, writing, isSaving, refused, off, returnTo, onRename, onDone }: NameProps) {
  const text = textOf(writing, NAME, name)
  const error = useId()
  const [isSent, setSent] = useState(false)
  // It never goes in the middle of a word: whoever writes on after Enter has a draft again.
  const box = useGoesAway<HTMLDivElement>(returnTo, () => true)
  /** Esc ends it, and then the field loses the focus as well. */
  const isOver = useRef(false)
  /** What the server took from here. `name` can come a moment later. */
  const taken = useRef<string | null>(null)
  /** It was written on while the last one was on its way, and then left. */
  const [waits, setWaits] = useState(false)
  /** What went out last from here. */
  const last = useRef<string | null>(null)
  const isDone = isSent && writing.drafts[NAME] === undefined
  const end = useEffectEvent(onDone)
  useEffect(() => {
    if (isDone) end()
  }, [isDone])
  /** `again`: also what the server said no to already. Only Enter asks for that. */
  const save = (again: boolean) => {
    if (isOver.current || off !== undefined) return
    if (isSaving) {
      setWaits(!isSent)
      return
    }
    setWaits(false)
    const to = text.trim()
    if (to === (taken.current ?? name)) {
      isOver.current = true
      writing.throwAway(NAME)
      onDone()
      return
    }
    if (!again && refused !== undefined && to === last.current) return
    last.current = to
    setSent(true)
    onRename(to, () => {
      taken.current = to
      writing.putAway(NAME, text)
    })
  }
  const saveNow = useEffectEvent(() => { save(true) })
  const isNext = waits && !isSaving
  useEffect(() => {
    if (isNext) queueMicrotask(saveNow)
  }, [isNext])
  return (
    <div ref={box} className="chat-naming">
      <Field
        label="Name of this chat"
        hideLabel
        look="medium"
        autoFocus
        onFocus={({ target }) => {
          if (!(target instanceof HTMLInputElement)) return
          // Whoever has begun already goes on at the end of it: a letter would replace all of it.
          if (writing.drafts[NAME]) target.setSelectionRange(target.value.length, target.value.length)
          else target.select()
        }}
        off={off}
        placeholder="How its first message begins"
        aria-describedby={error}
        value={text}
        onChange={(now) => {
          setSent(false)
          setWaits(false)
          writing.write(NAME, now)
        }}
        onBlur={() => { save(false) }}
        onKeyDown={(event) => {
          if (isComposing(event)) return
          if (event.key === 'Enter') {
            event.preventDefault()
            save(true)
          }
          if (event.key === 'Escape') {
            event.preventDefault()
            isOver.current = true
            writing.throwAway(NAME)
            onDone()
          }
        }}
      />
      <div id={error}>
        <Refused what="Not renamed." isKept={writing.drafts[NAME] !== undefined}>{refused}</Refused>
      </div>
    </div>
  )
}
