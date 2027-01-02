import { useLayoutEffect, useState, type ReactNode } from 'react'
import { Autocomplete } from 'react-aria-components/Autocomplete'
import { Header } from 'react-aria-components/Header'
import { ListBox, ListBoxItem, ListBoxSection } from 'react-aria-components/ListBox'
import { Input, SearchField } from 'react-aria-components/SearchField'
import { Icon } from '../../icons/icon.tsx'
import { useClock } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { ProjectMark } from '../../icons/marks.tsx'
import { Picker } from '../../parts/picker.tsx'
import { useBasics } from '../../store/hooks.tsx'
import { Choices } from '../../parts/choices.tsx'
import { isComposing } from '../../parts/composing.ts'
import { Dialog } from '../../parts/dialog.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { Keys } from '../../parts/keys.tsx'
import { isWholeList, useVirtualLines } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { Reached } from '../../parts/menu.tsx'
import { Popup } from '../../parts/popup.tsx'
import { lineOf } from '../../parts/press.ts'
import { Refused } from '../../parts/refused.tsx'
import type { ChatPlace } from '../../wire/ChatPlace.ts'
import type { ChatRow } from '../../wire/ChatRow.ts'
import type { CompanyKeys } from '../../wire/CompanyKeys.ts'
import type { KeyRow } from '../../wire/KeyRow.ts'
import type { ModelView } from '../../wire/ModelView.ts'
import type { Tuning } from '../../wire/Tuning.ts'
import { keyPickerSection, type KeyModelPrices } from '../keys/chat-keys.ts'
import { modelPage, PriceHeading, PriceNote, useModelMenu } from '../keys/model-price.tsx'
import type { MoreOfModel, MoreOfModels, RunsAt } from './not-in-wire.ts'
import { FolderPath } from '../said/folder-name.tsx'
import type { ChatProps } from './props.ts'
import { SmallSetting } from './setting-rows.tsx'
import { byMoney, Money } from './tune.tsx'
import { Where } from './where.tsx'
import { changed } from './wish.ts'
import { inPicker, inSmallWindow, JUST_TALKS, LITTLE, modelOf, noWork, placeIcon, plainSetting, saysMoney, tuningWords, valueOf, whatIsLeft, WITHOUT_TOOLS, WORK_NOTICE, type ChatAccount, type ModelGroup, type NoTalk, type OffAccount } from './words.ts'
import './pick.css'
import './settings.css'

interface PickProps {
  isLoading?: boolean | undefined
  modelProblem?: string | undefined
  models: readonly ModelView[]
  accounts: readonly ChatAccount[]
  companyKeys?: CompanyKeys | undefined
  keyPrices?: KeyModelPrices | undefined
  more?: MoreOfModels | undefined
  /** The chat that was used last, or the one that this is about. Its model is marked at first. */
  last?: Pick<ChatRow, 'place' | 'model'> | undefined
  onSignIn: (place: ChatPlace) => void
  onBrowseKeyModels?: ((row: KeyRow) => void) | undefined
  onAddKey?: ((company: string) => void) | undefined
  onManageKeys?: (() => void) | undefined
  onClose: () => void
  returnTo?: ReturnTo
  isPending?: boolean
  /** Why the server said no to the last one. */
  refused?: string | undefined
  off?: string | undefined
}

interface NewChatProps extends PickProps {
  /** `change`: only what was set here, or `null` for nothing. */
  onStart: (model: ModelView, change: Tuning | null, isTab: boolean, project?: number) => void
  /** Chats can stand beside each other here, so it says how one becomes a tab. */
  hasTabs?: boolean
  justTalk?: boolean
}

export function WorkProject({ value, onChange }: { value: number | null; onChange: (project: number | null) => void }) {
  const { projects } = useBasics()
  useLayoutEffect(() => {
    if (value !== null && !projects.some(({ id }) => id === value)) onChange(null)
  }, [projects, value, onChange])
  return (
    <Picker
      label="Project"
      showLabel
      look="field"
      none="Choose a project"
      choices={projects.map(({ id, name, color }) => ({ id, name, icon: <ProjectMark color={color} size={15} /> }))}
      value={value}
      onChange={onChange}
    />
  )
}

