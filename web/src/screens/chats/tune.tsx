import { useEffect, useEffectEvent, useRef, useState, type ReactNode, type Ref } from 'react'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { useClock } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { textOf, type Drafting, type Sending } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { listed } from '../../parts/listed.ts'
import { Words } from '../../parts/long-words.tsx'
import { Popup } from '../../parts/popup.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Switch } from '../../parts/tick.tsx'
import type { ChatPage } from '../../wire/ChatPage.ts'
import type { CompanyKeys } from '../../wire/CompanyKeys.ts'
import type { ModelView } from '../../wire/ModelView.ts'
import type { Tuning } from '../../wire/Tuning.ts'
import type { MoreOfModel } from './not-in-wire.ts'
import { INSTRUCTIONS, type ChatDoes, type ChatSaving } from './props.ts'
import { SmallSetting } from './setting-rows.tsx'
import type { Tuner } from './tuner.ts'
import { Where } from './where.tsx'
import { isSameTuning } from './wish.ts'
import { accountOf, besidesMoney, costsMoney, inSmallWindow, onlyMoney, placeIcon, placeName, plainSetting, saysMoney, tuningWords, valueOf, workMode, whatIsLeft, type ChatAccount } from './words.ts'
import './settings.css'

const REAL_MONEY = 'This is real money, also on a plan.'
const MAY_BE_MONEY = 'This may cost money, also on a plan.'
export const NOT_KEPT = 'Not kept for new chats.'

/** The settings of a model that cost nothing beyond the plan, and those that do, or may. */
export function byMoney(model: ModelView | undefined, more: MoreOfModel | undefined) {
  const can = model?.can ?? []
  const isMoney = (one: ModelView['can'][number]) => costsMoney(plainSetting(one).name, undefined, model, more)
  return { free: can.filter((one) => !isMoney(one)), money: can.filter(isMoney) }
}

/** The names of the switches that cost real money, or may, and are on now. One that isn't on the
    list any more has only the name that its program gave it. */
export function paidNow(model: ModelView | undefined, more: MoreOfModel | undefined, tuning: Tuning): string[] {
  const known = byMoney(model, more).money.map(plainSetting)
  const others = Object.entries(onlyMoney(tuning, model, more)).filter(([name, value]) => value === true && !known.some((one) => one.name === name))
  return [...known.filter((one) => valueOf(one, tuning) === true).map(({ label }) => label), ...others.map(([name]) => `“${name}”`)]
}

/** The same as a sentence. Nothing if none is on. */
export function paidSays(model: ModelView | undefined, more: MoreOfModel | undefined, tuning: Tuning): string | undefined {
  const paid = paidNow(model, more, tuning)
  return paid.length === 0 ? undefined : `${listed(paid)} ${paid.length === 1 ? 'is' : 'are'} on. ${saysMoney(model, more) ? REAL_MONEY : MAY_BE_MONEY}`
}

interface TuneProps {
  contextSettings?: ReactNode
  page: ChatPage
  tuner: Tuner
  /** Nothing if the server doesn't list this model any more. */
  model: ModelView | undefined
  accounts: readonly ChatAccount[]
  companyKeys?: CompanyKeys | undefined
  more: MoreOfModel | undefined
  writing: Drafting
  saving: ChatSaving
  does: Pick<ChatDoes, 'onUsual' | 'onMoney' | 'onWork' | 'onPermissions'>
  isOpen: boolean
  onOpen: (isOpen: boolean) => void
  /** Another model for this chat. */
  onOther: () => void
  /** Everything there is to set. */
  onFine: () => void
  off?: string | undefined
}

/** The model and how it is set, in one button beside the text box. A press opens what the server
    lists for this model, and nothing else. */
export function Tune(props: TuneProps) {
  const { page, tuner, model, more, writing, isOpen, onOpen, off } = props
  const [isText, setText] = useState(false)
  /** The line that leads to the instructions. */
  const button = useRef<HTMLButtonElement>(null)
  const words = model ? tuningWords(byMoney(model, more).free, tuner.tuning, more?.sets) : ''
  const paid = paidNow(model, more, page.tuning).join(', ')
  const hasInstructions = tuner.instructions.trim() !== ''
  const all = [words, paid, hasInstructions ? 'Instructions on' : ''].filter((one) => one !== '').join(', ')
  return (
    <Popup
      label="Model and how it is set"
      side="top end"
      width={340}
      isOpen={isOpen}
      onOpenChange={(now) => {
        onOpen(now)
        setText(false)
      }}
      button={
        <Button size="snug" off={off} label={`Model: ${page.chat.model}${all === '' ? '' : `, ${all}`}`}>
          <span className="tune-button">
            {hasInstructions && (
              <span className="tune-instructions" title="Instructions for this chat are on">
                <Icon name="write" size={13} />
              </span>
            )}
            <span className="tune-button-words">
              <strong>
                <Words>{page.chat.model}</Words>
              </strong>
              {words !== '' && <span className="tune-button-how">, <Words>{words}</Words></span>}
              {paid !== '' && <>, <span className="tune-button-paid"><Words>{paid}</Words></span></>}
            </span>
            <Icon name="chevron" size={12} />
          </span>
        </Button>
      }
    >
      {(close) =>
        isText ? (
          <Instructions {...props} returnTo={() => button.current} onBack={() => { setText(false) }} />
        ) : (
          <Sheet
            {...props}
            hasDraft={writing.drafts[INSTRUCTIONS] !== undefined}
            textButton={button}
            onText={() => { setText(true) }}
            onWork={() => { close(); if (props.does.onPermissions) props.does.onPermissions(); else props.does.onWork?.(null) }}
            onOther={() => { close(); props.onOther() }}
            onFine={() => { close(); props.onFine() }}
          />
        )
      }
    </Popup>
  )
}

