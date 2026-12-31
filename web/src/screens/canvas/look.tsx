import type { ComponentProps } from 'react'
import { Button, IconButton } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { useNextLine } from '../../parts/lines.ts'
import type { ProjectLook } from '../../wire/ProjectLook.ts'
import { Problem } from '../panes/sending.tsx'
import { beginning, EXAMPLE, EXAMPLE_DARK } from './palette.ts'

// The look of a project: colors, fonts, sizes and corners, each with a name. Screens use them by name, so a
// change here reaches every screen at once.

const lists = [
  { id: 'fonts', name: 'Fonts', by: 'font', one: 'font', usual: 'Inter, sans-serif' },
  { id: 'sizes', name: 'Text sizes', by: 'size', one: 'size', usual: '16px' },
  { id: 'corners', name: 'Corners', by: 'corner', one: 'corner', usual: '12px' },
] as const

const isColor = (color: string) => /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(color)
const Swatch = ({ color }: { color: string }) => <span className="canvas-swatch" style={isColor(color) ? { background: color } : undefined} />

function readLook(text: string | undefined): ProjectLook | null {
  if (text === undefined || text === '') return null
  try {
    return JSON.parse(text) as ProjectLook
  } catch {
    return null
  }
}

export function LookDialog({ look, project, drafting, onSave, onClose, returnTo, isSending, problem, off }: {
  look: ProjectLook | null
  project: string
  /** What is being changed is the draft `look`, until the server has it. */
  drafting: Drafting
  onSave: (to: ProjectLook | null, from: ProjectLook | null) => void
  isSending: boolean
  problem: string | undefined
  off: string | undefined
} & Pick<ComponentProps<typeof Dialog>, 'onClose' | 'returnTo'>) {
  const written = readLook(drafting.drafts['look']?.text)
  const now = written ?? look ?? beginning
  const draft = drafting.drafts['look']
  const saved = JSON.stringify(look)
  const write = (to: ProjectLook) => { drafting.write('look', JSON.stringify(to), saved, 'choice') }
  // Another window has saved since. Nobody replaces that without having seen it.
  const isBehind = written !== null && !isSending && draft?.from !== saved && draft?.text !== saved
  const list = useNextLine()
  const count = now.colors.length + now.fonts.length + now.sizes.length + now.corners.length
  return (
    <Dialog
      title={`Screen styles for ${project}`}
      sub="Changes apply to every screen in this project that uses these styles."
      isOpen
      width={600}
      stays={written !== null || isSending}
      onClose={() => { if (!isSending) onClose() }}
      {...(returnTo && { returnTo })}
      note={written !== null && look !== null && <Button look="text" isDisabled={isSending} onPress={() => { drafting.throwAway('look') }}>Discard changes</Button>}
      actions={
        <>
          <Button isDisabled={isSending} onPress={onClose}>Cancel</Button>
          <Button look="primary" isPending={isSending} isDisabled={(look !== null && written === null) || isBehind} off={off} onPress={() => { onSave(count === 0 ? null : now, draft ? readLook(draft.from) : look) }}>Save styles</Button>
        </>
      }
    >
      <div className="canvas-form canvas-look" ref={list}>
        {isBehind && (
          <div role="alert" className="canvas-look-behind">
            <p>These styles were changed in another window.</p>
            <Button size="small" onPress={() => { drafting.throwAway('look') }}>Use new styles</Button>
            <Button size="small" onPress={() => { drafting.throwAway('look'); write(now) }}>Keep mine</Button>
          </div>
        )}
        <section aria-label="Colors">
          <h3>Colors</h3>
          {now.colors.length > 0 && <div className="canvas-look-line canvas-look-heads" aria-hidden="true"><span>Name</span><span>Light mode</span><span>Dark mode</span></div>}
          {now.colors.map((color, i) => {
            const to = (more: Partial<typeof color>) => { write({ ...now, colors: now.colors.map((one, at) => (at === i ? { ...one, ...more } : one)) }) }
            return (
              <div key={i} data-key={`color ${String(i)}`} className="canvas-look-line">
                <Field label={`Name of color ${String(i + 1)}`} hideLabel look="medium" placeholder="accent" value={color.name} onChange={(name) => { to({ name }) }} off={off} />
                <Swatch color={color.light} />
                <Field label={`${color.name} in light mode`} hideLabel look="medium" placeholder={EXAMPLE} value={color.light} onChange={(light) => { to({ light }) }} off={off} />
                <Swatch color={color.dark} />
                <Field label={`${color.name} in dark mode`} hideLabel look="medium" placeholder={EXAMPLE_DARK} value={color.dark} onChange={(dark) => { to({ dark }) }} off={off} />
                <IconButton icon="close" size={28} iconSize={12} label={`Remove ${color.name === '' ? 'this color' : color.name}`} off={off} onPress={() => { write({ ...now, colors: now.colors.filter((_, at) => at !== i) }) }} />
              </div>
            )
          })}
          <Button size="small" icon="plus" off={off} onPress={() => { write({ ...now, colors: [...now.colors, { name: '', light: '#', dark: '#' }] }) }}>Add a color</Button>
        </section>
        {lists.map(({ id, name, by, one: called, usual }) => (
          <section key={id} aria-label={name}>
            <h3>{name}</h3>
            {now[id].map((one, i) => {
              const to = (more: Partial<typeof one>) => { write({ ...now, [id]: now[id].map((its, at) => (at === i ? { ...its, ...more } : its)) }) }
              return (
                <div key={i} data-key={`${called} ${String(i)}`} className="canvas-look-line">
                  <Field label={`Name of ${called} ${String(i + 1)}`} hideLabel look="medium" placeholder="text" value={one.name} onChange={(to1) => { to({ name: to1 }) }} off={off} />
                  <Field label={`Value of ${called} ${one.name}`} hideLabel look="medium" placeholder={usual} value={one.value} onChange={(value) => { to({ value }) }} off={off} />
                  <code>{`--${by}-${one.name}`}</code>
                  <IconButton icon="close" size={28} iconSize={12} label={`Remove ${one.name === '' ? `this ${called}` : one.name}`} off={off} onPress={() => { write({ ...now, [id]: now[id].filter((_, at) => at !== i) }) }} />
                </div>
              )
            })}
            <Button size="small" icon="plus" off={off} onPress={() => { write({ ...now, [id]: [...now[id], { name: '', value: usual }] }) }}>{`Add a ${called}`}</Button>
          </section>
        ))}
        <Problem>{problem}</Problem>
      </div>
    </Dialog>
  )
}
