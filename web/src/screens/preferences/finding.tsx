import { use, useRef, useState, type ComponentProps } from 'react'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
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
import { More, Section, Setting } from '../settings/section.tsx'
import { foldedIn } from '../settings/table.ts'
import { PreferencesColumn, PreferencesHead, type Saving, type Written } from './head.tsx'
import './finding.css'

const status = { window: 'finding' } as const
const warning = 'This program runs on your Mac. Nonlinear can’t tell whether it sends your text or searches elsewhere.'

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
  const { answer: folders, problem: noFolders } = useAnswer('folders', { parts: ['pages', 'trash', 'projects'] })
  const [enabled, enable] = usePref<boolean>('finding.enabled', true)
  const [when] = usePref<string>('finding.when', 'idle')
  const [meaning, setMeaning] = usePref<boolean>('finding.meaning', false)
  const [memory] = usePref<number>('finding.memory_mb', 1024)
  const [outside] = usePref<number>('finding.outside', 2)
  const [engine, choose] = usePref<number | null>('finding.engine', null, (v): v is number | null => v === null || typeof v === 'number')
  const change = (action: FindingAction) => {
    send('finding', () => store.call({ window: { change_finding: action } }).then(() => undefined), () => { askAgain(store, status) })
  }
  const active = enabled && meaning && (answer?.installed || engine !== null)
  const progress = answer?.progress
  const main = answer?.files[0]
  const writing = Object.keys(drafts).some((key) => key.startsWith('finding.'))
  return (
    <div className="prefs finding" aria-busy={(answer === undefined && problem === undefined) || (folders === undefined && noFolders === undefined) || undefined}>
      {(answer?.getting || (active && !answer?.trouble && progress?.reading)) && <WhileBusy />}
      <PreferencesHead on="search" saving={sending.isSending ? 'saving' : sending.problem ? 'failed' : saving}
        written={written ?? (writing ? { what: 'A number', wasRefused: false } : undefined)} />
      <PreferencesColumn label="Settings, Search" place="preferences-finding">
        <Section name="Search">
          <Setting id="finding.enabled" name="Search and briefings" hint="When this is off, you can still search by words. The page map and briefing suggestions are unavailable.">
            <Switch label="Search and briefings" isSelected={enabled} onChange={enable} off={answer?.getting ? 'Stop the download first.' : off}>{' '}</Switch>
          </Setting>
        </Section>
        <Problem>{problem ?? sending.problem}</Problem>
        {answer && (
          <Section
            ref={model}
            name="Search by meaning"
            setting="find-by-meaning"
            note="Find results with a similar meaning, even when the words differ."
            {...(active && { end: <Action returnTo={returnTo} look="text" off={off} onPress={() => { change('make_anew') }}>Read all texts again</Action> })}
          >
            {(answer.installed || engine !== null) && (
              <Setting name="Search by meaning" {...(engine === null && { hint: 'The search runs on this Mac. Your words stay here.' })}>
                <Switch label="Search by meaning" isSelected={active} onChange={setMeaning} off={!enabled ? 'Turn on Search and briefings first.' : off}>{' '}</Switch>
              </Setting>
            )}
            <Engine name={main?.name} engine={engine} choose={choose} off={answer.getting ? 'Stop the download first.' : off} />
            {engine === null && (!answer.installed || answer.getting || answer.trouble || sending.problem) && (
              <Setting name="Search files" hint={`${answer.installed ? '' : 'Until both files download, search matches words only. '}The search runs on this Mac. Your words stay here.`} wide>
                <ul>
                  {answer.files.map((file) => (
                    <li key={file.name} className="finding-row">
                      <span><strong>{file.name}</strong> · {file.source} · {file.license}</span>
                      <span>{file.size}</span>
                    </li>
                  ))}
                </ul>
                <div className="finding-row">
                  {answer.getting && <p role="status">Downloading both files…</p>}
                  <Action key="download" returnTo={returnTo} look={answer.getting ? 'quiet' : 'primary'}
                    off={off ?? (answer.getting ? undefined : !enabled ? 'Turn on Search and briefings first.' : !answer.supported ? 'Use the Mac app on Apple silicon with your usual data.' : undefined)}
                    onPress={() => { change(answer.getting ? 'stop' : 'get_ready') }}>
                    {answer.getting ? 'Stop' : `${answer.installed ? 'Repair downloads' : 'Download search files'} · ${answer.files.map((f) => f.size).join(' + ')}`}
                  </Action>
                </div>
                <Problem>{answer.trouble ?? undefined}</Problem>
              </Setting>
            )}
            {active && (
              <Setting name="Texts" hint={<span role="status">{progress ? progressOf(progress) : 'Search matches words only until the model responds.'}{progress && progress.failed > 0 && ` ${failures(progress.failed)}`}</span>}>
                {(when === 'manual' || answer.trouble) && (
                  <Action returnTo={returnTo} off={off} onPress={() => { change('read_new') }}>{answer.trouble ? 'Try again' : 'Read new texts'}</Action>
                )}
              </Setting>
            )}
            {/* A model of the owner's that isn't running, for example. With our own files it stands beside their download. */}
            {active && engine !== null && <Problem>{answer.trouble ?? undefined}</Problem>}
            {answer.installed && (
              <Setting name="Downloaded files" hint={answer.files.map(({ name, size }) => `${name} · ${size}`).join(', ')}>
                <Action returnTo={returnTo} off={off} onPress={() => { change('remove_downloads') }}>Remove both downloads</Action>
              </Setting>
            )}
          </Section>
        )}
        {folders && folders.length > 0 && (
          <Section name="Folders to search" setting="folders-to-search" note="Agents can only search folders you’ve shared with them.">
            <AllOff value={off}><Folders folders={folders} /></AllOff>
          </Section>
        )}
        <Section label="More options for search">
          {/* Two of the limits protect something. */}
          <More isBegun={writing} stays={memory === 0 ? 'More options stays open while the memory limit is off.' : outside === 0 ? 'More options stays open while the limit per outside author is off.' : undefined}
            count={OPTIONS.length} about="Reading texts, matching results and results for agents" holds={OPTIONS}>
            <AllOff value={off}><Options /></AllOff>
          </More>
        </Section>
      </PreferencesColumn>
    </div>
  )
}

