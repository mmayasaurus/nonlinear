import { useRef, useState, type ComponentProps } from 'react'
import { FileTrigger } from 'react-aria-components/FileTrigger'
import { Icon } from '../../icons/icon.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { LongList } from '../../parts/long-list.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuRule } from '../../parts/menu.tsx'
import { number } from '../../parts/number.ts'
import { Segments } from '../../parts/segments.tsx'
import type { ProjectLook } from '../../wire/ProjectLook.ts'
import { Problem, useSending } from '../panes/sending.tsx'
import { cssOf, pictureOfHtml } from './frames.ts'
import { allowed } from './hand.ts'
import { beginning } from './palette.ts'
import { chosen, editValue, entries, groups, inDark, kinds, projectLook, review, token, type Choice, type Entry, type Group } from './look-values.ts'
import { checkedParts, designOf, readFiles, type ReadStyles } from './read-look.ts'
import { beginningOf } from './said.ts'

function readLook(text: string | undefined): ProjectLook | null {
  if (!text) return null
  try {
    return JSON.parse(text) as ProjectLook | null
  } catch {
    return null
  }
}

/** A rule can hold a whole font, and its beginning says which one it is. */
const LONGEST = 300
const shortened = (text: string) => (text.length > LONGEST ? `${beginningOf(text, LONGEST)}… (${number(text.length)} characters)` : text)

export function LeftOut({ items }: { items: readonly string[] }) {
  if (!items.length) return null
  const rows = items.map((text, id) => ({ id, text }))
  return (
    <details className="canvas-look-left">
      <summary>{`Skipped or changed (${String(items.length)})`}</summary>
      <LongList label="Skipped or changed" rows={rows}>{(shown) => shown.map(({ id, text }) => <p key={id} data-key={id}><Words>{shortened(text)}</Words></p>)}</LongList>
    </details>
  )
}

function Sample({ one, dark }: { one: Entry; dark: boolean }) {
  const value = inDark(one, dark)
  if (one.kind === 'logos' && allowed({ picture: value })) return <img className="canvas-look-logo" alt="" src={value} />
  if (one.kind === 'parts') return <Icon name="mock" size={20} color="mut" />
  if (one.kind === 'colors') return <span className="canvas-swatch" style={value.startsWith('#') && allowed({ text_color: value }) ? { backgroundColor: value } : undefined} />
  if (one.kind === 'fonts' || one.kind === 'sizes') return <span aria-hidden="true" style={one.kind === 'fonts' ? { fontFamily: value } : { fontSize: `clamp(10px, ${value}, 20px)` }}>Aa</span>
  return <span className="canvas-look-example" data-kind={one.kind} style={
    one.kind === 'shadows' ? { boxShadow: value } : one.kind === 'corners' ? { borderRadius: value } : { width: `min(34px, ${value})` }
  } />
}

const sourceOf = (one: Entry, dark: boolean) => dark ? one.dark_source : one.source
const source = (one: Entry, dark: boolean) => sourceOf(one, dark)?.join(' · ') ?? 'Entered manually'
const describe = (one: Entry, value: string) => one.kind === 'logos' ? 'Logo' : value

function Conflicts({ choices, picks, onPick }: { choices: Choice[]; picks: ReadonlyMap<string, Entry>; onPick: (id: string, one: Entry) => void }) {
  return (
    <LongList label="Choose values" rows={choices}>{(shown) => shown.map(({ id, side, options }) => {
      const said = (one: Entry) => side === 'kind' ? groups[one.kind].title + ' · ' + describe(one, one.value) : side === 'usage' ? one.usage ?? '' : describe(one, one[side] ?? '')
      return <fieldset key={id} data-key={id}>
        <legend><Words>{`${options[0]?.name ?? ''} · ${side === 'value' ? 'Light' : side === 'dark' ? 'Dark' : side === 'kind' ? 'Type' : 'When to use it'}`}</Words></legend>
        <LongList label="Values" rows={options.map((one, id) => ({ one, id }))}>{(values) => <div className="canvas-look-options">
          {values.map(({ one, id: index }) => (
            <div key={index} data-key={index}>
              <Sample one={one} dark={side === 'dark'} />
              <strong><Words>{said(one)}</Words></strong>
              <span><Words>{source(one, side === 'dark')}</Words></span>
              <Button size="small" label={`${picks.get(id) === one ? 'Selected' : 'Use this value'}: ${said(one)}, ${source(one, side === 'dark')}`} aria-pressed={picks.get(id) === one} look={picks.get(id) === one ? 'primary' : 'secondary'} onPress={() => { onPick(id, one) }}>{picks.get(id) === one ? 'Selected' : 'Use this value'}</Button>
            </div>
          ))}
        </div>}</LongList>
      </fieldset>
    })}</LongList>
  )
}