/** A new chat: which model, and what for. */
export function NewChat({ onStart, hasTabs = false, justTalk = false, ...pick }: NewChatProps) {
  /** Only what is changed here, for each model by its number. All else is as usual. */
  const [set, setSet] = useState<Readonly<Record<number, Tuning>>>({})
  const [work, setWork] = useState<number | null>(null)
  const [project, setProject] = useState<number | null>(null)
  const works = (model: ModelView | undefined) => model?.can_work === true && model.id === work
  const changeOf = (model: ModelView) => set[model.id] ?? null
  return (
    <Pick
      {...pick}
      label="New chat"
      hideNote={works}
      verb={(model) => works(model) ? 'Choose folder…' : `Start ${model.name}`}
      whyNot={(model) => works(model) && project === null ? 'Choose a project first' : undefined}
      onPick={(model, isTab) => {
        onStart(model, changeOf(model), isTab, works(model) ? project ?? undefined : undefined)
      }}
      keys={(model) => hasTabs && !works(model)}
      above={(model) => justTalk || (model && 'mac' in model.place) ? null : (
        <>
          <Choices
            label="What for?"
            value={works(model) ? 'work' : 'talk'}
            onChange={(id) => { setWork(id === 'work' && model ? model.id : null) }}
            choices={[
              { id: 'talk', name: 'Just talk', note: model && 'account' in model.place ? WITHOUT_TOOLS : JUST_TALKS },
              { id: 'work', name: 'Work in a project', note: model?.can_work ? WORK_NOTICE : noWork(pick.models), isDisabled: !model?.can_work },
            ]}
          />
          {works(model) && <WorkProject value={project} onChange={setProject} />}
        </>
      )}
      settings={(model, about) => {
        const { free, money } = byMoney(model, about)
        const { small } = inSmallWindow(free)
        const tuning = changed(model.usual, changeOf(model) ?? {})
        const change = (name: string, value: string | number | boolean) => { setSet((all) => ({ ...all, [model.id]: { ...all[model.id], [name]: value } })) }
        // It would be on from the first message.
        const paid = money.filter((one) => valueOf(plainSetting(one), model.usual) === true)
        return (
          <>
          {paid.length > 0 && <Money settings={paid} isSure={saysMoney(model, about)} tuning={tuning} onMoney={change} noYes="You can’t turn this back on while starting a chat." />}
          {small.length > 0 && <Popup
            label={`How ${model.name} is set`}
            side="top end"
            width={300}
            button={
              <Button icon="display">
                <span className="pick-how"><Words>{tuningWords(free, tuning, about?.sets) || 'As usual'}</Words></span>
                <Icon name="chevron" size={12} />
              </Button>
            }
          >
            <div className="tune-all">
              {small.map((setting) => (
                <SmallSetting
                  key={setting.name}
                  setting={setting}
                  tuning={tuning}
                  onChange={change}
                />
              ))}
            </div>
          </Popup>}
          </>
        )
      }}
    />
  )
}

interface OtherModelProps extends PickProps {
  current?: Pick<ChatProps, 'page' | 'saving' | 'does'>
  /** `goes_on`: this chat, with another model. `too`: a chat of its own that begins with this
      one. `sees`: the same, with a model that sees pictures. */
  what: 'goes_on' | 'too' | 'sees'
  /** For `goes_on`: `last` is only chosen yet, and the chat doesn't have it. */
  isChosen?: boolean
  /** What stands in the line and goes along, for `sees`: "What you wrote and the picture go along." */
  along?: string
  onPick: (model: ModelView) => void
}

const others = {
  goes_on: { title: 'Go on with another model', says: 'It gets what was said here so far, and answers from your next message on.', verb: (name: string) => `Go on with ${name}` },
  too: { title: 'Ask another model too', says: 'A new chat begins. The other model gets what was said here so far. This chat stays as it is.', verb: (name: string) => `Ask ${name} too` },
  sees: { title: 'Ask a model that sees pictures', says: 'A new chat begins. The other model gets what was said here so far.', verb: (name: string) => `Ask ${name}` },
}