const OPTIONS = foldedIn('search', 'Reading texts', 'Matching results', 'For agents')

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
    <Setting name={name}>
      <Switch label={`Search in ${name}`} isSelected={on} onChange={set}>{' '}</Switch>
    </Setting>
  )
}

function useModels() {
  return useAnswer({ window: { chats: 'mac_models' } }, { parts: ['chats'] })
}

function Engine({ engine, name, choose, off }: { engine: number | null; name: string | undefined; choose: (id: number | null) => void; off: string | undefined }) {
  const { answer, problem } = useModels()
  const models = answer?.models.filter((m) => !m.is_away) ?? []
  const isGone = engine !== null && answer !== undefined && !models.some(({ id }) => id === engine)
  // The choice lets a program read every text, so it is always in sight, and so is what Nonlinear can’t see, also before somebody chooses.
  return (
    <Setting id="finding.engine" name="Search model" hint={engine === null
      ? `To use a program you already have, add ${name ?? 'the search model'} to it and start it on this Mac. Choosing the model gives the program access to your text and searches. Nonlinear can’t tell whether the program sends them elsewhere.`
      : `${isGone ? 'That model is no longer available. Choose another model. ' : ''}${warning}`}>
      <Picker search={models.length >= 12 ? 'Find a model' : undefined} label="Search model" none="Choose a model" look="plain" caret off={off} value={engine ?? 0}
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
      <h3 className="set-group">Reading texts</h3>
      <Setting id="finding.when" name="When to read new texts" hint="Until then, new texts are found by words only.">
        <Picker label="When to read new texts" none="Choose when" look="plain" caret value={when} onChange={setWhen}
          choices={[{ id: 'idle', name: 'When the Mac isn’t busy' }, { id: 'power', name: 'Only on power' }, { id: 'manual', name: 'When I ask' }]} />
      </Setting>
      <Amount field="batch" name="Passages to read at once" usual={32} />
      <Amount field="memory_mb" name="Memory limit (MB)" usual={1024} zero="No memory limit" hint="Nonlinear checks its own model as it works and stops it if it uses more." />
      <Amount field="quiet_minutes" name="Stop after inactivity (minutes)" usual={2} zero="Keep running" />
      <Amount field="wait_ms" name="Search model timeout (milliseconds)" usual={300} zero="No time limit" />
      <Amount field="words" name="Words per passage" usual={300} hint="Changing this makes the model read the texts again." zero="All" />
      <h3 className="set-group">Matching results</h3>
      <Amount field="share" name="Share of search words that must match" usual={0.69} zero="Any match" fraction hint="A lower value may return more irrelevant results." />
      <Amount field="bar" name="Minimum match by meaning" usual={0.69633} zero="All" fraction hint="A lower value may return more irrelevant results." />
      <Amount field="depth" name="Results to check from each list" usual={50} zero="All" about="Nonlinear combines the top results from word and meaning searches." />
      <Amount field="offset" name="Number added to each rank" usual={60} zero="Nothing" about="A larger number gives more weight to results in both lists." />
      <Amount field="outside" name="Maximum results per outside author" usual={2} zero="All" hint="This limit keeps one author from dominating the results." />
      <h3 className="set-group">For agents</h3>
      <Setting id="finding.map" name="Include the page map"><Switch label="Include the page map" isSelected={map} onChange={setMap}>{' '}</Switch></Setting>
      <Amount field="map_bytes" name="Page map size limit (bytes)" usual={6144} zero="All" />
      <Setting id="finding.brief_pages" name="Pages to include in a brief" hint="Each page takes up space in the brief.">
        <Segments label="Pages to include in a brief" value={pages} onChange={setPages}
          choices={[{ id: 'fit', name: 'Those that fit' }, { id: 'linked', name: 'Only linked' }, { id: 'none', name: 'None' }]} />
      </Setting>
      <Amount field="brief_count" name="Maximum pages per brief" usual={5} zero="All" />
      <Setting id="finding.brief_text" name="Include the matching passage"><Switch label="Include the matching passage" isSelected={passage} onChange={setPassage}>{' '}</Switch></Setting>
      <Amount field="agent_hits" name="Results per agent search" usual={20} zero="All" />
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
    <Setting id={key} name={name} hint={hint} about={about && <About what={`What “${name}” means`}>{about}</About>}>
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
