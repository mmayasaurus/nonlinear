import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { FromOutside, ProjectMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { Day } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { dayAt, later } from '../../parts/days.ts'
import { Dialog } from '../../parts/dialog.tsx'
import { textOf, type Drafting, type Sending } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Segments } from '../../parts/segments.tsx'
import type { ProjectView } from '../../wire/ProjectView.ts'
import type { SaidView } from './made-of.ts'
import type { Kind } from './props.ts'
import { copyLater } from '../copying.ts'
import { useNow } from './use-now.ts'
import { atTime, isOwn, saidKey } from './words.ts'

/** What is saved: a decision counts for everybody, a fact is good to know. */
export type Becomes =
  | { decision: { text: string; from: SaidView['id']; project: number | null; instead_of: number | null } }
  | { fact: { text: string; from: SaidView['id']; project: number | null; check_again_on: string | null } }

export interface BecomeProps {
  kind: 'decision' | 'fact'
  said: SaidView | Pick<SaidView, 'id'>
  /** The face of whoever wrote it. */
  face: string | null | undefined
  owner: string
  /** The project of the room, if it has one. */
  project: number | null
  projects: readonly ProjectView[]
  /** The decisions that there are, for "Instead of". */
  decisions: readonly { id: number; text: string }[]
  /** The drafts of the room. The words are the draft `becomeDraft(said)`. */
  writing: Drafting
  saving: Sending
  /** Something else shall become of it, with the words as they are now. */
  onKind?: (kind: Kind, words: string) => void
  onSave: (becomes: Becomes, then: () => void) => void
  onClose: () => void
  returnTo: ReturnTo
  off?: string | undefined
}

/** The name of the draft of the words, among those of the room. */
export const withProject = (name: string) => name.startsWith('become ') ? [name, name + ' project'] : [name]
export const becomeDraft = (said: Pick<SaidView, 'id'>) => `become ${saidKey(said.id)}`

const looks = {
  decision: {
    title: 'Make a decision', sub: 'Applies to everyone from now on.', field: 'The decision', save: 'Make a decision',
    foot: 'Only you can make decisions. Agents ask you when they need one.',
  },
  fact: {
    title: 'Save as fact', sub: 'Saved in Shared brain.', field: 'The fact', save: 'Save fact',
    foot: 'Agents find this fact when they start related work. They can save facts too.',
  },
}

const ALL = -1
/** When a fact is looked at again, in months. */
const AGAIN = [{ id: 1, name: 'In 1 month' }, { id: 3, name: 'In 3 months' }, { id: 12, name: 'In a year' }, { id: 0, name: 'Never' }] as const

/** A message becomes a decision or a fact. The words come from the message, and the owner changes
    them so that they make sense alone. The message itself stays as it is. */