/** Another model for a chat that is there. */
export function OtherModel({ what, current, isChosen = false, along, onPick, ...pick }: OtherModelProps) {
  const { title: name, says, verb } = others[what]
  const { last, models, more = {} } = pick
  const own = last && modelOf(last, models)?.id
  const sees = ({ id }: ModelView) => more[id]?.pictures
  const page = what === 'goes_on' ? current?.page : undefined
  const work = page?.chat.work
  const off = pick.off ?? (!work ? undefined
    : work.asking || page.chat.has_open_ask ? 'Answer the open question before switching.'
    : page.chat.state === 'writes' || page.chat.state === 'starts' ? 'Wait for the reply to finish before switching.'
    : page.switch_off ?? (current?.saving?.model?.isSaving ? 'A switch is already in progress.' : undefined))
  const talkOnly = 'This AI can’t work in a folder yet. Open Project access… and choose Just talk.'
  const unavailable = (model: ModelView) => !work ? undefined : !model.can_work ? talkOnly
    : !page.switches?.[model.id] ? 'The model list changed. Reopen the chat and choose again.' : undefined
  // Its own is no choice here, whatever the Mac says about the others.
  const whyOff = (model: ModelView) => (what !== 'goes_on' || model.id !== own ? unavailable(model) : isChosen ? 'It is chosen already' : 'This chat has it already')
  return (
    <Pick
      {...pick}
      label={name}
      verb={(model) => verb(model.name)}
      off={off}
      onPick={(model) => {
        if (work && current) {
          // A working chat keeps the model the Mac approved until the server changes it.
          current.does.onOtherModel(model, () => undefined)
          pick.onClose()
        } else onPick(model)
      }}
      hideNote={(model) => !!work && !!model.can_work}
      {...(work && { browseOff: talkOnly, onBrowseKeyModels: undefined })}
      lastIs={what === 'goes_on' && isChosen ? 'Chosen' : 'This chat’s'}
      {...(what === 'goes_on' && {
        // Its own model may be the one that can't go on.
        beginsOn: (model: ModelView) => model.id !== own && !unavailable(model),
        whyNot: whyOff,
      })}
      {...(what === 'sees' && {
        beginsOn: (model: ModelView) => sees(model) === true,
        whyNot: (model: ModelView) => (sees(model) === false ? 'It reads text only' : undefined),
        // Where nobody knows it, nothing is said.
        noteOf: (model: ModelView) => ({ yes: 'Sees pictures', no: 'Reads text only', unknown: undefined })[sees(model) === undefined ? 'unknown' : sees(model) ? 'yes' : 'no'],
      })}
      above={(model) => (
        <div className="pick-says">
          <h2>{name}</h2>
          <p>{work ? 'The new model receives the conversation so far. If the chat is long, it receives part of it and writes a handoff.' : says}{along !== undefined && ` ${along}`}</p>
          {work && (off ? <p role="status"><Words>{off}</Words></p> : model && (
            whyOff(model) ? <>
              <p role="status">{whyOff(model)}</p>
              {model.id !== own && !model.can_work && current?.does.onWork && <Button onPress={() => { pick.onClose(); current.does.onWork?.(null) }}>Project access…</Button>}
            </> : <div role="status">
              <p><FolderPath>{work.path}</FolderPath></p>
              <p><Words>{page.switches?.[model.id]?.[1] ?? ''}</Words></p>
            </div>
          ))}
        </div>
      )}
    />
  )
}

