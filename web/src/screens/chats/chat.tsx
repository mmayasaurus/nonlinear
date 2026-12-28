import { useId, useRef, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { textOf } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuRule } from '../../parts/menu.tsx'
import { AllOff } from '../../parts/off.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Title } from '../../parts/title.tsx'
import { toast } from '../../parts/toast.tsx'
import type { ChatPage } from '../../wire/ChatPage.ts'
import type { ChatSaid } from '../../wire/ChatSaid.ts'
import { taken } from '../files/drop.tsx'
import { Fine } from './fine.tsx'
import { useFollowing } from './following.ts'
import { plainWords } from './heard.ts'
import type { MoreOfChat, RunsAt } from './not-in-wire.ts'
import { OtherModel } from './pick.tsx'
import { NAME, type ChatProps } from './props.ts'
import { Said } from './said.tsx'
import { Trouble, whyNoSending } from './trouble.tsx'
import { Tune } from './tune.tsx'
import { Where } from './where.tsx'
import { chatName, isBusy, issueFrom, modelOf, placeIcon, placeName } from './words.ts'
import { Write } from './write.tsx'
import './chat.css'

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
  const [opens, setOpens] = useState<'goes_on' | 'too' | 'fine' | null>(null)
  const [isNaming, setNaming] = useState(false)
  const box = useFollowing(said[0]?.id, said.findLast(({ by }) => by === 'owner')?.id)
  const section = useRef<HTMLElement>(null)
  const menu = useRef<HTMLButtonElement>(null)
  /** "Rename" was pressed. The field comes once the menu has given the focus back. */
  const wantsName = useRef(false)
  const place = 'mac' in chat.place || about?.runs ? placeName(chat.place, accounts, about?.runs) : undefined
  const isAway = about?.runs?.is === 'on_computer' && about.runs.away !== undefined
  const last = said.at(-1)
  const field = () => section.current?.querySelector<HTMLElement>('.chat-write textarea')
  const isActing = saving.act?.isSaving ?? false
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
            onDone={(byKey) => {
              setNaming(false)
              if (byKey) menu.current?.focus()
            }}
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
            <Button look="quiet" size="small" again isPending={isActing} onPress={does.onOlder} off={off}>
              Show what was said before
            </Button>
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
                {...{ page, accounts, model, moreOfChat, isActing, does }}
                more={about}
                onOther={() => { setOpens('goes_on') }}
              />
            </AllOff>
          </div>
          <Refused what="That didn’t work.">{saving.act?.refused ?? saving.model?.refused}</Refused>
        </div>
      </div>
      <Heard said={said} model={chat.model} />

      <AllOff value={off}>
        <Write
          to={chat.model}
          {...{ writing, files, saving, does }}
          isBusy={isBusy(chat)}
          notNow={whyNoSending(page, about)}
          noPictures={about?.pictures === false}
          onAskOther={() => { setOpens('too') }}
          onSent={() => undefined}
          tune={
            <Tune
              {...{ page, model, accounts, writing, saving, does }}
              more={about}
              onTune={does.onTune}
              onOther={() => { setOpens('goes_on') }}
              onFine={() => { setOpens('fine') }}
            />
          }
          foot={<Where talks place={chat.place} runs={about?.runs} does={isAway ? 'Nothing goes anywhere else while it’s away.' : undefined} />}
        />
      </AllOff>

      {opens === 'fine' && model && (
        <Fine
          model={model}
          more={about}
          tuning={page.tuning}
          saving={saving}
          onTune={(tuning) => { does.onTune(tuning, page.instructions, () => undefined) }}
          onUsual={does.onUsual}
          onMoney={does.onMoney}
          onClose={() => { setOpens(null) }}
          returnTo={field}
        />
      )}
      {(opens === 'goes_on' || opens === 'too') && (
        <OtherModel
          what={opens}
          {...{ models, accounts, more, off }}
          last={chat}
          onSignIn={does.onSignIn}
          onPick={(chosen) => {
            if (opens === 'too') does.onAskToo(chosen)
            else if (chosen.id !== model?.id) does.onOtherModel(chosen)
            setOpens(null)
          }}
          onClose={() => { setOpens(null) }}
          returnTo={field}
        />
      )}
    </section>
  )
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
  /** `byKey`: the focus is still here, and has to go somewhere. */
  onDone: (byKey: boolean) => void
}

/** The name, where it stands. Enter and leaving it save. Esc takes the old one back. */
function Name({ name, writing, saving, off, onRename, onDone }: NameProps) {
  const text = textOf(writing, NAME, name)
  const error = useId()
  /** Esc and Enter end it, and then the field loses the focus as well. */
  const isOver = useRef(false)
  const save = (byKey: boolean) => {
    if (isOver.current || saving.rename?.isSaving || off !== undefined) return
    const to = text.trim()
    if (to === name || (to === '' && name === '')) {
      isOver.current = true
      writing.throwAway(NAME)
      onDone(byKey)
      return
    }
    onRename(to, () => {
      writing.putAway(NAME, text)
      isOver.current = true
      onDone(byKey)
    })
  }
  return (
    <div className="chat-naming">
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
        onChange={(now) => { writing.write(NAME, now) }}
        onBlur={() => { save(false) }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            save(true)
          }
          if (event.key === 'Escape') {
            event.preventDefault()
            isOver.current = true
            writing.throwAway(NAME)
            onDone(true)
          }
        }}
      />
      <div id={error}>
        <Refused what="Not renamed." isKept>{saving.rename?.refused}</Refused>
      </div>
    </div>
  )
}
