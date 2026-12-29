import { useEffect, useEffectEvent, useId, useRef, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { IconButton } from '../../parts/button.tsx'
import { textOf } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { listed } from '../../parts/listed.ts'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuRule } from '../../parts/menu.tsx'
import { AllOff } from '../../parts/off.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Title } from '../../parts/title.tsx'
import { toast } from '../../parts/toast.tsx'
import type { ChatPage } from '../../wire/ChatPage.ts'
import type { ChatSaid } from '../../wire/ChatSaid.ts'
import type { ModelView } from '../../wire/ModelView.ts'
import { taken } from '../files/drop.tsx'
import { Fine } from './fine.tsx'
import { useFollowing } from './following.ts'
import { plainWords } from './heard.ts'
import type { MoreOfChat, RunsAt } from './not-in-wire.ts'
import { OtherModel } from './pick.tsx'
import { NAME, WORDS, type ChatProps, type GoingAlong } from './props.ts'
import { More, Said } from './said.tsx'
import { Trouble, whyNoSending } from './trouble.tsx'
import { NOT_KEPT, paidNow, REAL_MONEY, Tune } from './tune.tsx'
import { useTuner } from './tuner.ts'
import { Where } from './where.tsx'
import { chatName, isBusy, issueFrom, modelOf, placeIcon, placeName } from './words.ts'
import { useWish } from './wish.ts'
import { whyHeld, Write } from './write.tsx'
import './chat.css'

/** Of a model there is nothing left after a no but the one that was chosen since. */
const aModel = {
  isSame: (one: ModelView | undefined, other: ModelView | undefined) => one?.id === other?.id,
  sinceThen: (has: ModelView | undefined, refused: ModelView | undefined, now: ModelView | undefined) => (now?.id === refused?.id ? has : now),
}

/** One chat. It fills what it stands in, from 320 pixels on, and several of them can stand on one
    page: nothing in it is there only once. */
export function Chat(props: ChatProps) {
  // Nothing goes over to another chat: no open window, and no name that is being changed.
  return <One key={props.page.chat.id} {...props} />
}

