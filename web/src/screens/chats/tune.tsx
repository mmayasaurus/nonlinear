import { useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { useClock } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { textOf, type Drafting } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Popup } from '../../parts/popup.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Switch } from '../../parts/tick.tsx'
import type { ChatPage } from '../../wire/ChatPage.ts'
import type { LimitView } from '../../wire/LimitView.ts'
import type { ModelView } from '../../wire/ModelView.ts'
import type { Tuning } from '../../wire/Tuning.ts'
import type { MoreOfModel } from './not-in-wire.ts'
import { INSTRUCTIONS, type ChatDoes, type ChatSaving } from './props.ts'
import { SmallSetting } from './setting-rows.tsx'
import { Where } from './where.tsx'
import { inSmallWindow, placeIcon, placeName, plainSetting, tuningWords, valueOf, whatIsLeft, type ChatAccount } from './words.ts'
import './settings.css'

export const REAL_MONEY = 'This is real money, also on a plan.'

/** What is set from here shows at once. If the server says no, what it has comes back. */
export function useTuning(given: Tuning, refused: string | undefined, onTune: (tuning: Tuning) => void) {
  const [mine, setMine] = useState<Tuning | null>(null)
  const [was, setWas] = useState({ given, refused })
  if (was.given !== given || was.refused !== refused) {
    setWas({ given, refused })
    if (was.given !== given || refused !== undefined) setMine(null)
  }
  const tuning = mine ?? given
  const set = (next: Tuning) => {
    setMine(next)
    onTune(next)
  }
  return { tuning, set, change: (name: string, value: string | number | boolean) => { set({ ...tuning, [name]: value }) } }
}

/** Another setting for all of it, but what costs real money stays as it is now. Only its own switch
    changes that, and the Mac's own yes. */
export function besidesMoney(next: Tuning, now: Tuning, more: MoreOfModel | undefined): Tuning {
  const money = more?.money ?? []
  const pick = (from: Tuning, isMoney: boolean) => Object.entries(from).filter(([name]) => money.includes(name) === isMoney)
  return Object.fromEntries([...pick(next, false), ...pick(now, true)])
}

/** The settings of a model that cost nothing beyond the plan, and those that do. */
export function byMoney({ can }: Pick<ModelView, 'can'>, more: MoreOfModel | undefined) {
  const isMoney = (one: ModelView['can'][number]) => more?.money?.includes(plainSetting(one).name) ?? false
  return { free: can.filter((one) => !isMoney(one)), money: can.filter(isMoney) }
}

interface TuneProps {
  page: ChatPage
  /** Nothing if the server doesn't list this model any more. */
  model: ModelView | undefined
  accounts: readonly ChatAccount[]
  more: MoreOfModel | undefined
  writing: Drafting
  saving: ChatSaving
  does: Pick<ChatDoes, 'onUsual' | 'onMoney'>
  onTune: (tuning: Tuning, instructions: string, then: () => void) => void
  /** Another model for this chat. */
  onOther: () => void
  /** Everything there is to set. */
  onFine: () => void
  off?: string | undefined
}

/** The model and how it is set, in one button beside the text box. A press opens what the server
    lists for this model, and nothing else. */
export function Tune(props: TuneProps) {
  const { page, model, more, writing, off } = props
  const [isOpen, setOpen] = useState(false)
  const [isText, setText] = useState(false)
  const words = model ? tuningWords(byMoney(model, more).free, page.tuning, more?.sets) : ''
  const paid = model ? byMoney(model, more).money.map(plainSetting).filter((one) => valueOf(one, page.tuning) === true) : []
  const all = [words, ...paid.map(({ label }) => label)].filter((one) => one !== '').join(', ')
  return (
    <Popup
      label="Model and how it is set"
      side="top end"
      width={340}
      isOpen={isOpen}
      onOpenChange={(now) => {
        setOpen(now)
        setText(false)
      }}
      button={
        <Button size="snug" off={off} label={`Model: ${page.chat.model}${all === '' ? '' : `, ${all}`}`}>
          <span className="tune-button">
            <span className="tune-button-words">
              <strong>
                <Words>{page.chat.model}</Words>
              </strong>
              {all !== '' && <span className="tune-button-how">, <Words>{all}</Words></span>}
            </span>
            <Icon name="chevron" size={12} />
          </span>
        </Button>
      }
    >
      {(close) =>
        isText ? (
          <Instructions {...props} onBack={() => { setText(false) }} />
        ) : (
          <Sheet
            {...props}
            hasDraft={writing.drafts[INSTRUCTIONS] !== undefined}
            onText={() => { setText(true) }}
            onOther={() => { close(); props.onOther() }}
            onFine={() => { close(); props.onFine() }}
          />
        )
      }
    </Popup>
  )
}

type SheetProps = TuneProps & { hasDraft: boolean; onText: () => void }

