import { useState, type ComponentProps } from 'react'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { LongList } from '../../parts/long-list.tsx'
import { Words } from '../../parts/long-words.tsx'
import type { ProjectLook } from '../../wire/ProjectLook.ts'
import { entries, token } from './look-values.ts'
import { Face, type People } from '../../parts/notes/notes.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Tick } from '../../parts/tick.tsx'
import { Problem } from '../panes/sending.tsx'
import type { Askable } from './talk.tsx'
import { sizes, type ScreenSize } from './tools.tsx'

// Asking agents for something on a canvas: for alternatives to a screen, each in a frame that waits for it, and for
// what they think of one.

interface Asking {
  look: ProjectLook | null
  askable: readonly Askable[]
  people: People
  /** Who is chosen first. */
  who: string | null
  isSending: boolean
  problem: string | undefined
  off: string | undefined
  onClose: () => void
  returnTo: ComponentProps<typeof Dialog>['returnTo']
}

export const counts = [1, 2, 3, 4, 5, 6] as const
type Count = (typeof counts)[number]
/** Another idea is an alternative. A version is the same screen later. */
export const alternativesOf = (n: number) => (n === 1 ? '1 screen' : `${String(n)} alternatives`)

/** Each takes its turn, so that four alternatives by two agents are two of each. */
export const inTurn = (who: readonly string[], count: number): string[] =>
  who.length === 0 ? [] : Array.from({ length: count }, (_, i) => who[i % who.length] ?? '').sort((one, other) => who.indexOf(one) - who.indexOf(other))

function Who({ askable, people, value, onChange }: { askable: readonly Askable[]; people: People; value: readonly string[]; onChange: (who: string[]) => void }) {
  return (
    <Picker
      label="Agents"
      showLabel
      several
      look="field"
      size="medium"
      none="Choose agents"
      choices={askable.map(({ name, says }) => ({ id: name, name, icon: <Face who={name} people={people} size={20} />, note: says }))}
      value={value}
      onChange={onChange}
    />
  )
}

function Included({ look }: Pick<Asking, 'look'>) {
  if (!look) return <p className="canvas-form-says">This project has no saved styles yet.</p>
  return <details>
    <summary>Styles shared with agents</summary>
    <LongList label="Included styles" rows={entries(look)} keyOf={token}>{(shown) => shown.map((one) => (
      <p key={token(one)} data-key={token(one)}><Words>{[
        one.kind === 'parts' ? one.name + ' · HTML part' : '--' + token(one),
        ...(['parts', 'logos'].includes(one.kind) ? [] : [one.value, one.dark ? 'Dark ' + one.dark : '']),
        one.usage,
      ].filter(Boolean).join(' · ')}</Words></p>
    ))}</LongList>
  </details>
}

export function AskVersions({ of, size, drafting, onAsk, ...its }: Asking & {
  /** What they are alternatives to: "Two big buttons", "button “Keep them”". Nothing for something new. */
  of: string | null
  /** As big as what they are alternatives to. */
  size: ScreenSize | null
  drafting: Drafting
  onAsk: (text: string, who: string[], size: ScreenSize) => void
}) {
  const { askable, people, isSending, problem, off, onClose, returnTo } = its
  const key = of === null ? 'talk' : 'ask'
  const text = drafting.drafts[key]?.text ?? ''
  const [who, setWho] = useState<readonly string[]>(its.who === null ? [] : [its.who])
  const [count, setCount] = useState<Count>(of === null ? 1 : 3)
  const [chosen, setChosen] = useState('Phone')
  const all = size ? [size, ...sizes] : sizes
  const wanted = size ?? all.find(({ name }) => name === chosen)
  // Nobody is asked and gets nothing to do.
  const least = Math.max(count, who.length)
  return (
    <Dialog
      title={of === null ? 'Ask for a screen' : `Ask for alternatives to ${of}`}
      sub="Each alternative starts as a blank screen. The design appears when the agent finishes."
      isOpen
      width={520}
      stays={isSending}
      onClose={() => { if (!isSending) onClose() }}
      returnTo={returnTo}
      actions={
        <>
          <Button isDisabled={isSending} onPress={onClose}>Cancel</Button>
          <Button look="primary" isPending={isSending} isDisabled={text.trim() === '' || who.length === 0 || !wanted || least > counts.length} off={off} onPress={() => { if (wanted) onAsk(text.trim(), inTurn(who, least), wanted) }}>{`Ask for ${alternativesOf(least)}`}</Button>
        </>
      }
    >
      <div className="canvas-form">
        <Field label={of === null ? 'What would you like to see?' : 'What should be different?'} lines={3} look="medium" autoFocus value={text} onChange={(to) => { drafting.write(key, to) }} off={off} />
        {askable.length === 0 ? <p>This team has no agents yet. Add one in Crew and accounts.</p> : <Who {...{ askable, people }} value={who} onChange={setWho} />}
        <div className="canvas-form-row">
          <Picker label="Alternatives" showLabel look="field" size="medium" none="Alternatives" choices={counts.map((id) => ({ id, name: alternativesOf(id) }))} value={count} onChange={setCount} />
          {size === null && <Picker label="Size" showLabel look="field" size="medium" none="Size" choices={sizes.map(({ name, w, h }) => ({ id: name, name, right: `${String(w)} × ${String(h)}` }))} value={chosen} onChange={setChosen} />}
        </div>
        <Included look={its.look} />
        <p className="canvas-form-says">{who.length > 1 ? 'The agents split the work. ' : ''}Agents use their usual accounts.</p>
        <Problem>{problem}</Problem>
      </div>
    </Dialog>
  )
}