type SheetProps = TuneProps & { onWork: () => void; hasDraft: boolean; textButton: Ref<HTMLButtonElement>; onText: () => void }

function Sheet({ page, contextSettings, tuner, model, accounts, companyKeys, more, saving, does, onWork, onOther, onFine, textButton, onText, hasDraft }: SheetProps) {
  const { chat } = page
  const { tuning, instructions, refused, change, begin } = tuner
  const { free, money } = byMoney(model, more)
  const { small, more: others } = inSmallWindow(free)
  const [usual, setUsual] = useState<Tuning | null>(null)
  const isKept = usual !== null && isSameTuning(usual, besidesMoney(tuning, model, more))
  const { name: icon, color } = placeIcon(chat.place, more?.runs)
  return (
    <div className="tune">
      <div className="tune-top">
        <Button icon={<Icon name={icon} size={15} color={color} />} onPress={onOther}>
          <span>
            <strong><Words>{chat.model}</Words></strong> · <Words>{placeName(chat.place, accounts, more?.runs, companyKeys?.keys)}</Words>
            <span className="unseen">. Choose another model</span>
          </span>
          <Icon name="chevron" size={12} />
        </Button>
        {model && (
          <Button look="quiet" size="small" onPress={() => { begin(free.map((one) => plainSetting(one).name), model.usual) }}>
            Reset
          </Button>
        )}
      </div>
      <div className="tune-all">
        {more?.runs?.is === 'at_company' && (
          <section className="tune-money" aria-label="What costs money">
            <p>
              <Icon name="key" size={16} />
              <span>
                <strong>Costs money by use.</strong> Counts toward your account at <Words>{more.runs.company}</Words>. Nonlinear can’t see how much is left.
              </span>
            </p>
          </section>
        )}
        {!model && <p>This model isn’t on the list any more. Choose another one to go on.</p>}
        {small.map((setting) => <SmallSetting key={setting.name} setting={setting} tuning={tuning} onChange={(name, value) => { change({ [name]: value }) }} />)}
        {small.length > 0 && <p className="tune-says">This counts from your next message on.</p>}
        <Refused what="Not changed.">{refused}</Refused>
        {money.length > 0 && (
          <Money settings={money} isSure={saysMoney(model, more)} tuning={page.tuning} onMoney={does.onMoney} asking={saving.money} />
        )}
        {others > 0 && (
          <Further icon="display" onPress={onFine}>
            Everything there is to set… <small>{others} more</small>
          </Further>
        )}
        {contextSettings}
        {page.chat.work && (
          <Further icon="folder" onPress={onWork}>
            Without asking <small>{workMode(page.chat.work.mode)}</small>
          </Further>
        )}
        <Further icon="write" buttonRef={textButton} onPress={onText}>
          {hasDraft ? 'Go on writing the instructions…' : 'Instructions for this chat…'}
          {!hasDraft && instructions.trim() !== '' && <small> There are some</small>}
        </Further>
        {model && (
          <Button
            isPending={saving.usual?.isSaving ?? false}
            onPress={() => {
              // A new chat never begins with what costs money.
              const usual = besidesMoney(tuning, model, more)
              does.onUsual(usual, () => { setUsual(usual) })
            }}
          >
            Use for new chats with {model.name}
          </Button>
        )}
        <Refused what={NOT_KEPT}>{saving.usual?.refused}</Refused>
        <p role="status" className={isKept ? 'tune-says' : 'unseen'}>
          {isKept && 'New chats with this model begin like this now.'}
        </p>
      </div>
      <div className="tune-foot">
        <Icon name={icon} size={16} color={color} />
        <div>
          <Where place={chat.place} runs={more?.runs} />
          <LeftOf page={page} accounts={accounts} />
        </div>
      </div>
    </div>
  )
}