function One({ page, models, accounts, more = {}, moreOfChat, writing, files = [], saving = {}, does, off, pictureOf, panes, putAway, moves, isNow = false }: ChatProps) {
  const { chat, said } = page
  const model = modelOf(chat, models)
  const about = model && more[model.id]
  const name = chatName(chat)
  const [opens, setOpens] = useState<'tune' | 'fine' | 'goes_on' | 'too' | 'sees' | null>(null)
  const [isNaming, setNaming] = useState(false)
  const box = useFollowing(said[0]?.id, said.findLast(({ by }) => by === 'owner')?.id)
  // To the trash, for example: then the page has the focus.
  const section = useGoesAway<HTMLElement>(undefined, () => saving.trash?.isSaving ?? false)
  const menu = useRef<HTMLButtonElement>(null)
  /** "Rename" was pressed. The field comes once the menu has given the focus back. */
  const wantsName = useRef(false)
  const place = 'mac' in chat.place || about?.runs ? placeName(chat.place, accounts, about?.runs) : undefined
  const isAway = about?.runs?.is === 'on_computer' && about.runs.away !== undefined
  const last = said.at(-1)
  const words = textOf(writing, WORDS)
  const field = () => section.current?.querySelector<HTMLElement>('.chat-write textarea')
  const other = useWish(aModel, model, String(chat.id), saving.model, (one, then) => { if (one) does.onOtherModel(one, then) })
  /** Another model that the server doesn't have yet. */
  const chosen = other.isSettled ? undefined : other.now
  const tuner = useTuner(page, about, writing, saving.tune, does.onTune)
  const paid = paidNow(model, about, page.tuning)
  /** The small windows say it themselves as long as they are open. */
  const isTuning = opens === 'tune' || opens === 'fine'
  const nos: [string, string | undefined][] = [
    ['Not changed.', isTuning ? undefined : tuner.refused],
    [NOT_KEPT, isTuning ? undefined : saving.usual?.refused],
    ['Not changed.', isTuning ? undefined : saving.money?.refused],
    ['It stays with this model.', saving.model?.refused],
    ['Not asked.', saving.ask_too?.refused],
    ['Not in the trash.', saving.trash?.refused],
  ]
  /** Each of these begins a chat of its own, so none may take the place of another. */
  const whyNotNow = opens === 'goes_on' ? undefined : saving.ask_too?.isSaving ? 'Not before the last one has begun' : opens === 'sees' ? whyHeld(files) : undefined
  /** Nothing has answered here yet, so it stands in the middle. */
  const isFirstStart = chat.state === 'starts' && !moreOfChat?.line && !said.some(({ by }) => by === 'model')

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
        event.dataTransfer.dropEffect = off === undefined ? 'copy' : 'none'
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return
        // Or the web view would leave the page and open the file.
        event.preventDefault()
        const { files: dropped, folders } = taken(event.dataTransfer)
        if (folders > 0) toast({ text: 'A folder can’t go along', note: 'Add the files in it, or a .zip of it.', wrong: true })
        if (off === undefined && dropped.length > 0) does.onAddFiles(dropped)
      }}
    >
      <header className="chat-head">
        <Icon {...placeIcon(chat.place, about?.runs)} size={17} />
        {isNaming ? (
          <Name
            {...{ writing, saving, off, name: chat.name }}
            onRename={does.onRename}
            returnTo={() => menu.current}
            onDone={() => { setNaming(false) }}
          />
        ) : (
          <>
            <h2 className="chat-name">
              <Title lines={1}>{name}</Title>
            </h2>
            {place !== undefined && <span className="chat-place">· <Words>{place}</Words>{isAway && ' · No answer'}</span>}
          </>
        )}
        <span className="chat-panes">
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
                onFocus={() => {
                  if (!wantsName.current) return
                  wantsName.current = false
                  setNaming(true)
                }}
              />
            }
          >
            {moves}
            {moves !== undefined && <MenuRule />}
            <MenuItem icon="write" off={off} onAction={() => { wantsName.current = true }}>
              {writing.drafts[NAME] ? 'Go on renaming' : 'Rename'}
            </MenuItem>
            <MenuItem icon="comment" off={off} onAction={() => { setOpens('too') }}>Ask another model too…</MenuItem>
            <MenuItem icon="todo" onAction={() => { does.onMakeIssue(issueFrom(page)) }}>Make an issue from this</MenuItem>
            <MenuItem icon="folder" off="Comes later">Work in a project…</MenuItem>
            <MenuRule />
            <MenuItem icon="trash" off={off} onAction={does.onTrash}>Move to the trash</MenuItem>
          </Menu>
          {putAway}
        </span>
      </header>
      {!isNaming && saving.rename?.refused !== undefined && <div className="chat-no"><Refused what="Not renamed.">{saving.rename.refused}</Refused></div>}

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
              />
            ))}
          </ol>
          {/* VoiceOver only reads out what comes into something that it knows. */}
          <div role="status" className="chat-between" data-first={isFirstStart || undefined}>
            {!moreOfChat?.line && <Starts page={page} took={moreOfChat?.startTook} runs={about?.runs} isFirst={isFirstStart} />}
            <AllOff value={off}>
              <Trouble
                {...{ page, accounts, model, moreOfChat, saving, does }}
                returnTo={field}
                more={about}
                onOther={() => { setOpens('goes_on') }}
              />
            </AllOff>
          </div>
        </div>
      </div>
      <Heard said={said} model={chat.model} />

      {/* Right above the line to write in, so it is seen wherever one reads. */}
      <div className="chat-nos">
        {nos.map(([what, no], i) => <Refused key={i} what={what}>{no}</Refused>)}
      </div>

      <AllOff value={off}>
        <Write
          to={chat.model}
          {...{ writing, files, saving, does }}
          isBusy={isBusy(chat)}
          notNow={whyNoSending(page, about)}
          noPictures={about?.pictures === false}
          onAskOther={() => { setOpens('sees') }}
          tune={
            <Tune
              {...{ page, tuner, model, accounts, writing, saving, does }}
              more={about}
              isOpen={opens === 'tune'}
              onOpen={(isOpen) => { setOpens((now) => (isOpen ? 'tune' : now === 'tune' ? null : now)) }}
              onOther={() => { setOpens('goes_on') }}
              onFine={() => { setOpens('fine') }}
            />
          }
          foot={
            <>
              <Where talks place={chat.place} runs={about?.runs} does={isAway ? 'Nothing goes anywhere else while it’s away.' : undefined} />
              {paid.length > 0 && <div className="costs-money"><Words>{listed(paid)}</Words> {paid.length === 1 ? 'is' : 'are'} on. {REAL_MONEY}</div>}
            </>
          }
        />
      </AllOff>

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
        />
      )}
      {(opens === 'goes_on' || opens === 'too' || opens === 'sees') && (
        <OtherModel
          what={opens}
          {...{ models, accounts, more }}
          off={off ?? whyNotNow}
          {...(opens === 'sees' && { along: goAlong(words, files) })}
          last={opens === 'goes_on' && chosen ? { place: chosen.place, model: chosen.name } : chat}
          isChosen={chosen !== undefined}
          onSignIn={does.onSignIn}
          onPick={(one) => {
            if (opens === 'goes_on') other.want(() => one)
            else if (opens === 'too') does.onAskToo(one, null, () => undefined)
            else does.onAskToo(one, { words, files: files.map(({ key }) => key) }, () => { writing.takeOut(WORDS, words) })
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
    else if (last && was?.id === last.id && was.state === 'coming' && last.state !== 'coming') setWords(`${last.model ?? model}: ${plainWords(last.words)}`)
  }
  return <p className="unseen" role="status">{words}</p>
}

interface NameProps extends Pick<ChatProps, 'writing' | 'off'> {
  name: string
  saving: NonNullable<ChatProps['saving']>
  onRename: ChatProps['does']['onRename']
  /** Where the focus goes if it is still in here at the end. */
  returnTo: ReturnTo
  onDone: () => void
}

/** The name, where it stands. Enter and leaving it save. Esc takes the old one back. */
function Name({ name, writing, saving, off, returnTo, onRename, onDone }: NameProps) {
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
  const isSaving = saving.rename?.isSaving ?? false
  const isDone = isSent && writing.drafts[NAME] === undefined
  const end = useEffectEvent(onDone)
  useEffect(() => {
    if (isDone) end()
  }, [isDone])
  const save = () => {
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
    setSent(true)
    onRename(to, () => {
      taken.current = to
      writing.putAway(NAME, text)
    })
  }
  const saveNow = useEffectEvent(save)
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
        onFocus={({ target }) => { if (target instanceof HTMLInputElement) target.select() }}
        off={off}
        placeholder="How its first message begins"
        aria-describedby={error}
        value={text}
        onChange={(now) => {
          setSent(false)
          setWaits(false)
          writing.write(NAME, now)
        }}
        onBlur={save}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            save()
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
        <Refused what="Not renamed." isKept>{saving.rename?.refused}</Refused>
      </div>
    </div>
  )
}
