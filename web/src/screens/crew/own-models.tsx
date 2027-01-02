import { useRef, useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Field } from '../../parts/field.tsx'
import { Tick } from '../../parts/tick.tsx'
import { Picker } from '../../parts/picker.tsx'
import type { MacCatalog } from '../../wire/MacCatalog.ts'
import { Words } from '../../parts/long-words.tsx'
import { Refused } from '../../parts/refused.tsx'
import { mayHoldPasswords } from '../../parts/side-tabs/code-quote.ts'
import { Settings, SettingsLine } from '../../parts/settings.tsx'
import { useAnswer, useDrafts, useNotNow, usePref, useSend, useStore } from '../../store/hooks.tsx'
import type { EngineView } from '../../wire/EngineView.ts'
import type { MacModelView } from '../../wire/MacModelView.ts'
import type { MacPick } from '../../wire/MacPick.ts'
import type { Tuning } from '../../wire/Tuning.ts'
import { Goes } from '../chats/keeps-focus.tsx'
import { useNextPart } from '../chats/list.ts'
import { LongList } from '../../parts/long-list.tsx'
import { StartModel } from '../chats/big-start.tsx'
import { plainSetting, usualValue } from '../chats/words.ts'
import { MacModel } from '../chats/mac-model.tsx'
import { sizeInWords } from '../said/said.ts'
import { CrewScreen } from './head.tsx'

const engines = { window: { chats: 'mac_engines' } } as const
const models = { window: { chats: 'mac_models' } } as const
const by = { parts: ['chats'] as const }

export function OwnModels() {
  const list = useAnswer(engines, by)
  const rows = useAnswer(models, by)
  const store = useStore()
  const off = useNotNow()
  const [adding, setAdding] = useState(false)
  const [problem, setProblem] = useState<string>()
  const refresh = () => {
    setProblem(undefined)
    Promise.all([store.askAgain(engines), store.askAgain(models)]).catch(() => { setProblem('Couldn’t check the models. Try again.') })
  }
  const [active, setActive] = useState<number>()
  const priority = (row: MacModelView) => {
    if (row.id === active || (typeof row.state === 'object' && 'failed' in row.state)) return 0
    if (row.is_away) return 3
    if (row.loaded === undefined && list.answer?.some((one) => one.id === row.engine && !one.is_ours)) return 0
    return row.loaded === true || row.chats.length > 0 || typeof row.state === 'object' ? 1 : 2
  }
  const ordered = (rows.answer?.models ?? []).toSorted((a, b) => priority(a) - priority(b))

  const trigger = useRef<HTMLButtonElement>(null)
  const loading = (!list.answer && !list.problem) || (!rows.answer && !rows.problem)
  return <CrewScreen page="models" isLoading={loading} action={<Button compactIcon="plus" data-setting="add-model" ref={trigger} off={list.answer ? off : list.problem ?? 'Checking the programs…'} onPress={() => { setAdding(true) }}>Add a model</Button>}>
    <Settings label="On this Mac" place="models" intro="On this Mac, you choose what runs each model. Nonlinear downloads nothing." foot={<>
      <Refused what="Couldn’t show the models.">{list.problem ?? rows.problem ?? problem}</Refused>
      <Button onPress={() => {
        store.call({ window: { chats: 'mac_refresh' } }).then(refresh, () => { setProblem('Couldn’t check the models. Try again.') })
      }}>Look again</Button>
      <ModelLimit />
    </>}>
      {ordered.length > 0 && <li>
        <LongList label="Models" rows={ordered} keep={(row) => priority(row) === 0}>
          {(shown) => <ul>{shown.map((row) => <ModelLine key={row.id} active={() => { setActive(row.id) }} row={row} engine={list.answer?.find((one) => one.id === row.engine)} refresh={refresh} />)}</ul>}
        </LongList>
      </li>}
      {rows.answer?.models.length === 0 && <SettingsLine name="No models yet" state="Choose a model file and the program that runs it." />}
    </Settings>
    {adding && list.answer && <AddModel returnTo={() => trigger.current} list={list.answer} close={() => { setAdding(false) }} refresh={refresh} />}
  </CrewScreen>
}

