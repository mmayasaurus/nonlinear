import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Refused } from '../../parts/refused.tsx'
import { SettingsLine } from '../../parts/settings.tsx'
import { Tick } from '../../parts/tick.tsx'
import { useAnswer, useNotNow, useSend, useStore } from '../../store/hooks.tsx'
import { Section } from '../settings/section.tsx'
import { counted, sizeInWords } from '../said/said.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { Goes } from './keeps-focus.tsx'

const changes = { parts: ['chats', 'drafts', 'canvases', 'trash'] as const }

const times = [
  { id: 'always', name: 'For good' },
  { id: '365', name: 'A year' },
  { id: '90', name: '90 days' },
  { id: '30', name: '30 days' },
  { id: 'custom', name: 'Another number of days' },
]

function daysOf(text: string) {
  const days = Number(text)
  return Number.isInteger(days) && days > 0 && days <= 4294967295 ? days : null
}

export function KeepConversations() {
  const store = useStore()
  const savedOp = { window: { chats: { kept: { days: null, also_begun_here: false } } } }
  const { answer: current, problem: unavailable } = useAnswer(savedOp, changes)
  const saved = current?.saved_days == null ? 'always' : String(current.saved_days)
  const here = current?.saved_also_here ?? false
  const off = useNotNow()
  const [custom, setCustom] = useState<string>()
  const [also, setAlso] = useState<boolean>()
  const [choice, setChoice] = useState<string>()
  const chosen = choice ?? (times.some((one) => one.id === saved) ? saved : 'custom')
  const number = custom ?? (daysOf(saved) ? saved : '')
  const days = daysOf(chosen === 'custom' ? number : chosen)
  const invalid = chosen !== 'always' && days === null
  const include = also ?? here
  const time = days === null ? 'always' : String(days)
  const changed = time !== saved || include !== here
  const preview = { window: { chats: { kept: { days, also_begun_here: include } } } }
  const { answer, problem } = useAnswer(preview, changes)
  const seen = answer?.days === days && answer.also_begun_here === include ? answer : undefined
  const undoing = useUndoing()
  const refreshButton = useRef<HTMLButtonElement>(null)
  const [refreshError, setRefreshError] = useState<string>()
  const refresh = () => {
    store.askAgain(savedOp).then(() => days !== null || include ? store.askAgain(preview) : undefined).then(() => {
      setRefreshError(undefined)
    }).catch(() => {
      setRefreshError('Couldn’t refresh the list. Try again.')
    })
  }
  const trash = useSend(undoing.sent)
  const checkAgain = useEffectEvent(refresh)
  useEffect(() => {
    if (trash.refused) checkAgain()
  }, [trash.refused])
  return <Section name="Chat history" bare
    end={<Button ref={refreshButton} look="text" onPress={refresh} isDisabled={trash.isSaving}>Refresh</Button>}
    note="Choose how long to keep temporary copies of imported chats. Original files and chats you chose to keep permanently are unaffected.">
    <ul className="settings-list" aria-label="Chat history" aria-busy={(current === undefined && unavailable === undefined) || undefined}>
      {current && <><SettingsLine name="Keep chats for" action={<span data-setting="keep-conversations"><Picker look="field" none="Choose…" label="Keep chats for" value={chosen} choices={times} onChange={(value) => { trash.changed(); setChoice(value) }} off={off} /></span>} />
      {chosen === 'custom' && <SettingsLine name="Days" action={<Field label="Days" hideLabel value={number} onChange={(value) => { trash.changed(); setCustom(value) }}
        error={invalid ? 'Enter a whole number of days from 1 to 4,294,967,295.' : undefined} off={off} />} />}
      <SettingsLine name="Include chats started in Nonlinear" action={<Tick label="Include chats started in Nonlinear" hideLabel isSelected={include} onChange={(value) => { trash.changed(); setAlso(value) }} off={off} />} />
      </>}
    </ul>
    <div className="settings-foot">
        <Refused what="Couldn’t check the conversations.">{refreshError ?? problem ?? unavailable}</Refused>
        <Refused what="Couldn’t save how long to keep conversations.">{trash.refused}</Refused>
        {seen && !invalid && <p role="status">{counted(seen.count, 'conversation')} {seen.count === 1 ? 'uses' : 'use'} {sizeInWords(seen.bytes)} of text. {seen.due.length} would move to Trash.</p>}
        {seen?.paused && <p role="status">This time limit was restored. Nothing moves until you confirm it.</p>}
        <p>Nonlinear checks every day. Project lead chats and chats with drafts, waiting messages or linked canvases stay here. You can restore a chat from Trash.</p>
        {!invalid && current && seen && current.revision === seen.revision && (changed || seen.paused || seen.due.length > 0) &&
          <Goes returnTo={() => refreshButton.current}><Button look="primary" off={off} isPending={trash.isSaving} onPress={() => {
            trash.send({ window: { chats: { keep_conversations: { seen } } } }, (events) => {
              if (events?.length) undoing.changed(seen.due.length ? 'The old conversations are in Trash.' : 'Saved how long to keep conversations.', events, [])
              setChoice(undefined)
              setAlso(undefined)
              setCustom(undefined)
            })
          }}>{seen.due.length > 0 ? 'Save and move ' + String(seen.due.length) + ' to Trash' : 'Save'}</Button></Goes>}
    </div>
  </Section>
}
