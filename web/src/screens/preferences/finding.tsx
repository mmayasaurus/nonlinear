import { use, useRef, useState, type ComponentProps } from 'react'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { AllOff } from '../../parts/off.tsx'
import type { DocsPlace } from '../../wire/DocsPlace.ts'
import { LongList } from '../../parts/long-list.tsx'
import { WhileBusy } from '../find/look.ts'
import { progressOf, failures } from '../find/progress.ts'
import { offToWrite } from '../../parts/away.ts'
import { Button } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import { inNumbers, readNumber } from '../../parts/number.ts'
import { Picker } from '../../parts/picker.tsx'
import { Segments } from '../../parts/segments.tsx'
import { Switch } from '../../parts/tick.tsx'
import { useAnswer, useDrafts, useNotNow, usePref, useStore } from '../../store/hooks.tsx'
import type { FindingAction } from '../../wire/FindingAction.ts'
import { askAgain, useAskedOnReturn } from '../crew/live-asks.ts'
import { Problem, useSending } from '../panes/sending.tsx'
import { About } from '../said/about.tsx'
import { MoreOptions } from '../team/step.tsx'
import { PreferencesColumn, PreferencesHead, Setting, type Saving, type Written } from './head.tsx'
import './finding.css'

const status = { window: 'finding' } as const
const warning = 'It answers on this Mac. Nonlinear can’t see whether it asks somebody else.'