interface AnyPickProps extends PickProps {
  label: string
  /** What is said of the model in `last`. */
  lastIs?: string
  /** What the button says. */
  verb: (model: ModelView) => string
  onPick: (model: ModelView, isTab: boolean) => void
  /** The first model that fits this is marked at first, and not the one in `last`. */
  beginsOn?: (model: ModelView) => boolean
  /** Why this one can't be chosen. */
  whyNot?: (model: ModelView) => string | undefined
  /** What its line says instead of the server's own note. */
  noteOf?: (model: ModelView) => string | undefined
  browseOff?: string
  hideNote?: (model: ModelView) => boolean
  keys?: (model: ModelView | undefined) => boolean
  above: ReactNode | ((model: ModelView | undefined) => ReactNode)
  settings?: (model: ModelView, more: MoreOfModel | undefined) => ReactNode
}

export const whyWords: Record<NoTalk, { state: string; does?: string }> = {
  sign_in: { state: 'Not signed in', does: 'Sign in…' },
  paid_key: { state: 'Uses a paid key. Sign in with your plan to use this account.', does: 'Sign in…' },
  own_key: { state: 'This plan key only works in the program. Add an API key for chats.' },
  folder: { state: 'Can’t open the account folder. Check AI accounts.' },
  no_program: { state: 'Install the program on this Mac.' },
  unknown: { state: 'Couldn’t verify your plan.', does: 'Sign in…' },
  unavailable: { state: 'No compatible models. Check AI accounts.' },
}

function Pick(props: AnyPickProps) {
  const { label, onClose, returnTo } = props
  return (
    <Dialog label={label} width={780} isOpen onClose={onClose} close={null} {...(returnTo && { returnTo })}>
      <Inside {...props} />
    </Dialog>
  )
}

/** The key of a line in the list. An account that is off has a line of its own. */
const keyOf = (model: ModelView) => `model ${String(model.id)}`

