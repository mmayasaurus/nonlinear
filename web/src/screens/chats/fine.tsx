import { useRef, useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { AllOff } from '../../parts/off.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Segments } from '../../parts/segments.tsx'
import type { ModelView } from '../../wire/ModelView.ts'
import type { Tuning } from '../../wire/Tuning.ts'
import type { MoreOfModel } from './not-in-wire.ts'
import type { ChatDoes, ChatSaving } from './props.ts'
import { SettingRow } from './setting-rows.tsx'
import { byMoney, Money, NOT_KEPT } from './tune.tsx'
import type { Tuner } from './tuner.ts'
import { isSameTuning } from './wish.ts'
import { besidesMoney, plainSetting, saysMoney, setOf } from './words.ts'
import './settings.css'

interface FineProps {
  model: ModelView
  more: MoreOfModel | undefined
  tuner: Tuner
  saving: ChatSaving
  onUsual: ChatDoes['onUsual']
  onMoney: ChatDoes['onMoney']
  onClose: () => void
  returnTo?: ReturnTo
  /** Why nothing can be set now. It can still be read, and closed. */
  off?: string | undefined
}

const OWN = 'own'

/** Everything there is to set for one chat. Each change counts at once, from the next message on. */
export function Fine({ model, more, tuner, saving, onUsual, onMoney, onClose, returnTo, off }: FineProps) {
  const { tuning, change, begin, lines, refused, refusedBeside } = tuner
  const { free, money } = byMoney(model, more)
  const [usual, setUsual] = useState<Tuning | null>(null)
  const sets = more?.sets ?? []
  /** The line that says it can be out of sight. */
  const atLine = free.map(plainSetting).find(({ name }) => lines.noTo(name) !== undefined)
  /** How often a line began anew: it lets go of a number that was typed and isn't one yet. */
  const [anew, setAnew] = useState<Record<string, number>>({})
  const letGo = (names: readonly string[]) => { setAnew((now) => ({ ...now, ...Object.fromEntries(names.map((one) => [one, (now[one] ?? 0) + 1])) })) }
  const rows = useRef<HTMLUListElement>(null)
  /** What was typed and can't be used isn't let go without a word: its line has said why. */
  const leave = () => {
    const wrong = rows.current?.querySelector<HTMLElement>('input[aria-invalid=true]')
    if (wrong) wrong.focus()
    else onClose()
  }
  return (
    <Dialog
      title={`Tuning ${model.name}`}
      sub="For this chat, from your next message on."
      width={700}
      isOpen
      onClose={leave}
      {...(returnTo && { returnTo })}
      note={
        <>
          <Refused what="Not changed.">{refusedBeside ?? (atLine && <>See “<Words>{atLine.label}</Words>”.</>)}</Refused>
          <Refused what={NOT_KEPT}>{saving.usual?.refused}</Refused>
          <span role="status">{refused === undefined && usual !== null && isSameTuning(usual, besidesMoney(tuning, model, more)) && 'New chats with this model begin like this now.'}</span>
        </>
      }
      actions={
        <>
          <Button off={off} onPress={() => {
            const names = free.map((one) => plainSetting(one).name)
            letGo(names)
            begin(names, {})
          }}>Reset to the model’s settings</Button>
          <Button off={off} isPending={saving.usual?.isSaving ?? false} onPress={() => {
            const now = besidesMoney(tuning, model, more)
            onUsual(now, () => { setUsual(now) })
          }}>
            Use for new chats
          </Button>
          <Button look="primary" onPress={leave}>
            Done
          </Button>
        </>
      }
    >
      <AllOff value={off}>
      {sets.length > 0 && (
        <div className="fine-from">
          Start from
          <Segments
            label="Start from"
            choices={[...sets, { id: OWN, name: 'My own' }]}
            value={setOf(free, tuning, sets)?.id ?? OWN}
            onChange={(id) => {
              const one = sets.find((of) => of.id === id)
              if (!one) return
              letGo(Object.keys(one.tuning))
              // What costs money is in no set.
              change(besidesMoney(one.tuning, model, more))
            }}
          />
        </div>
      )}
      <ul ref={rows}>
        {free.map(plainSetting).map((setting) => (
          <SettingRow key={`${setting.name} ${String(anew[setting.name] ?? 0)}`} setting={setting} tuning={tuning} lines={lines} onChange={(name, value) => { change({ [name]: value }) }} />
        ))}
      </ul>
      {money.length > 0 && <Money settings={money} isSure={saysMoney(model, more)} tuning={tuning} onMoney={onMoney} asking={saving.money} />}
      </AllOff>
    </Dialog>
  )
}