/** What is left of the plan, as the program said it last. */
export function LeftOf({ page: { chat, limit, limit_at: at }, accounts }: { page: ChatPage; accounts: readonly ChatAccount[] }) {
  const account = accountOf(chat.place, accounts)
  const reading = useClock((now) => {
    const known = account?.limits ?? null
    const latest = limit && (!known || (at !== undefined && at >= known.at)) ? whatIsLeft({ at: at ?? now, limits: [limit] }, now)[0] : undefined
    const left = latest ?? whatIsLeft(known, now)[0]
    return left ? `${left.name} · ${String(left.left)}% left` : ''
  })
  return reading === '' ? null : <div><Words>{placeName(chat.place, accounts)}</Words> · <Words>{reading}</Words></div>
}

/** A line that leads further. */
function Further({ icon, buttonRef, onPress, children }: { icon: IconName; buttonRef?: Ref<HTMLButtonElement>; onPress: () => void; children: ReactNode }) {
  return (
    <div className="tune-further">
      <Button look="plain" icon={icon} {...(buttonRef && { ref: buttonRef })} onPress={onPress}>
        <span>{children}</span>
        <Icon name="chevron" size={13} />
      </Button>
    </div>
  )
}

interface MoneyProps {
  settings: ModelView['can']
  isSure: boolean
  tuning: Tuning
  onMoney: ChatDoes['onMoney']
  asking?: Sending | undefined
  /** Why none can be turned on here, where the Mac doesn't ask. */
  noYes?: string
}

/** What costs money beyond the plan, or may: `isSure`. Where it can't be changed, show how it is set. */
export function Money({ settings, isSure, tuning, onMoney, asking, noYes }: MoneyProps) {
  const isAsking = asking?.isSaving ?? false
  const says = isSure ? REAL_MONEY : MAY_BE_MONEY
  return (
    <section className="tune-money" aria-label="What costs money">
      {settings.map(plainSetting).map((setting) => (
        <div key={setting.name} className="tune-one tune-switch">
          <div>
            <h3><Words>{setting.label}</Words></h3>
            {'says' in setting && setting.says !== '' && <p className="tune-says"><Words>{setting.says}</Words></p>}
          </div>
          {onMoney ? (
            <Switch
              label={`${setting.label}. ${says}`}
              isSelected={valueOf(setting, tuning) === true}
              {...(valueOf(setting, tuning) !== true && { off: noYes })}
              onChange={(isOn) => {
                // One question at a time.
                if (!isAsking) onMoney(setting.name, isOn)
              }}
            >
              {''}
            </Switch>
          ) : <span>{valueOf(setting, tuning) === true ? 'On' : 'Off'}</span>}
        </div>
      ))}
      <p>
        <Icon name="key" size={16} />
        <span><strong>{says}</strong>{!onMoney && ' You can’t change these settings in Chats.'}</span>
      </p>
      <span role="status" className={isAsking ? 'tune-says' : 'unseen'}>
        {isAsking && 'Say yes in the small window of the Mac. Nothing changes before that.'}
      </span>
      <Refused what="Not changed.">{asking?.refused}</Refused>
    </section>
  )
}

/** What the model is told about the whole chat. It is a draft until the server has it, and then it
    leads back. */
function Instructions({ page, tuner, writing, saving, returnTo, onBack }: TuneProps & { returnTo: ReturnTo; onBack: () => void }) {
  const text = textOf(writing, INSTRUCTIONS, page.instructions)
  const [isSent, setSent] = useState(false)
  // It never goes in the middle of a word: whoever writes on after "Save" has a draft again.
  const box = useGoesAway<HTMLDivElement>(returnTo, () => true)
  const isDone = isSent && writing.drafts[INSTRUCTIONS] === undefined
  const goBack = useEffectEvent(onBack)
  useEffect(() => {
    if (isDone) goBack()
  }, [isDone])
  return (
    <div ref={box} className="tune-text">
      <h3>Instructions for this chat</h3>
      <Field
        label="Instructions for this chat"
        hideLabel
        lines={6}
        placeholder="How it should answer, and what it should know"
        autoFocus
        value={text}
        onChange={(now) => {
          setSent(false)
          writing.write(INSTRUCTIONS, now)
        }}
        hint="It reads them before each answer, from your next message on."
      />
      <Refused what={tuner.isNoToText ? 'Not saved.' : 'Not changed.'} isKept={tuner.isNoToText}>{tuner.refused}</Refused>
      <div>
        <Button
          look="primary"
          isPending={isSent && (saving.tune?.isSaving ?? false)}
          onPress={() => {
            // Nothing was written.
            if (writing.drafts[INSTRUCTIONS] === undefined) {
              onBack()
              return
            }
            setSent(true)
            tuner.say(text)
          }}
        >
          Save
        </Button>
        <Button onPress={onBack}>Back</Button>
      </div>
    </div>
  )
}