export function Finding({ saving, written }: { saving: Saving | undefined; written: Written | undefined }) {
  const model = useRef<HTMLDivElement>(null)
  const returnTo = () => model.current
  const store = useStore()
  const { drafts } = useDrafts('owner')
  const { answer, problem } = useAnswer(status, { parts: ['prefs'] })
  useAskedOnReturn(status)
  const { send, stateOf } = useSending()
  const sending = stateOf('finding')
  const off = useNotNow() ?? (sending.isSending ? 'Wait for the last change.' : undefined)
  const { answer: folders } = useAnswer('folders', { parts: ['pages', 'trash', 'projects'] })
  const [enabled, enable] = usePref<boolean>('finding.enabled', true)
  const [when] = usePref<string>('finding.when', 'idle')
  const [meaning, setMeaning] = usePref<boolean>('finding.meaning', false)
  const [engine, choose] = usePref<number | null>('finding.engine', null, (v): v is number | null => v === null || typeof v === 'number')
  const change = (action: FindingAction) => {
    send('finding', () => store.call({ window: { change_finding: action } }).then(() => undefined), () => { askAgain(store, status) })
  }
  const active = enabled && meaning && (answer?.installed || engine !== null)
  const progress = answer?.progress
  const main = answer?.files[0]
  const writing = Object.keys(drafts).some((key) => key.startsWith('finding.'))
  return (
    <div className="prefs finding" aria-busy={(answer === undefined && problem === undefined) || undefined}>
      {(answer?.getting || (active && !answer?.trouble && progress?.reading)) && <WhileBusy />}
      <PreferencesHead on="finding" saving={sending.isSending ? 'saving' : sending.problem ? 'failed' : saving}
        written={written ?? (writing ? { what: 'A number', wasRefused: false } : undefined)} />
      <PreferencesColumn label="Preferences, Finding" place="preferences-finding">
        <Setting name="Finding" hint="With this off, search goes by words. The map and suggestions for briefings are off.">
          <Switch label="Finding" isSelected={enabled} onChange={enable} off={answer?.getting ? 'Stop the download first.' : off} />
        </Setting>
        <Problem>{problem ?? sending.problem}</Problem>
        {answer && (
          <div ref={model} className="finding-model" data-setting="find-by-meaning" tabIndex={-1}>
            <div className="finding-row">
              <h2>Find by meaning</h2>
              {(answer.installed || engine !== null) && (
                <Switch label="Find by meaning" isSelected={active} onChange={setMeaning} off={!enabled ? 'Turn on Finding first.' : off} />
              )}
            </div>
            <p>Also finds what says the same thing in other words.</p>
            {engine !== null ? <Chosen engine={engine} /> : (
              <>
                <p>The search runs on this Mac. Your words stay here.</p>
                {(!answer.installed || answer.getting || answer.trouble || sending.problem) && (
                  <>
                    <ul>
                      {answer.files.map((file) => (
                        <li key={file.name} className="finding-row">
                          <span><strong>{file.name}</strong> · {file.source} · {file.license}</span>
                          <span>{file.size}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="finding-row">
                      {answer.getting && <p role="status">Getting the two files…</p>}
                      <Action key="download" returnTo={returnTo} look={answer.getting ? 'quiet' : 'primary'}
                        off={off ?? (answer.getting ? undefined : !enabled ? 'Turn on Finding first.' : !answer.supported ? 'Use the Mac app on Apple silicon with your usual data.' : undefined)}
                        onPress={() => { change(answer.getting ? 'stop' : 'get_ready') }}>
                        {answer.getting ? 'Stop' : `${answer.installed ? 'Repair downloads' : 'Get it ready'} · ${answer.files.map((f) => f.size).join(' + ')}`}
                      </Action>
                      <p>Until then, search goes by words.</p>
                    </div>
                  </>
                )}
              </>
            )}
            <Problem>{answer.trouble ?? undefined}</Problem>
            {active && (
              <div className="finding-row">
                <p role="status">{progress ? progressOf(progress) : 'Search goes by words until the model answers.'}</p>
                {progress && progress.failed > 0 && <p role="status">{failures(progress.failed)}</p>}
                {(when === 'manual' || answer.trouble) && (
                  <Action returnTo={returnTo} off={off} onPress={() => { change('read_new') }}>{answer.trouble ? 'Try again' : 'Read new texts'}</Action>
                )}
                <Action returnTo={returnTo} off={off} onPress={() => { change('make_anew') }}>Read everything again</Action>
              </div>
            )}
            {answer.installed && (
              <Action returnTo={returnTo} look="text" off={off} onPress={() => { change('remove_downloads') }}>Remove both downloads</Action>
            )}
          </div>
        )}
        {folders && <AllOff value={off}><Folders folders={folders} /></AllOff>}
        <MoreOptions isBegun={writing} count={18} about="The model, search results, the map and briefings">
          <Engine name={main?.name} engine={engine} choose={choose} off={answer?.getting ? 'Stop the download first.' : off} />
          <AllOff value={off}><Options /></AllOff>
        </MoreOptions>
      </PreferencesColumn>
    </div>
  )
}

function Action({ returnTo, ...props }: Extract<ComponentProps<typeof Button>, { href?: undefined }> & { returnTo: ReturnTo }) {
  const ref = useGoesAway<HTMLButtonElement>(returnTo)
  return <Button {...props} ref={ref} />
}

function Folders({ folders }: { folders: DocsPlace[] }) {
  const store = useStore()
  // Give changed settings the first places on entry. Flipping a switch
  // must not move it out from under the pointer or keyboard focus.
  const [changed] = useState(() => new Set(folders.filter(({ id }) => store.pref(`finding.folder.${String(id)}`) === false).map(({ id }) => id)))
  const rank = (folder: DocsPlace) => changed.has(folder.id) ? 0 : folder.agents ? 1 : 2
  const ordered = [...folders].sort((a, b) => rank(a) - rank(b))
  return <LongList label="Folders" rows={ordered}>{(shown) => shown.map(({ id, name }) => <div key={id} data-key={id}><Folder id={id} name={name} /></div>)}</LongList>
}

function Folder({ id, name }: { id: number; name: string }) {
  const [on, set] = usePref<boolean>(`finding.folder.${String(id)}`, true)
  return (
    <Setting name={name} hint="Agents can only find notes in a folder you’ve shared with them.">
      <Switch label={`Search in ${name}`} isSelected={on} onChange={set} />
    </Setting>
  )
}

function useModels() {
  return useAnswer({ window: { chats: 'mac_models' } }, { parts: ['chats'] })
}

function Chosen({ engine }: { engine: number }) {
  const { answer } = useModels()
  const model = answer?.models.find(({ id, is_away }) => engine === id && !is_away)
  return <><p>{model ? <Words>{`${model.name} · ${model.line}`}</Words> : 'Check the model in More options.'}</p><p>{warning}</p></>
}

function Engine({ engine, name, choose, off }: { engine: number | null; name: string | undefined; choose: (id: number | null) => void; off: string | undefined }) {
  const { answer, problem } = useModels()
  const models = answer?.models.filter((m) => !m.is_away) ?? []
  return (
    <Setting name="Who reads the texts">
      <p className="prefs-hint">To use a program you already have, add {name ?? 'the search model'} to it and start it on this Mac. Choose it here to let it read your texts and searches.</p>
      <p className="prefs-hint">{warning}</p>
      <Picker search={models.length >= 12 ? 'Find a model' : undefined} label="Search model" none="Choose a model" look="field" size="medium" off={off} value={engine ?? 0}
        choices={[{ id: 0, name: 'The two downloads' }, ...models.map((m) => ({ id: m.id, name: `${m.name} · ${m.line}` }))]}
        onChange={(id) => { choose(id === 0 ? null : id) }} />
      <Problem>{problem}</Problem>
    </Setting>
  )
}

function Options() {
  const [when, setWhen] = usePref<string>('finding.when', 'idle')
  const [map, setMap] = usePref<boolean>('finding.map', true)
  const [pages, setPages] = usePref<string>('finding.brief_pages', 'fit')
  const [passage, setPassage] = usePref<boolean>('finding.brief_text', false)
  return (
    <>
      <Setting name="Read new texts" hint="Until then, new texts are found by words only.">
        <Picker label="Read new texts" none="Choose when" look="field" size="medium" value={when} onChange={setWhen}
          choices={[{ id: 'idle', name: 'When the Mac isn’t busy' }, { id: 'power', name: 'Only on power' }, { id: 'manual', name: 'When I ask' }]} />
      </Setting>
      <Amount field="batch" name="Passages at once" usual={32} />
      <Amount field="memory_mb" name="Memory in MB" usual={1024} zero="As much as it takes" hint="Nonlinear checks its own model as it works and stops it if it uses more." />
      <Amount field="quiet_minutes" name="Quiet minutes before stopping" usual={2} zero="Keep running" />
      <Amount field="wait_ms" name="Wait for a question in milliseconds" usual={300} zero="As long as it takes" />
      <Amount field="words" name="Words in a passage" usual={300} hint="Changing this makes the model read the texts again." zero="All" />
      <Amount field="share" name="Share of words" usual={0.69} zero="Any match" fraction hint="A smaller share can bring more wrong answers." />
      <Amount field="bar" name="How close by meaning" usual={0.69633} zero="All" fraction hint="A lower number can bring more wrong answers." />
      <Amount field="depth" name="Hits from each list" usual={50} zero="All" about="The first results by words and by meaning are joined in one list." />
      <Amount field="offset" name="Add to each place" usual={60} zero="Nothing" about="A larger number gives more weight to results in both lists." />
      <Amount field="outside" name="Hits per outside author" usual={2} zero="All" hint="One person could fill an answer with their own words." />
      <Setting name="Map of the pages"><Switch label="Map of the pages" isSelected={map} onChange={setMap} /></Setting>
      <Amount field="map_bytes" name="Map size in bytes" usual={6144} zero="All" />
      <Setting name="Pages in a briefing" hint="Each page takes up space in the briefing.">
        <Segments label="Pages in a briefing" value={pages} onChange={setPages}
          choices={[{ id: 'fit', name: 'Those that fit' }, { id: 'linked', name: 'Only linked' }, { id: 'none', name: 'None' }]} />
      </Setting>
      <Amount field="brief_count" name="Pages at most" usual={5} zero="All" />
      <Setting name="Include the passage"><Switch label="Include the passage" isSelected={passage} onChange={setPassage} /></Setting>
      <Amount field="agent_hits" name="Hits for an agent" usual={20} zero="All" />
    </>
  )
}

function Amount({ field, name, usual, zero, fraction, hint, about }: {
  field: string; name: string; usual: number; zero?: string; fraction?: boolean; hint?: string; about?: string
}) {
  const off = use(AllOff)
  const input = useRef<HTMLInputElement>(null)
  const key = `finding.${field}`
  const [value, set] = usePref<number>(key, usual)
  const { drafts, write, putAway, throwAway } = useDrafts('owner')
  const shown = inNumbers(value)
  const text = drafts[key]?.text ?? shown
  const read = readNumber(text)
  const error = 'wrong' in read ? read.wrong : fraction ? (read.value < 0 || read.value > 1 ? 'Write a number from 0 to 1.' : undefined)
    : !Number.isSafeInteger(read.value) || read.value < (zero ? 0 : 1) ? `Write a whole number of at least ${zero ? '0' : '1'}.` : undefined
  const save = () => {
    if (off !== undefined || error || !drafts[key] || !('value' in read)) return
    if (read.value !== value) set(read.value)
    putAway(key, text, inNumbers(read.value))
  }
  return (
    <Setting name={name} hint={hint} about={about && <About what={`What “${name}” means`}>{about}</About>}>
      <div className="finding-amount">
        <Field inputRef={input} off={off} label={name} hideLabel look="medium" width={114} value={text} error={error}
          onChange={(v) => { write(key, v, shown) }} onBlur={save}
          onKeyDown={(event) => {
            const plain = !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey
            if (off === undefined && plain && event.key === 'Enter') save()
            else if (offToWrite(off) === undefined && plain && event.key === 'Escape' && drafts[key]) throwAway(key)
            else event.continuePropagation()
          }} />
        {zero && <Button look="text" onPress={() => { throwAway(key); set(0) }}>{zero}</Button>}
        {value !== usual && <Action returnTo={() => input.current} look="quiet" onPress={() => { throwAway(key); set(usual) }}>Use {inNumbers(usual)}</Action>}
      </div>
    </Setting>
  )
}
