import { Icon } from '../../icons/icon.tsx'
import { Button } from '../../parts/button.tsx'
import type { Sending } from '../../parts/drafts.ts'
import { Leads } from '../../parts/link.tsx'
import { listed } from '../../parts/listed.ts'
import { Words } from '../../parts/long-words.tsx'
import { AllOff } from '../../parts/off.tsx'
import { Refused } from '../../parts/refused.tsx'
import type { Tuning } from '../../wire/Tuning.ts'
import type { MacModelSetup } from './not-in-wire.ts'
import { SettingRow } from './setting-rows.tsx'
import { plainSetting } from './words.ts'
import './mac-model.css'

export interface MacModelProps {
  model: MacModelSetup
  /** What was changed here and isn't saved yet. It is kept outside, so it is still there after
      a look at something else. */
  changed: Tuning
  onChanged: (changed: Tuning) => void
  /** `again`: the model is started again at once. Otherwise it counts from its next start. */
  onSave: (again: boolean) => void
  saving: Sending
  /** The page with all models of this Mac. */
  back: string
  off?: string | undefined
}

/** How a model on this Mac is set for its next start. */
export function MacModel({ model, changed, onChanged, onSave, saving, back, off }: MacModelProps) {
  const { name, runningFor, groups, values, wouldWait, always } = model
  const isRunning = runningFor !== null
  const now = { ...values, ...changed }
  const hasChanged = Object.keys(changed).length > 0
  const state = !isRunning ? 'Not running.' : runningFor === 0 ? 'Running, and no chat uses it.' : `Running, for ${String(runningFor)} ${runningFor === 1 ? 'chat' : 'chats'}.`
  return (
    <AllOff value={off}>
      <div className="mac-model">
        <div>
          <header>
            <div>
              <Leads href={back} className="mac-model-back">Your own models</Leads>
              <h1><Words>{name}</Words></h1>
              <p>{state} What you change counts from its next start.</p>
            </div>
            <Button onPress={() => { onChanged(usualOf(model)) }}>Back to the usual</Button>
            {isRunning && (
              <Button isDisabled={!hasChanged} isPending={saving.isSaving} onPress={() => { onSave(false) }}>
                Save
              </Button>
            )}
            <Button look="primary" isDisabled={!hasChanged} isPending={saving.isSaving} onPress={() => { onSave(isRunning) }}>
              {isRunning ? 'Save and start again' : 'Save'}
            </Button>
          </header>
          {isRunning && hasChanged && wouldWait.length > 0 && (
            <p className="mac-model-waits">
              <Icon name="away" size={17} color="prog" />
              <span>
                If it starts again now, <Words>{listed(wouldWait.map((one) => `“${one}”`))}</Words> {wouldWait.length === 1 ? 'waits' : 'wait'} until it is back.
              </span>
            </p>
          )}
          <Refused what="Not saved." isKept>{saving.refused}</Refused>
          {groups.map(({ title, settings }) => (
            <section key={title}>
              <h2><Words>{title}</Words></h2>
              <ul>
                {settings.map(plainSetting).map((setting) => (
                  <SettingRow key={setting.name} setting={setting} tuning={now} onChange={(key, value) => { onChanged({ ...changed, [key]: value }) }} />
                ))}
              </ul>
            </section>
          ))}
          {always !== undefined && (
            <p className="mac-model-always">
              <Icon name="key" size={17} color="mut" />
              <span><strong>Always so, and not to be changed here:</strong> <Words>{always}</Words></span>
            </p>
          )}
        </div>
      </div>
    </AllOff>
  )
}

/** Only what isn't as usual already. */
function usualOf({ groups, values }: MacModelSetup): Tuning {
  const all = groups.flatMap(({ settings }) => settings.map(plainSetting))
  return Object.fromEntries(
    all.flatMap((setting) => {
      const usual = setting.kind === 'switch' ? setting.on : setting.usual
      return (values[setting.name] ?? usual) === usual ? [] : [[setting.name, usual]]
    }),
  )
}