function Inside({ onAddKey, models, accounts, isLoading, modelProblem, companyKeys, keyPrices, more = {}, last, onSignIn, onBrowseKeyModels, onManageKeys, isPending = false, refused, off, verb, onPick, lastIs = 'Used last', beginsOn, whyNot, noteOf, browseOff, hideNote, keys, above, settings, onClose }: AnyPickProps) {
  const [typed, setTyped] = useState('')
  const [went, setWent] = useState<string | null>(null)
  const { groups, off: offs } = inPicker(models, accounts, more, typed, isLoading || !!modelProblem)
  const keySection = keyPickerSection(models, companyKeys, keyPrices, typed)
  const hasKeyItems = keySection.models.length > 0 || keySection.browse.length > 0
  const available = onAddKey ? companyKeys?.companies.filter((company) =>
    company.name.toLowerCase().includes(typed.trim().toLowerCase()) &&
    !companyKeys.keys.some((row) => row.settings.company === company.id && row.state !== 'removed'),
  ) ?? [] : []
  const lines = [
    ...groups.flatMap((group) => group.models.map(keyOf)),
    ...keySection.models.map(({ model: one }) => keyOf(one)),
    ...keySection.browse.map(({ id }) => id),
    ...offs.map(({ id }) => id),
    ...keySection.off.map(({ id }) => id),
    ...available.map(({ id }) => `add ${id}`),
  ]
  const nonKeyModels = groups.flatMap((group) => group.models)
  const before = last && modelOf(last, models)
  // Never default to an API key: only pick a plan or local model automatically.
  const beforeIsSafe = before !== undefined && !('key' in before.place)
  const wanted = beginsOn && nonKeyModels.find(beginsOn)
  const first = wanted
    ? keyOf(wanted)
    : typed === '' && beforeIsSafe && lines.includes(keyOf(before))
      ? keyOf(before)
      : nonKeyModels[0]
        ? keyOf(nonKeyModels[0])
        : hasKeyItems ? undefined : offs[0]?.id
  const marked = went !== null && lines.includes(went) ? went : first
  const model = models.find((one) => keyOf(one) === marked)
  const keyModelInfo = keySection.models.find(({ model: one }) => keyOf(one) === marked)
  const menu = useModelMenu()
  const browseItem = keySection.browse.find(({ id }) => id === marked)
  const offAccount = offs.find(({ id }) => id === marked)
  const offKey = keySection.off.find(({ id }) => id === marked)
  const add = available.find(({ id }) => `add ${id}` === marked)
  const canTab = keys?.(model) ?? false
  const offNow = off ?? (model && whyNot?.(model)) ?? (browseItem ? browseOff : undefined)
  const virtual = useVirtualLines(typed, lines, true)

  const signIn = ({ account: { account }, why }: OffAccount) => {
    if (!whyWords[why].does) return
    onSignIn({ account: { program: account.program, account: account.id } })
  }
  const act = (isTab: boolean) => {
    if (offNow !== undefined || isPending) return
    if (model) onPick(model, isTab && canTab)
    else if (browseItem) onBrowseKeyModels?.(browseItem.row)
    else if (offAccount) signIn(offAccount)
    else if (offKey) onManageKeys?.()
    else if (add) onAddKey?.(add.id)
  }
  return (
    <div
      className="chat-pick"
      onFocusCapture={(event) => {
        if (!event.currentTarget.contains(event.target)) return
        // The keys stay in the line to search with. React Aria tells the marked line.
        virtual.onFocusCapture(event)
        const key = lineOf(event.target)
        if (key !== null && lines.includes(key)) setWent(key)
      }}
      onKeyDownCapture={(event) => {
        // What hangs on something in here, such as a list of choices, has keys of its own.
        if (!event.currentTarget.contains(event.target as Node) || isComposing(event)) return
        virtual.onKeyDownCapture(event)
        const { key, shiftKey, target } = event
        const isAtLines = target instanceof HTMLInputElement ? target.type === 'search' : isWholeList(target) || (target instanceof Element && target.closest('[role=option]') !== null)
        if (key !== 'Enter' || event.isDefaultPrevented() || !isAtLines) return
        event.preventDefault()
        event.stopPropagation()
        act(shiftKey)
      }}
    >
      {menu.menu}
      <div className="pick-two" {...menu.events}>
      <Autocomplete
        inputValue={typed}
        onInputChange={(now) => {
          setTyped(now)
          setWent(null)
        }}
      >
        <SearchField className="pick-search" aria-label="Which model?" autoFocus>
          <Icon name="search" size={18} />
          <Input
            placeholder="Which model?"
            onKeyDownCapture={(event) => {
              // React Aria sends every key on to the list. There Backspace means "one page
              // back" to WebKit.
              if (event.key === 'Backspace') event.stopPropagation()
              // By itself the first Esc would only empty the line.
              if (event.key !== 'Escape') return
              event.preventDefault()
              event.stopPropagation()
              onClose()
            }}
          />
          <Keys press={['Esc']} />
        </SearchField>
          <div className="pick-left">
            {keySection.models.length > 0 && <PriceHeading />}
            {lines.length === 0 ? (
              <p className="pick-nothing" role="status">
                {modelProblem ? <Words>{modelProblem}</Words> : isLoading ? 'Looking for your models…' : models.length + accounts.length + (companyKeys?.keys.filter(({ state }) => state !== 'removed').length ?? 0) === 0
                  ? 'There is no model yet. Sign in to an AI account or add an API key under AI accounts.'
                  : <>No model is found for “<Words>{typed}</Words>”.</>}
              </p>
            ) : (
              <Reached>
              <ListBox
                // New lines are a new list, and its mark begins anew.
                key={typed}
                aria-label="Models"
                className="pop-lines pick-lines"
                autoFocus
                selectionMode="single"
                disallowEmptySelection={marked !== undefined}
                selectedKeys={marked === undefined ? [] : [marked]}
                onSelectionChange={(chosen) => {
                  const [key] = chosen === 'all' ? [] : chosen
                  if (typeof key === 'string') setWent(key)
                }}
              >
                {groups.map((group) => (
                  <ListBoxSection key={group.id} id={group.id}>
                    <Header className="chat-pick-group">
                      <strong><Words>{group.name}</Words></strong>
                      <Allowance group={group} />
                    </Header>
                    {group.models.map((one) => (
                      <Line key={one.id} model={one} notes={[one.id === before?.id && lastIs, noteOf ? noteOf(one) : more[one.id]?.note]} runs={more[one.id]?.runs} />
                    ))}
                  </ListBoxSection>
                ))}
                {hasKeyItems && (
                  <ListBoxSection key="api-keys" id="api-keys">
                    <Header className="chat-pick-group">
                      <strong>API keys</strong>
                      <span data-little="true">May cost money</span>
                    </Header>
                    {keySection.models.map(({ model: one, keyName, price, listed, keyRow }) => (
                      <Line
                        key={one.id}
                        model={one}
                        page={modelPage(keyRow?.settings.company, listed ? one.name : undefined)}
                        notes={[one.id === before?.id && lastIs, keyName, noteOf?.(one), price.exact ?? price.main]}
                        runs={undefined}
                      />
                    ))}
                    {keySection.browse.map(({ id, row, companyName }) => (
                      <ListBoxItem
                        key={id}
                        id={id}
                        data-key={id}
                        className="chat-pick-line"
                        textValue={`Choose or type a model for ${row.settings.name}, ${companyName}`}
                        onPress={() => {
                          if (off === undefined) onBrowseKeyModels?.(row)
                        }}
                      >
                        <Icon name="key" size={17} color="acc" />
                        <span className="pick-name">
                          Choose or type a model for <Words>{row.settings.name}</Words>…
                        </span>
                        <span className="pick-note"><Words>{companyName}</Words></span>
                      </ListBoxItem>
                    ))}
                  </ListBoxSection>
                )}
                {(offs.length > 0 || keySection.off.length > 0) && (
                  <ListBoxSection key="off" id="off" aria-label="Not to be used now" className="pick-offs">
                    {offs.map((one) => (
                      <ListBoxItem
                        key={one.id}
                        id={one.id}
                        data-key={one.id}
                        className="chat-pick-line pick-off"
                        textValue={`${one.account.account.label}. ${whyWords[one.why].state}. ${whyWords[one.why].does ?? ''}`}
                        // Its line is there for nothing else. A choice says nothing if it is marked already.
                        onPress={() => {
                          if (off === undefined) signIn(one)
                        }}
                      >
                        <span className="pick-name"><Words>{one.account.account.label}</Words></span>
                        <span className="pick-state">{whyWords[one.why].state}</span>
                        {whyWords[one.why].does !== undefined && <span className="pick-sign-in">{whyWords[one.why].does}</span>}
                      </ListBoxItem>
                    ))}
                    {keySection.off.map((one) => {
                      const stateWords = one.why === 'paused' ? 'Paused after restore' : 'Waiting for key'
                      return (
                        <ListBoxItem
                          key={one.id}
                          id={one.id}
                          data-key={one.id}
                          className="chat-pick-line pick-off"
                          textValue={`${one.row.settings.name}. ${stateWords}. Open AI accounts`}
                          onPress={() => {
                            if (off === undefined) onManageKeys?.()
                          }}
                        >
                          <span className="pick-name"><Words>{one.row.settings.name}</Words></span>
                          <span className="pick-state">{stateWords}</span>
                          {onManageKeys && <span className="pick-sign-in">Open AI accounts…</span>}
                        </ListBoxItem>
                      )
                    })}
                  </ListBoxSection>
                )}
                {available.length > 0 && (
                  <ListBoxSection id="add-keys">
                    <Header className="chat-pick-group"><strong>Connect with an API key</strong></Header>
                    {available.map(({ id, name }) => (
                      <ListBoxItem id={`add ${id}`} key={id} textValue={name} className="chat-pick-line"
                        onPress={() => { if (!off && !isPending) onAddKey?.(id) }}>
                        <span className="pick-name"><Words>{name}</Words></span>
                        <span className="pick-note">Add a key…</span>
                      </ListBoxItem>
                    ))}
                  </ListBoxSection>
                )}
              </ListBox>
              </Reached>
            )}
            {keyModelInfo && (
              <PriceNote
                words={keyModelInfo.price.main}
                asOf={keyModelInfo.listed ? keyModelInfo.keyRow?.models_at : undefined}
                company={keyModelInfo.keyRow?.settings.company}
                listed={keyModelInfo.listed ? keyModelInfo.model.name : undefined}
              />
            )}
          </div>
      </Autocomplete>
          {/* Outside of the search, or its lists would take themselves for the one below the line. */}
          <div className="pick-right">
            {typeof above === 'function' ? above(model) : above}
            {model ? (
              <>
                <div className="pick-where">
                  <Icon {...placeIcon(model.place, more[model.id]?.runs)} size={16} />
                  <div>
                    {!keyModelInfo && ('account' in model.place ? 'Included in your plan' : <Where place={model.place} runs={more[model.id]?.runs} />)}
                    {keyModelInfo && (
                      <p>
                        <Words>{keyModelInfo.keyName}</Words>
                        {keyModelInfo.companyName !== '' && <> · <Words>{keyModelInfo.companyName}</Words></>}
                        {!keyModelInfo.price.isFree && <span className="costs-money"> · Costs real money.</span>}
                      </p>
                    )}
                    {!keyModelInfo && !hideNote?.(model) && model.note !== null && <p><Words>{model.note}</Words></p>}
                  </div>
                </div>
                <span className="pick-room" />
                {settings?.(model, more[model.id])}
              </>
            ) : browseItem ? (
              <>
                <div className="pick-where">
                  <Icon name="key" color="acc" size={16} />
                  <div>
                    <strong><Words>{browseItem.row.settings.name}</Words></strong>
                    <p>
                      <Words>{browseItem.companyName}</Words> · <span className="costs-money">Costs real money.</span> {browseOff ?? 'Browse available models or type any model ID.'}
                    </p>
                  </div>
                </div>
                <span className="pick-room" />
              </>
            ) : (
              <span className="pick-room" />
            )}
            <Refused what="Not started.">{refused}</Refused>
            <Button
              look="primary"
              off={offNow}
              isDisabled={!model && !browseItem && !add}
              isPending={isPending}
              onPress={() => { act(false) }}
            >
              <Words>{model ? verb(model) : browseItem ? 'Choose a model…' : add ? 'Add a key…' : 'Choose a model'}</Words>
            </Button>
            {canTab && model && (
              <p className="pick-keys">
                <Keys press={['⏎']} /> side by side
                <Button look="text" size="small" label="Start chat in a tab" off={offNow} isPending={isPending} onPress={() => { act(true) }}>
                  <Keys press={['⇧', '⏎']} silent /> in a tab
                </Button>
              </p>
            )}
          </div>
      </div>
    </div>
  )
}