function ModelLimit() {
  const [limit, setLimit] = usePref<number>('own.models_at_once', 1)
  const [open, show] = useState(false)
  const [text, edit] = useState<string>()
  const off = useNotNow()
  const field = useRef<HTMLDivElement>(null)
  const count = Number(text ?? limit)
  const valid = Number.isSafeInteger(count) && count > 0
  return <>
    <Button look="text" aria-expanded={open} onPress={() => { show(!open) }}>More options</Button>
    {open && <>
      <div ref={field}><Field label="Models at once" hint="When a new model needs room, Nonlinear stops the first one it started."
        value={text ?? String(limit)} onChange={edit} off={off} error={valid ? undefined : 'Enter a whole number of at least one.'} /></div>
      {valid && count !== limit && <Goes returnTo={() => field.current?.querySelector("input") ?? null}><Button off={off} onPress={() => { setLimit(count); edit(undefined) }}>Save</Button></Goes>}
    </>}
  </>
}

function AddModel({ list, close, refresh, returnTo }: { returnTo: () => HTMLButtonElement | null; list: EngineView[]; close: () => void; refresh: () => void }) {
  const [running, setRunning] = useState<RunningKind>()
  const register = useSend()
  const pick = useSend()
  const add = useSend()
  const off = useNotNow()
  const busy = register.isSaving || pick.isSaving || add.isSaving
  const choose = (kind: 'llama_cpp' | 'splash', what: MacPick) => {
    const ask = (engine: number) => {
      pick.send({ window: { chats: { mac_pick: { engine, what } } } }, (one) => {
        if (one) add.send({ window: { chats: { mac_add: { picked: one.picked } } } }, () => { refresh(); close() })
      })
    }
    const row = list.find((one) => one.kind === kind)
    if (row) ask(row.id)
    else if (kind === 'llama_cpp') register.send({ window: { chats: 'mac_llama' } }, (id) => { if (id !== undefined) ask(id) })
  }
  if (running) return <AlreadyRunning returnTo={returnTo} kind={running} back={() => { setRunning(undefined) }} close={close} refresh={refresh} />
  return <Dialog returnTo={returnTo} title="What shall run it?" sub="Choose a program on this Mac. Nonlinear downloads nothing." isOpen onClose={close} close="Cancel" width={640}>
    <ul className="settings-list">
      {(['splash', 'llama_cpp'] as const).map((kind) => {
        const row = list.find((one) => one.kind === kind)
        const llama = kind === 'llama_cpp'
        return <SettingsLine key={kind} name={llama ? 'llama.cpp' : 'Splash'} state={llama ? 'Choose a GGUF file for llama-server.' : 'Choose a model folder for Splash.'} action={
          <Button off={off} isPending={busy} onPress={() => { choose(kind, llama ? 'file' : 'folder') }}>{llama ? 'Choose model file…' : 'Choose folder…'}</Button>
        }>
          {!row?.is_there && <Button off={off} look="quiet" isPending={busy} onPress={() => { choose(kind, 'engine') }}>{llama ? 'Locate llama-server…' : 'Locate Splash…'}</Button>}
        </SettingsLine>
      })}
      {runningPrograms.map(({ id, name }) => <SettingsLine key={id} name={name} state="Open the program and turn on its server first." action={
        <Button off={off} onPress={() => { setRunning(id) }}>Choose {name}…</Button>
      } />)}
    </ul>
    <Refused what="Model not added.">{register.refused ?? pick.refused ?? add.refused}</Refused>
  </Dialog>
}