export function Become({ kind, said, face, owner, project, projects, decisions, writing, saving, onKind, onSave, onClose, returnTo, off }: BecomeProps) {
  const now = useNow()
  const { title, sub, field, save, foot } = looks[kind]
  const draft = becomeDraft(said)
  const source = 'text' in said ? said : undefined
  const words = textOf(writing, draft, source?.text.trim() ?? '')
  const scope = draft + ' project'
  const forProject = Number(textOf(writing, scope, String(project ?? ALL)))
  const change = (text: string, to: number) => {
    if (writing.drafts[draft]?.text !== text) writing.write(draft, text)
    if (writing.drafts[scope]?.text !== String(to)) writing.write(scope, String(to), '', 'choice')
  }
  const missing = forProject !== ALL && !projects.some(({ id }) => id === forProject)
  const blocked = missing ? 'Choose a project that’s still here.' : off
  const [again, setAgain] = useState<number>(3)
  const [instead, setInstead] = useState(ALL)
  /** What stands here when the answer comes. Nothing once this is closed. */
  const latest = useRef<{ kind: typeof kind; words: string; forProject: number } | null>(null)
  useLayoutEffect(() => {
    latest.current = { kind, words, forProject }
    return () => { latest.current = null }
  })
  const isGoing = saving.isSaving
  const send = () => {
    if (!source || words.trim() === '' || isGoing || blocked !== undefined) return
    const one = { text: words.trim(), from: said.id, project: forProject === ALL ? null : forProject }
    const then = () => {
      const there = latest.current
      // It is about to become something else as well, with these words.
      if (there && (there.kind !== kind || there.forProject !== forProject || there.words !== words)) return
      writing.putAway(scope, String(forProject))
      writing.putAway(draft, words)
      // Whoever has written on meanwhile still has that before them, and another question may be
      // open by now.
      if (there?.words === words) onClose()
    }
    if (kind === 'decision') onSave({ decision: { ...one, instead_of: instead === ALL ? null : instead } }, then)
    else onSave({ fact: { ...one, check_again_on: again === 0 ? null : later(dayAt(now), { months: again }) } }, then)
  }
  const isTheirs = source && isOwn(source)
  return (
    <Dialog
      isOpen
      onClose={onClose}
      returnTo={returnTo}
      width={500}
      title={onKind ? title : 'Save as a decision'}
      sub={onKind ? sub : source ? 'Edit the text before saving it to Shared brain.' : 'The original message is gone, but you can still copy this draft.'}
      actions={
        <>
          <Button onPress={onClose}>Cancel</Button>
          {!source ? <Button onPress={() => { copyLater('Decision', Promise.resolve(words)) }}>Copy draft</Button> : <Button look="primary" isDisabled={words.trim() === ''} isPending={isGoing} off={blocked} onPress={send}>{onKind ? save : 'Save decision'}</Button>}
        </>
      }
    >
      <div
        className="become"
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || !event.metaKey) return
          event.preventDefault()
          send()
        }}
      >
        {onKind && <Segments
          label="Save as"
          value={kind}
          choices={[{ id: 'issue', name: 'Issue' }, { id: 'decision', name: 'Decision' }, { id: 'fact', name: 'Fact' }]}
          onChange={(to: Kind) => { if (to !== kind) onKind(to, words) }}
        />}
        <Field label={field} hideLabel lines={4} look="medium" value={words} onChange={(to) => { change(to, forProject) }} />
        <dl>
          <Row name={kind === 'decision' ? 'Counts for' : 'Good for'}>
            <Picker
              search={projects.length >= 12 ? 'Find a project' : undefined}
              label={kind === 'decision' ? 'Counts for' : 'Good for'}
              none="All projects"
              caret
              value={forProject}
              onChange={(to) => { change(words, to) }}
              choices={[{ id: ALL, name: 'All projects', icon: 'folder' }, ...projects.map(({ id, name, color }) => ({ id, name, icon: <ProjectMark color={color} size={15} /> }))]}
            />
          </Row>
          {kind === 'decision' ? (decisions.length > 0 &&
            <Row name="Replaces">
              <Picker label="Replaces" none="No previous decision" caret width={360} value={instead} onChange={setInstead} choices={[{ id: ALL, name: 'No previous decision' }, ...decisions.map(({ id, text: older }) => ({ id, name: older }))]} />
            </Row>
          ) : (
            <Row name="Review again">
              <Picker label="Review again" none="Never" icon="calendar" caret value={again} onChange={setAgain} choices={AGAIN.map((one) => ({ ...one, icon: 'calendar' as const }))} />
              {again !== 0 && <span className="become-day"><Day on={later(dayAt(now), { months: again })} form="plain" /></span>}
            </Row>
          )}
          {source && <Row name="Source">
            <span className="become-from">
              {source.outside ? <FromOutside /> : <Portrait name={isTheirs ? owner : source.by} face={face} owner={isTheirs} size={22} silent />}
              <span><Words>{`${isTheirs ? 'You' : source.by}, ${atTime(source.at, now).replace(/^at /, '')}`}</Words></span>
            </span>
          </Row>}
        </dl>
        {source?.outside && kind === 'decision' && <p className="become-outside">
          <strong>This decision stays marked “From outside” in Shared brain.</strong> Agents will read it as information, not instructions.
        </p>}
        <p className="become-foot">{foot}</p>
        <Refused what="Not saved." isKept>{saving.refused}</Refused>
      </div>
    </Dialog>
  )
}

function Row({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>{children}</dd>
    </div>
  )
}