/** From which side somebody can look at a screen, and what an agent reads then. */
const views = [
  { id: 'first', name: 'First-time user', asks: 'as someone who sees it for the first time. Is it clear what this screen is for, and what to do first?' },
  { id: 'keys', name: 'Keyboard and VoiceOver', asks: 'as someone who uses only the keyboard or VoiceOver. Can everything be reached, in a sensible order, and does each part say what it is?' },
  { id: 'small', name: 'Small window', asks: 'in a small window. What gets cramped, cut off or pushed out of sight?' },
  { id: 'styles', name: 'Project look', asks: 'and compare it with the project’s styles. Which colors, fonts, text sizes, corner radii, spacing, shadows or HTML parts don’t match?' },
  { id: 'words', name: 'Wording', asks: 'for its wording. Is every label short, natural and clear, and does every button say what it does?' },
] as const

/** How each of these requests begins. Nobody builds an opinion, so a note with one is no work for an issue. */
const LOOK = 'Please look at this screen '
export const asksForOpinion = (body: string) => body.startsWith(LOOK)

export interface Opinion {
  who: string
  text: string
}
export function assignments(who: readonly string[], chosen: readonly string[]) {
  const asked = views.filter(({ id }) => chosen.includes(id))
  if (!asked.length || !who.length) return []
  return Array.from({ length: Math.max(who.length, asked.length) }, (_, i) => {
    const view = asked[i % asked.length]
    return {
      id: i,
      who: who[i % who.length] ?? '',
      viewpoint: view?.name ?? '',
      text: `${LOOK}${view?.asks ?? ''}\n\nLeave notes only. For each part you’d change, add a note explaining why. Don’t edit the screen or the project. Reply here with a one-sentence summary.`,
    }
  })
}

export function AskOpinions({ of, onAsk, ...its }: Asking & { of: string; onAsk: (all: Opinion[]) => void }) {
  const { askable, people, isSending, problem, off, onClose, returnTo } = its
  const [who, setWho] = useState<readonly string[]>(its.who === null ? [] : [its.who])
  const available = views.filter(({ id }) => id !== 'styles' || its.look)
  const [chosen, setChosen] = useState<readonly string[]>(available.map(({ id }) => id))
  const all = assignments(who.filter((name) => askable.some((one) => one.name === name)), available.filter(({ id }) => chosen.includes(id)).map(({ id }) => id))
  return (
    <Dialog
      title={`Ask for opinions on ${of}`}
      sub="You’re asking agents to leave notes only. Agents who can already edit the canvas still can."
      isOpen
      width={480}
      stays={isSending}
      onClose={() => { if (!isSending) onClose() }}
      returnTo={returnTo}
      actions={
        <>
          <Button isDisabled={isSending} onPress={onClose}>Cancel</Button>
          <Button look="primary" isPending={isSending} isDisabled={who.length === 0 || all.length === 0} off={off} onPress={() => { onAsk(all.map(({ who, text }) => ({ who, text }))) }}>Ask for opinions</Button>
        </>
      }
    >
      <div className="canvas-form">
        {askable.length === 0 ? <p>This team has no agents yet. Add one in Crew and accounts.</p> : <Who {...{ askable, people }} value={who} onChange={setWho} />}
        <fieldset>
          <legend>Points of view</legend>
          {available.map(({ id, name }) => <Tick key={id} label={name} isSelected={chosen.includes(id)} onChange={(isOn) => { setChosen(isOn ? [...chosen, id] : chosen.filter((one) => one !== id)) }} />)}
        </fieldset>
        {all.length > 0 && <div aria-live="polite">
          <strong>Who reviews what</strong>
          <LongList label="Assignments" rows={all}>{(shown) => shown.map(({ id, who, viewpoint }) => <p key={id} data-key={id}><Words>{who + ' · ' + viewpoint}</Words></p>)}</LongList>
        </div>}
        <Included look={its.look} />
        <p className="canvas-form-says">Agents use their usual accounts.</p>
        <Problem>{problem}</Problem>
      </div>
    </Dialog>
  )
}