// An option that is named after a secret and has a value. `--served-model-name token` is none.
const credential = /(?:^|[-_\s"'])(?:api)?(?:key|password|passwd|secret|credentials?|token)[\s=:"']+[^\s-]|bearer\s+\S|:\/\/[^/\s]*@/i

/** Keep only startup fields offered by this model. A free line can contain a credential
    even though the program would refuse the option on Save. */
export function modelEdits(row: Pick<MacModelView, 'can_start'>, edits: unknown): Tuning {
  if (!edits || typeof edits !== 'object') return {}
  const kept: Tuning = {}
  const fields = new Map<string, unknown>(Object.entries(edits))
  for (const setting of row.can_start.map(plainSetting)) {
    const { name } = setting
    const value = fields.get(name)
    const unfinished = setting.kind === 'number' && typeof value === 'string'
    if (!unfinished && typeof value !== typeof usualValue(setting)) continue
    if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') continue
    if (/key|password|passwd|secret|credential|token/i.test(name)) continue
    if (typeof value === 'string' && (mayHoldPasswords('', value) || credential.test(value))) continue
    kept[name] = value
  }
  return kept
}

function ModelLine({ row, engine, refresh, active }: { active: () => void; row: MacModelView; engine: EngineView | undefined; refresh: () => void }) {
  const off = useNotNow()
  const change = useSend()
  const settings = useSend()
  const toggle = useRef<HTMLButtonElement>(null)
  const [start, setStart] = useState(false)
  const [tuning, setTuning] = useState<Tuning>()
  const writing = useDrafts('crew')
  const name = `model ${String(row.id)}`
  const draft = writing.drafts[name]
  const open = () => {
    active()
    try {
      setTuning(draft ? modelEdits(row, JSON.parse(draft.text)) : {})
    } catch {
      setTuning({})
    }
  }
  const close = () => {
    if (settings.isSaving) return
    settings.forget()
    setTuning(undefined)
  }
  const edit = (next: Tuning) => {
    setTuning(next)
    const kept = modelEdits(row, next)
    if (Object.keys(kept).length) writing.write(name, JSON.stringify(kept), row.name, 'choice')
    else if (draft) writing.throwAway(name)
  }
  const state = row.state
  const running = typeof state === 'object' && ('running' in state || 'starting' in state)
  const canUnload = row.runs === 'this_mac' && row.loaded && (engine?.kind === 'ollama' || engine?.kind === 'lm_studio')
  const other = row.loaded === undefined ? 'Check the program and model' : row.loaded ? 'Loaded' : 'Not known to be loaded'
  const summary = row.is_away ? 'Put away' : !engine ? 'Program status unknown' : !engine.is_ours ? other : state === 'not_running' ? 'Not running' : 'failed' in state ? state.failed.says : 'starting' in state ? 'Starting…' : 'Running'
  const away = () => {
    active()
    change.send({ window: { chats: { mac_change: { model: row.id, change: { away: !row.is_away } } } } }, refresh)
  }
  return <SettingsLine id={String(row.id)} name={row.name} beside={engine?.name} state={summary} action={
    row.is_away ? <Goes returnTo={() => toggle.current}><Button ref={toggle} off={off} onPress={away}>Bring back</Button></Goes> : canUnload ? <Goes returnTo={() => toggle.current}><Button off={off} isPending={change.isSaving} onPress={() => {
      active()
      change.send({ window: { chats: { mac_unload: { model: row.id } } } }, refresh)
    }}>Unload</Button></Goes> : engine?.is_ours && <Button off={off} isPending={change.isSaving} onPress={() => {
      active()
      if (running) change.send({ window: { chats: { mac_stop: { model: row.id } } } }, refresh)
      else setStart(true)
    }}>{running ? 'Stop' : 'Start'}</Button>
  }>
    <p><Words>{row.line}</Words></p>
    {row.context !== undefined && <p>{row.context} tokens in context. {engine?.kind === 'ollama' && row.context < 8000 && 'For longer chats, raise the context length in Ollama’s settings.'}</p>}
    {row.pictures && <p>Pictures</p>}
    {engine?.is_ours === false && !row.is_away && row.loaded === undefined && <p>Open the program and check its port. If it restarted, choose Add a model and reconnect it.</p>}
    {row.size === null ? <p>Its size isn’t known.</p> : <p>Files on disk take {sizeInWords(row.size)}. Memory use may differ.</p>}
    {!row.is_away && <>
      {row.can_start.length > 0 && <Button off={off} look="quiet" onPress={open}>{draft ? 'Continue editing' : 'More options'}</Button>}
      <Goes returnTo={() => toggle.current}><Button ref={toggle} off={off} look="quiet" onPress={away}>Put away</Button></Goes>
    </>}
    <Refused what="Couldn’t change this model.">{change.refused}</Refused>
    {start && <StartModel model={row.id} onClose={() => { setStart(false) }} onStarted={refresh} />}
    {tuning && <Dialog label="Model settings" width={860} isOpen close="Close" stays={Object.keys(tuning).length > 0} onClose={close}>
      <MacModel numbersOnly={engine?.kind === 'llama_cpp'} model={{ name: row.name, runningFor: running ? row.chats.length : null, groups: [{ title: 'At startup', settings: row.can_start }], values: row.start, wouldWait: [] }}
        changed={tuning} onChanged={edit} saving={settings} off={off} back="/crew/models"
        onBack={close}
        onReset={(usual) => {
          // Only what the saved settings have otherwise still waits to be saved.
          edit(Object.fromEntries(Object.entries(usual).filter(([key, value]) => key in row.start && row.start[key] !== value)))
        }}
        helper={engine?.kind === 'llama_cpp' && <>
          <ExtraFile row={row} refresh={refresh} picture />
          <ExtraFile row={row} refresh={refresh} />
        </>}
        onSave={(again) => {
          const sent = JSON.stringify(modelEdits(row, tuning))
          settings.send({ window: { chats: { mac_change: { model: row.id, change: { edit_start: tuning } } } } }, () => {
            writing.putAway(name, sent, row.name)
            setTuning(undefined)
            refresh()
            if (again) change.send({ window: { chats: { mac_stop: { model: row.id } } } }, () => { setStart(true) })
          })
        }} />
    </Dialog>}
  </SettingsLine>
}

function ExtraFile({ row, refresh, picture = false }: { row: MacModelView; refresh: () => void; picture?: boolean }) {
  const pick = useSend()
  const change = useSend()
  const off = useNotNow()
  const chooseButton = useRef<HTMLButtonElement>(null)
  const file = picture ? row.projector : row.quicker_by
  const choose = (picked: number | null) => {
    const setting = picture ? { projector: picked } : { quicker_by: picked }
    change.send({ window: { chats: { mac_change: { model: row.id, change: setting } } } }, refresh)
  }
  return <section>
    <h2>{picture ? 'Pictures' : 'Helper model'}</h2>
    <p>{picture ? 'Choose the matching GGUF projector so this model can read pictures.' : 'A smaller model can guess ahead so answers come faster.'} Your choice applies at the next start.</p>
    {file && <p><Words>{file}</Words></p>}
    <Button ref={chooseButton} off={off} isPending={pick.isSaving || change.isSaving} onPress={() => {
      pick.send({ window: { chats: { mac_pick: { engine: row.engine, what: 'file' } } } }, (picked) => {
        if (picked) choose(picked.picked)
      })
    }}>{picture ? 'Choose projector file…' : 'Choose helper file…'}</Button>
    {file && <Goes returnTo={() => chooseButton.current}><Button off={off} onPress={() => { choose(null) }}>{picture ? 'Stop using this projector' : 'Stop using this helper'}</Button></Goes>}
    <Refused what="Couldn’t change the file.">{pick.refused ?? change.refused}</Refused>
  </section>
}

const runningPrograms = [
  { id: 'ollama', name: 'Ollama', address: '127.0.0.1:11434' },
  { id: 'lm_studio', name: 'LM Studio', address: '127.0.0.1:1234' },
  { id: 'address', name: 'another program', address: '' },
] as const
type RunningKind = typeof runningPrograms[number]['id']

function AlreadyRunning({ kind, back, close, refresh, returnTo }: { returnTo: () => HTMLButtonElement | null; kind: RunningKind; back: () => void; close: () => void; refresh: () => void }) {
  const program = runningPrograms.find((one) => one.id === kind)
  const off = useNotNow()
  const scan = useSend()
  const add = useSend()
  const [address, setAddress] = useState<string>(program?.address ?? '')
  const [where, setWhere] = useState('unknown')
  const [catalog, setCatalog] = useState<MacCatalog>()
  const [options, showOptions] = useState(false)
  const [withKey, setWithKey] = useState(false)
  const [manual, setManual] = useState(false)
  const [name, setName] = useState('')
  const here = kind === 'ollama' || where === 'here'
  const [search, setSearch] = useState('')
  const store = useStore()
  const matches = (catalog?.models ?? []).filter((one) => one.name.toLowerCase().includes(search.trim().toLowerCase()))

  const first = catalog?.models[0]?.picked
  const from = catalog?.models.length ?? 0
  const total = catalog?.total ?? 0
  const pageError = useNextPart(first, from, total,
    (id) => store.call({ window: { chats: { mac_discover: { kind, address, local: here, with_key: withKey, more: [id, from] } } } }),
    (part) => {
      setCatalog((current) => current && current.models[0]?.picked === first && current.models.length === from
        ? { ...current, models: current.models.concat(part.models) } : current)
    },
  )
  const dismiss = useSend()
  const discard = () => {
    const first = catalog?.models[0]
    if (first) dismiss.send({ window: { chats: { mac_dismiss: { picked: first.picked } } } })
    setSearch('')
    setCatalog(undefined)
  }
  return <Dialog returnTo={returnTo} title={program?.name ?? 'Another program'} sub="Nonlinear can’t control where this program sends your words." isOpen stays={scan.isSaving || add.isSaving} onClose={() => { if (!scan.isSaving && !add.isSaving) { discard(); close() } }} width={640} actions={<>
    <Button isDisabled={scan.isSaving || add.isSaving} onPress={() => { discard(); back() }}>Back</Button>
    <Button look="primary" isPending={scan.isSaving} off={manual && !name.trim() ? 'Enter the model’s name first.' : off} onPress={() => {
      discard()
      scan.send({ window: { chats: { mac_discover: { kind, address, local: here, with_key: withKey, ...(manual && { model: name }) } } } }, setCatalog)
    }}>{manual ? 'Check program' : 'Look at models'}</Button>
  </>}>
    <Field label="Local address and port" value={address} onChange={(text) => { setAddress(text); discard() }} autoComplete="off" isDisabled={scan.isSaving} />
    {kind !== 'ollama' && <Picker label="Where do its models run?" showLabel none="Choose…" look="field" choices={[
      { id: 'here', name: 'Only on this Mac' },
      { id: 'also', name: 'Also on my other computers' },
      { id: 'unknown', name: 'I don’t know' },
    ]} value={where} isDisabled={scan.isSaving} onChange={(value) => { setWhere(value); discard() }} />}
    {kind !== 'ollama' && <>
      <Button look="text" aria-expanded={options} isDisabled={scan.isSaving} onPress={() => { showOptions(!options) }}>More options</Button>
      {(options || withKey) && <Tick label="Ask me for this program’s key" isSelected={withKey} isDisabled={scan.isSaving} onChange={(on) => { setWithKey(on); discard() }} />}
      {kind === 'address' && (options || manual) && <Tick label="Enter a model name" isSelected={manual} isDisabled={scan.isSaving} onChange={(on) => { setManual(on); discard(); scan.forget() }} />}
      {manual && <Field label="Model name" hint="For a program without a model list. Enter the exact name of an installed model." value={name}
        onChange={(value) => { setName(value); discard() }} autoComplete="off" isDisabled={scan.isSaving} />}
    </>}
    <Refused what="Couldn’t list the models.">{scan.refused}</Refused>
    {catalog && <>
      {catalog.exposed && <p>Other computers may be able to reach this program. Check its network settings.</p>}
      {catalog.web_access && <p>This program allows requests from unknown web pages. Check its CORS settings.</p>}
      {catalog.hidden > 0 && <p>Models in Ollama’s cloud aren’t shown ({catalog.hidden}).</p>}
      {total > 12 && <Field label="Find a model" value={search} onChange={setSearch} />}
      <Refused what="Couldn’t finish the list. Choose Look at models again.">{pageError}</Refused>
      {from < total && <p role="status">{from} of {total} models loaded.</p>}
      {catalog.models.length === 0 && <p>No local models were found.</p>}
      <LongList key={search} label="Available models" rows={matches} keep={(one) => one.reconnect}>
        {(shown) => <ul className="settings-list model-choices">
        {shown.map((one) => <SettingsLine key={one.picked} id={String(one.picked)} name={one.name} state={[one.loaded ? 'Loaded' : 'Not known to be loaded', one.size === null ? 'Its size isn’t known' : sizeInWords(one.size), one.context === null ? '' : String(one.context) + ' tokens', one.pictures ? 'Pictures' : ''].filter(Boolean).join(' · ')} action={
          <Button off={off} isPending={add.isSaving} onPress={() => {
            add.send({ window: { chats: { mac_add: { picked: one.picked } } } }, () => { refresh(); close() })
          }}>{one.reconnect ? 'Reconnect' : 'Add'}</Button>
        }>
          {one.reconnect && <p>Use this program for existing chats with this model.</p>}
          {kind === 'ollama' && one.context !== null && one.context < 8000 && <p>For longer chats, raise the context length in Ollama’s settings.</p>}
        </SettingsLine>)}
        </ul>}
      </LongList>
    </>}
    <Refused what="Model not added.">{add.refused}</Refused>
  </Dialog>
}
