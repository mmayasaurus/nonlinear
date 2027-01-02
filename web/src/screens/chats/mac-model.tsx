import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button } from '../../parts/button.tsx'
import type { Sending } from '../../parts/drafts.ts'
import { Leads } from '../../parts/link.tsx'
import { listed } from '../../parts/listed.ts'
import { Words } from '../../parts/long-words.tsx'
import { AllOff } from '../../parts/off.tsx'
import { Refused } from '../../parts/refused.tsx'
import { useThrowAway } from '../../parts/thrown-away.ts'
import type { Tuning } from '../../wire/Tuning.ts'
import type { MacModelSetup } from './not-in-wire.ts'
import { SettingRow } from './setting-rows.tsx'
import { useKeepsFocus } from './keeps-focus.tsx'
import { plainSetting, usualValue } from './words.ts'
import './mac-model.css'

export interface MacModelProps {
  model: MacModelSetup
  /** What was changed here and isn't saved yet. It is kept outside, so it is still there after
      a look at something else. */
  changed: Tuning
  onChanged: (changed: Tuning) => void
  onReset?: (usual: Tuning) => void
  /** `again`: the model is started again at once. Otherwise it counts from its next start. */
  onSave: (again: boolean) => void
  saving: Sending
  /** The page with all models of this Mac. */
  back: string
  onBack?: () => void
  numbersOnly?: boolean
  helper?: ReactNode
  off?: string | undefined
}

/** How a model on this Mac is set for its next start. */
export function MacModel({ model, changed, onChanged, onReset = onChanged, onSave, saving, back, onBack, helper, numbersOnly = false, off }: MacModelProps) {
  const { name, runningFor, groups, values, wouldWait, always } = model
  const isRunning = runningFor !== null
  const now = { ...values, ...changed }
  const usual = Object.fromEntries(groups.flatMap(({ settings }) => settings.map(plainSetting)).map((one) => [one.name, usualValue(one)]))
  /** Without what is as it was again. */
  const besidesSame = (some: Tuning): Tuning => Object.fromEntries(Object.entries(some).filter(([key, value]) => value !== (values[key] ?? usual[key])))
  const hasChanged = Object.keys(besidesSame(changed)).length > 0
  /** Numbers that are typed and don't count yet. A press on "Save" leaves their field, and then they do. */
  const [typing, setTyping] = useState<readonly string[]>([])
  const canSave = hasChanged || typing.length > 0
  /** How often all lines began anew: it lets go of a number that was typed and isn't one yet. */
  const [anew, setAnew] = useState(0)
  const latest = useRef(changed)
  useLayoutEffect(() => {
    latest.current = changed
  })
  const words = groups.flatMap(({ settings }) => settings.map(plainSetting)).filter(({ kind }) => kind === 'words')
  /** What was written here and isn't saved. "Reset to starting values" throws it away, with a way back. */
  const drafts = Object.fromEntries(words.flatMap(({ name: key }) => {
    const [text, from] = [changed[key], values[key]]
    return typeof text === 'string' ? [[key, { from: typeof from === 'string' ? from : '', text }]] : []
  }))
  const drop = useThrowAway({
    drafts,
    throwAway: () => undefined,
    write: (key, text) => {
      // Several can come back at once.
      latest.current = besidesSame({ ...latest.current, [key]: text })
      onChanged(latest.current)
    },
    // Each is one line.
    between: () => ' ',
  })
  const box = useRef<HTMLDivElement>(null)
  const save = (again: boolean) => {
    // Its line has said why.
    const wrong = box.current?.querySelector<HTMLElement>('input[aria-invalid=true]')
    if (wrong) wrong.focus()
    else if (hasChanged) onSave(again)
  }
  const head = useRef<HTMLHeadingElement>(null)
  const buttons = useKeepsFocus<HTMLSpanElement>(!canSave, () => head.current)
  const state = !isRunning ? 'Not running.' : runningFor === 0 ? 'Running, and no chat uses it.' : `Running, for ${String(runningFor)} ${runningFor === 1 ? 'chat' : 'chats'}.`
  return (
    <AllOff value={off}>
      <div ref={box} className="mac-model">
        <div>
          <header>
            <div>
              {onBack ? <Button look="text" onPress={onBack}>Local models</Button> :
                <Leads href={back} className="mac-model-back">Local models</Leads>}
              <h1 ref={head} tabIndex={-1}><Words>{name}</Words></h1>
              <p>{state} What you change counts from its next start.</p>
            </div>
            <Button onPress={() => {
              setAnew(anew + 1)
              for (const key of Object.keys(drafts)) drop(key)
              onReset(usualOf(model))
            }}>Reset to starting values</Button>
            <span ref={buttons} className="mac-model-save">
              {isRunning && (
                <Button isDisabled={!canSave} isPending={saving.isSaving} onPress={() => { save(false) }}>
                  Save
                </Button>
              )}
              <Button look="primary" isDisabled={!canSave} isPending={saving.isSaving} onPress={() => { save(isRunning) }}>
                {isRunning ? 'Save and restart model' : 'Save'}
              </Button>
            </span>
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
                  <SettingRow
                    key={`${setting.name} ${String(anew)}`}
                    numbersOnly={numbersOnly}
                    setting={setting}
                    tuning={now}
                    onChange={(key, value) => { onChanged(besidesSame({ ...changed, [key]: value })) }}
                    onUnfinished={onBack && ((text) => { onChanged({ ...changed, [setting.name]: text }) })}
                    onTyping={(key, isTyping) => { setTyping((before) => [...before.filter((one) => one !== key), ...(isTyping ? [key] : [])]) }}
                  />
                ))}
              </ul>
            </section>
          ))}
          {helper}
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
      const usual = usualValue(setting)
      return (values[setting.name] ?? usual) === usual ? [] : [[setting.name, usual]]
    }),
  )
}
