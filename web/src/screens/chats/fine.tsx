import { useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { Refused } from '../../parts/refused.tsx'
import { Segments } from '../../parts/segments.tsx'
import type { ModelView } from '../../wire/ModelView.ts'
import type { Tuning } from '../../wire/Tuning.ts'
import type { MoreOfModel } from './not-in-wire.ts'
import type { ChatDoes, ChatSaving } from './props.ts'
import { SettingRow } from './setting-rows.tsx'
import { besidesMoney, byMoney, Money, useTuning } from './tune.tsx'
import { plainSetting, setOf } from './words.ts'
import './settings.css'

interface FineProps {
  model: ModelView
  more: MoreOfModel | undefined
  tuning: Tuning
  saving: ChatSaving
  onTune: (tuning: Tuning) => void
  onUsual: ChatDoes['onUsual']
  onMoney: ChatDoes['onMoney']
  onClose: () => void
  returnTo?: ReturnTo
}

const OWN = 'own'

/** Everything there is to set for one chat. Each change counts at once, from the next message on. */
export function Fine({ model, more, tuning: given, saving, onTune, onUsual, onMoney, onClose, returnTo }: FineProps) {
  const { tuning, set, change } = useTuning(given, saving.tune?.refused, onTune)
  const { free, money } = byMoney(model, more)
  const [usual, setUsual] = useState<Tuning | null>(null)
  const sets = more?.sets ?? []
  const refused = saving.tune?.refused ?? saving.usual?.refused
  return (
    <Dialog
      title={`Tuning ${model.name}`}
      sub="For this chat, from your next message on."
      width={700}
      isOpen
      onClose={onClose}
      {...(returnTo && { returnTo })}
      note={
        <>
          <Refused what="Not changed.">{refused}</Refused>
          <span role="status">{refused === undefined && usual === tuning && 'New chats with this model begin like this now.'}</span>
        </>
      }
      actions={
        <>
          <Button onPress={() => { set(besidesMoney({}, tuning, more)) }}>Back to the model’s own</Button>
          <Button isPending={saving.usual?.isSaving ?? false} onPress={() => { onUsual(besidesMoney(tuning, {}, more), () => { setUsual(tuning) }) }}>
            Use for new chats
          </Button>
          <Button look="primary" onPress={onClose}>
            Done
          </Button>
        </>
      }
    >
      {sets.length > 0 && (
        <div className="fine-from">
          Start from
          <Segments
            label="Start from"
            choices={[...sets, { id: OWN, name: 'My own' }]}
            value={setOf(free, tuning, sets)?.id ?? OWN}
            onChange={(id) => {
              const one = sets.find((of) => of.id === id)
              if (one) set({ ...tuning, ...one.tuning })
            }}
          />
        </div>
      )}
      <ul>
        {free.map(plainSetting).map((setting) => (
          // A field forgets what was typed in it when a set changes its number.
          <SettingRow key={setting.name} setting={setting} tuning={tuning} onChange={change} />
        ))}
      </ul>
      {money.length > 0 && <Money settings={money} tuning={given} onMoney={onMoney} asking={saving.money} />}
    </Dialog>
  )
}