function Line({ model, notes, runs, page }: { model: ModelView; page?: string | undefined; notes: readonly (string | false | undefined)[]; runs: RunsAt | undefined }) {
  const note = notes.filter(Boolean).join(' · ')
  return (
    <ListBoxItem id={keyOf(model)} data-model-page={page} className="chat-pick-line" textValue={`${model.name}${note === '' ? '' : `, ${note}`}`}>
      <Icon {...placeIcon(model.place, runs)} size={17} />
      <span className="pick-name"><Words>{model.name}</Words></span>
      {note !== '' && <span className="pick-note"><Words>{note}</Words></span>}
    </ListBoxItem>
  )
}

/** What is left of each limit of an account, or what a computer costs. */
function Allowance({ group: { account, costs, isMoney } }: { group: ModelGroup }) {
  // The clock only says when something has to be drawn anew: a limit has begun again.
  const all = useClock((now) => JSON.stringify(whatIsLeft(account?.limits ?? null, now)))
  if (!account) return costs ? <span data-little={isMoney || undefined}>{costs}</span> : null
  const left = JSON.parse(all) as ReturnType<typeof whatIsLeft>
  if (left.length === 0) return <span>What is left: Not known</span>
  return (
    <span className="pick-left-of">
      {left.map(({ name, left: percent }) => (
        <span key={name} data-little={percent <= LITTLE || undefined}>
          <Words>{name}</Words>: {percent}% left
        </span>
      ))}
    </span>
  )
}