function Sheet({ page, model, accounts, more, saving, does, onTune, onOther, onFine, onText, hasDraft }: SheetProps) {
  const { chat, instructions } = page
  const { tuning, set, change } = useTuning(page.tuning, saving.tune?.refused, (next) => { onTune(next, instructions, () => undefined) })
  const { free, money } = byMoney(model ?? { can: [] }, more)
  const { small, more: others } = inSmallWindow(free)
  const [isUsual, setUsual] = useState<Tuning | null>(null)
  const { name: icon, color } = placeIcon(chat.place, more?.runs)
  return (
    <div className="tune">
      <div className="tune-top">
        <Button icon={<Icon name={icon} size={15} color={color} />} onPress={onOther}>
          <span>
            <strong><Words>{chat.model}</Words></strong> · <Words>{placeName(chat.place, accounts, more?.runs)}</Words>
            <span className="unseen">. Choose another model</span>
          </span>
          <Icon name="chevron" size={12} />
        </Button>
        {model && (
          <Button look="quiet" size="small" onPress={() => { set(besidesMoney(model.usual, tuning, more)) }}>
            Reset
          </Button>
        )}
      </div>
      <div className="tune-all">
        {!model && <p>This model isn’t on the list any more. Choose another one to go on.</p>}
        {small.map((setting) => <SmallSetting key={setting.name} setting={setting} tuning={tuning} onChange={change} />)}
        {small.length > 0 && <p className="tune-says">This counts from your next message on.</p>}
        <Refused what="Not changed.">{saving.tune?.refused}</Refused>
        {money.length > 0 && (
          <Money settings={money} tuning={page.tuning} onMoney={does.onMoney} />
        )}
        {others > 0 && (
          <Further icon="display" onPress={onFine}>
            Everything there is to set… <small>{others} more</small>
          </Further>
        )}
        <Further icon="write" onPress={onText}>
          {hasDraft ? 'Go on writing the instructions…' : 'Instructions for this chat…'}
          {!hasDraft && instructions.trim() !== '' && <small> There are some</small>}
        </Further>
        {model && (
          <Button
            isPending={saving.usual?.isSaving ?? false}
            onPress={() => {
              // A new chat never begins with what costs money.
              does.onUsual(besidesMoney(tuning, {}, more), () => { setUsual(tuning) })
            }}
          >
            Use for new chats with {model.name}
          </Button>
        )}
        <Refused what="Not kept.">{saving.usual?.refused}</Refused>
        <p role="status" className={isUsual === tuning ? 'tune-says' : 'unseen'}>
          {isUsual === tuning && 'New chats with this model begin like this now.'}
        </p>
      </div>
      <div className="tune-foot">
        <Icon name={icon} size={16} color={color} />
        <div>
          <Where place={chat.place} runs={more?.runs} />
          {page.limit && <LeftOf limit={page.limit} />}
        </div>
      </div>
    </div>
  )
}

/** What is left of the plan, as the program said it last. */
function LeftOf({ limit }: { limit: LimitView }) {
  const left = useClock((now) => whatIsLeft({ at: now, limits: [limit] }, now)[0]?.left ?? -1)
  return left < 0 ? null : <div><Words>{limit.name}</Words>: {left}% left</div>
}

/** A line that leads further. */
function Further({ icon, onPress, children }: { icon: IconName; onPress: () => void; children: ReactNode }) {
  return (
    <div className="tune-further">
      <Button look="plain" icon={icon} onPress={onPress}>
        <span>{children}</span>
        <Icon name="chevron" size={13} />
      </Button>
    </div>
  )
}

/** What costs money beyond the plan. It is off at first, and in sight also while it is off. The
    Mac asks in a window of its own before anything changes. */
export function Money({ settings, tuning, onMoney }: { settings: ModelView['can']; tuning: Tuning; onMoney: ChatDoes['onMoney'] }) {
  /** What was pressed, and what it was then. */
  const [asked, setAsked] = useState<{ name: string; tuning: Tuning } | null>(null)
  const waits = asked?.tuning === tuning ? asked.name : undefined
  return (
    <section className="tune-money" aria-label="What costs money">
      {settings.map(plainSetting).map((setting) => (
        <div key={setting.name} className="tune-one tune-switch">
          <div>
            <h3><Words>{setting.label}</Words></h3>
            {'says' in setting && setting.says !== '' && <p className="tune-says"><Words>{setting.says}</Words></p>}
          </div>
          <Switch
            label={`${setting.label}. ${REAL_MONEY}`}
            isSelected={valueOf(setting, tuning) === true}
            onChange={(isOn) => {
              setAsked({ name: setting.name, tuning })
              onMoney(setting.name, isOn)
            }}
          >
            {''}
          </Switch>
        </div>
      ))}
      <p>
        <Icon name="key" size={16} />
        <strong>{REAL_MONEY}</strong>
      </p>
      <span role="status" className={waits === undefined ? 'unseen' : 'tune-says'}>
        {waits !== undefined && 'Say yes in the small window of the Mac. Nothing changes before that.'}
      </span>
    </section>
  )
}

/** What the model is told about the whole chat. It is a draft until the server has it. */
function Instructions({ page, writing, saving, onTune, onBack }: TuneProps & { onBack: () => void }) {
  const text = textOf(writing, INSTRUCTIONS, page.instructions)
  const isSaving = saving.tune?.isSaving ?? false
  return (
    <div className="tune-text">
      <h3>Instructions for this chat</h3>
      <Field
        label="Instructions for this chat"
        hideLabel
        lines={6}
        placeholder="How it should answer, and what it should know"
        autoFocus
        value={text}
        onChange={(now) => { writing.write(INSTRUCTIONS, now) }}
        hint="It reads them before each answer, from your next message on."
      />
      <Refused what="Not saved." isKept>{saving.tune?.refused}</Refused>
      <div>
        <Button
          look="primary"
          isPending={isSaving}
          onPress={() => {
            if (text === page.instructions) {
              writing.throwAway(INSTRUCTIONS)
              onBack()
              return
            }
            onTune(page.tuning, text, () => {
              writing.putAway(INSTRUCTIONS, text)
              onBack()
            })
          }}
        >
          Save
        </Button>
        <Button onPress={onBack}>Back</Button>
      </div>
    </div>
  )
}