type Staged = ReturnType<typeof review> & { before: string; picks: Map<string, Entry> }

export function LookDialog({ look, project, drafting, onSave, onClose, returnTo, isSending, problem, off, read, onExport }: {
  look: ProjectLook | null
  project: string
  drafting: Drafting
  onSave: (to: ProjectLook | null, from: ProjectLook | null) => void
  isSending: boolean
  problem: string | undefined
  off: string | undefined
  read: ReadStyles
  onExport: (text: string) => Promise<unknown>
} & Pick<ComponentProps<typeof Dialog>, 'onClose' | 'returnTo'>) {
  const draft = drafting.drafts['look']
  const written = readLook(draft?.text)
  const now = written ?? look ?? beginning
  const saved = JSON.stringify(look)
  // What an import is compared with. Another window can save a look meanwhile, or write on in this draft.
  const basis = JSON.stringify([saved, draft?.text ?? null])
  const write = (to: ProjectLook) => { drafting.write('look', JSON.stringify(to), saved, 'choice') }
  const rows = entries(now)
  const [mode, setMode] = useState<'light' | 'dark'>('light')
  const dark = mode === 'dark'
  const [open, setOpen] = useState<number | null>(null)
  const [sources, setSources] = useState(false)
  const [left, setLeft] = useState<string[]>([])
  const [staged, setStaged] = useState<Staged | null>(null)
  const [picture, setPicture] = useState<{ html: string; address: string; dark: boolean; styles: string } | null>(null)
  const { send, stateOf } = useSending()
  const task = stateOf('file')
  const busy = isSending || task.isSending
  const isBehind = written !== null && !isSending && draft?.from !== saved && draft?.text !== saved
  const list = useNextLine()
  const picker = useRef<HTMLInputElement>(null)
  const picking = useRef<'styles' | 'colors' | 'logo'>('styles')
  const choose = (as: typeof picking.current, accept: string) => {
    picking.current = as
    const input = picker.current
    if (input) {
      input.accept = accept
      input.value = ''
      input.click()
    }
  }
  const importFiles = (files: File[]) => {
    if (!files.length) return
    const as = picking.current
    send('file', async () => {
      if (written && (rows.some((one) => !one.name.trim() || !one.value.trim()) || new Set(rows.map(token)).size !== rows.length)) {
        throw new Error('Before importing, fill in any missing names or values and rename duplicate styles.')
      }
      const incoming = await readFiles(files, read, as, dark)
      const result = review(look || written ? rows : [], incoming)
      setLeft(result.left)
      if (!incoming.rows.length || !result.rows.length) throw new Error('Nothing was imported. See “Skipped or changed” for details.')
      setStaged({ ...result, before: basis, picks: new Map() })
      setSources(false)
      setOpen(null)
    })
  }
  const add = (kind: Group) => {
    const next = projectLook([...rows, { kind, name: '', value: '' }])
    setSources(false)
    setOpen(entries(next).findLastIndex((one) => one.kind === kind))
    setMode('light')
    write(next)
  }
  const save = (exporting: boolean) => {
    send('file', async () => {
      const result = await checkedParts(rows, read)
      const clean = projectLook(result.rows)
      if (result.left.length) {
        setLeft(result.left)
        setStaged({ ...result, choices: [], before: basis, picks: new Map() })
        return
      }
      if (exporting) {
        await read('', null, clean)
        await onExport(designOf(clean))
      } else onSave(rows.length ? clean : null, draft ? readLook(draft.from) : look)
    })
  }
  const cancel = () => { if (staged) setStaged(null); else onClose() }
  const preview = staged ? chosen(staged, staged.picks) : rows
  const examples = () => projectLook(preview.filter((one) => one.kind !== 'parts'))
  const current = preview.map((one, id) => ({ id, one }))
  const stale = staged && staged.before !== basis
  const active = new Set(preview.map((one) => one.kind + '/' + token(one)))
  const choices = staged?.choices.filter(({ side, options }) => side === 'kind' || options.some((one) => active.has(one.kind + '/' + token(one)))) ?? []
  const remaining = choices.filter(({ id }) => !staged?.picks.has(id)).length
  return (
    <Dialog
      title="Project look"
      isOpen width={608} stays={!!written || busy || !!staged}
      onClose={() => { if (!busy) cancel() }}
      {...(returnTo && { returnTo })}
      note={written && !staged && <Button look="text" isDisabled={busy} onPress={() => { drafting.throwAway('look'); setLeft([]); setOpen(null) }}>Discard changes</Button>}
      actions={<>
        <Button isDisabled={busy} onPress={cancel}>Cancel</Button>
        {staged ? <Button look="primary" isDisabled={!!stale || remaining > 0} off={off} onPress={() => { write(projectLook(preview)); setStaged(null) }}>Use these styles</Button> :
          <Button label="Save styles" look="primary" isPending={busy} isDisabled={(look !== null && written === null) || isBehind} off={off} onPress={() => { save(false) }}>Save</Button>}
      </>}
    >
      <div className="canvas-form canvas-look" ref={list} inert={busy}>
        {isBehind && !staged && (
          <div role="alert" className="canvas-look-behind">
            <p>These styles were changed in another window.</p>
            <Button size="small" onPress={() => { drafting.throwAway('look'); setOpen(null) }}>Keep current</Button>
            <Button size="small" onPress={() => { drafting.throwAway('look'); write(now) }}>Keep mine</Button>
          </div>
        )}
        <div className="canvas-look-top">
          <Segments label="Mode" size="medium" choices={[{ id: 'light', name: 'Light' }, { id: 'dark', name: 'Dark' }]} value={mode} onChange={setMode} />
          {!staged && <>
            <FileTrigger ref={picker} allowsMultiple onSelect={(files) => { importFiles([...(files ?? [])]) }} />
            <Button off={off} isDisabled={isBehind} onPress={() => { choose('styles', '.css') }}>Import CSS…</Button>
            <Menu label="More styles" width={238} button={<Button>More <Icon name="chevron" size={12} /></Button>}>
              <MenuItem off={off} isDisabled={isBehind} onAction={() => { choose('styles', '.md') }}>Import DESIGN.md…</MenuItem>
              <MenuItem off={off} isDisabled={isBehind} onAction={() => { choose('colors', '.png,.jpg,.jpeg,.gif,.webp') }}>Import colors from a picture…</MenuItem>
              <MenuItem off={off} isDisabled={isBehind} onAction={() => { choose('logo', '.png,.jpg,.jpeg,.gif,.webp') }}>Choose a logo…</MenuItem>
              <MenuItem off={off} onAction={() => { save(true) }}>Save DESIGN.md…</MenuItem>
              <MenuRule />
              {kinds.filter((kind) => kind !== 'logos').map((kind) => <MenuItem key={kind} off={off} onAction={() => { add(kind) }}>{`Add ${kind === 'parts' ? 'an HTML part' : 'a ' + groups[kind].one}`}</MenuItem>)}
            </Menu>
          </>}
        </div>
        {stale && <p role="alert">The project’s styles changed. Cancel the preview and choose the files again.</p>}
        {!!staged && <p role="status">{remaining ? remaining === 1 ? 'Choose a value for 1 more conflict.' : `Choose values for ${String(remaining)} more conflicts.` : 'Review the styles before adding them to your draft.'}</p>}
        <LeftOut items={left} />
        {staged && choices.length > 0 && <Conflicts choices={choices} picks={staged.picks} onPick={(id, one) => { setStaged({ ...staged, picks: new Map(staged.picks).set(id, one) }) }} />}
        <div className="canvas-look-card">
          <LongList label="Project look" rows={current} first={10} chosen={({ id }) => open === id}>{(shown) => shown.map(({ id, one }) => {
            const { kind, name } = one
            const group = groups[kind]
            const value = dark ? one.dark ?? '' : one.value
            const shownValue = kind === 'parts' ? one.usage || 'HTML part' : describe(one, value)
            const expanded = open === id || sources
            const replace = (to: Entry) => { write(projectLook(rows.map((row, i) => i === id ? to : row))) }
            const from = sourceOf(one, dark)
            return (
              <div key={id} data-key={id} className="canvas-look-entry">
                <div className="canvas-look-line">
                  <Sample {...{ one, dark }} />
                  {staged ? <strong><Words>{name}</Words></strong> : <Field label={`Name of ${group.one} ${String(id + 1)}`} hideLabel look="bare" placeholder={group.one} value={name} onChange={(name) => { replace({ ...one, name }) }} off={off} />}
                  {staged || kind === 'logos' || kind === 'parts' ? <span><Words>{value ? shownValue : 'No dark value'}</Words></span> :
                    <Field label={`${name || group.one} in ${mode} mode`} hideLabel look="bare" placeholder={dark ? 'No dark value' : group.one} value={value} onChange={(v) => { replace(editValue(one, dark, v)) }} off={off} />}
                  <Button look="quiet" size="small" label={`Details for ${name || group.one}`} aria-expanded={expanded} onPress={() => { setSources(false); setOpen(expanded ? null : id) }}>
                    <span><Words>{dark && !value ? 'Same as light mode' : from?.[0] ?? 'Entered manually'}</Words></span><Icon name="chevron" size={12} />
                  </Button>
                  {!staged && <IconButton icon="close" size={26} iconSize={12} label={`Remove ${name || 'this ' + group.one}`} off={off} onPress={() => { write(projectLook(rows.filter((_, i) => i !== id))); setOpen(null) }} />}
                </div>
                {expanded && <div className="canvas-look-details">
                  <p><Words>{`${group.title} · ${kind === 'parts' ? name : '--' + token(one)}`}</Words></p>
                  <p><Words>{`Light · ${source(one, false)}`}</Words></p>
                  <p><Words>{one.dark ? `Dark · ${source(one, true)}` : 'No dark value set. Using the light value.'}</Words></p>
                  {kind === 'parts' && <>
                    {staged ? <p><Words>{value}</Words></p> : <Field label={`HTML for ${name}`} lines={3} look="medium" value={value} onChange={(v) => { replace(editValue(one, dark, v)) }} off={off} />}
                    <Button size="small" isDisabled={!value} onPress={() => { send('file', async () => {
                      const styles = examples()
                      const { html, left_out: removed } = await read('', value, styles)
                      if (removed.length) setLeft(removed)
                      if (html) setPicture({ html: value, address: await pictureOfHtml(html, cssOf(styles, dark), dark, 360, 100, new AbortController().signal), dark, styles: JSON.stringify(styles) })
                    }) }}>Preview part</Button>
                    {picture && picture.html === value && picture.dark === dark && picture.styles === JSON.stringify(examples()) && <img src={picture.address} alt="Preview of the HTML part" />}
                  </>}
                  {staged ? <p><Words>{one.usage ?? ''}</Words></p> : <Field label="When to use it" look="medium" value={one.usage ?? ''} onChange={(usage) => { replace({ ...one, usage }) }} off={off} />}
                </div>}
              </div>
            )
          })}</LongList>
        </div>
        <div className="canvas-look-top">
          <span><Words>{`From ${project}`}</Words></span>
          <Button look="text" aria-expanded={sources} onPress={() => { setSources(!sources); setOpen(null) }}>{sources ? 'Hide sources' : 'Show sources'}</Button>
        </div>
        {sources && <p className="canvas-form-says">You can import CSS variables from <code>:root</code>, light and dark themes, or a <code>prefers-color-scheme</code> media query. To export these styles, choose More → Save DESIGN.md…</p>}
        {preview.some((one) => one.kind === 'colors' && !one.dark) && <p className="canvas-form-says">Dark mode uses the light value for colors without a dark value.</p>}
        <Problem>{task.problem ?? problem}</Problem>
      </div>
    </Dialog>
  )
}
