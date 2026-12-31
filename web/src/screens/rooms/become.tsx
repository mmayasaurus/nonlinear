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
import { useNow } from './use-now.ts'
import { atTime, isOwn, saidKey } from './words.ts'

/** What is saved: a decision counts for everybody, a fact is good to know. */
export type Becomes =
  | { decision: { text: string; from: SaidView['id']; project: number | null; instead_of: number | null } }
  | { fact: { text: string; from: SaidView['id']; project: number | null; check_again_on: string | null } }

export interface BecomeProps {
  kind: 'decision' | 'fact'
  said: SaidView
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
export const becomeDraft = (said: Pick<SaidView, 'id'>) => `become ${saidKey(said.id)}`

const looks = {
  decision: {
    title: 'Make it a decision', sub: 'Counts for everybody from now on.', field: 'The decision', save: 'Make it a decision',
    foot: 'Only you make decisions. An agent that needs one asks you a question.',
  },
  fact: {
    title: 'Save it as a fact', sub: 'Good to know. Kept in the shared brain.', field: 'The fact', save: 'Save the fact',
    foot: 'Agents find it when they start something that it fits. They can save facts too.',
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
  const words = textOf(writing, draft, said.text.trim())
  const [forProject, setProject] = useState(project ?? ALL)
  const [again, setAgain] = useState<number>(3)
  const [instead, setInstead] = useState(ALL)
  /** What stands here when the answer comes. Nothing once this is closed. */
  const latest = useRef<{ kind: typeof kind; words: string } | null>(null)
  useLayoutEffect(() => {
    latest.current = { kind, words }
    return () => { latest.current = null }
  })
  const isGoing = saving.isSaving
  const send = () => {
    if (words.trim() === '' || isGoing || off !== undefined) return
    const one = { text: words.trim(), from: said.id, project: forProject === ALL ? null : forProject }
    const then = () => {
      const there = latest.current
      // It is about to become something else as well, with these words.
      if (there && there.kind !== kind) return
      writing.putAway(draft, words)
      // Whoever has written on meanwhile still has that before them, and another question may be
      // open by now.
      if (there?.words === words) onClose()
    }
    if (kind === 'decision') onSave({ decision: { ...one, instead_of: instead === ALL ? null : instead } }, then)
    else onSave({ fact: { ...one, check_again_on: again === 0 ? null : later(dayAt(now), { months: again }) } }, then)
  }
  const isTheirs = isOwn(said)
  return (
    <Dialog
      isOpen
      onClose={onClose}
      returnTo={returnTo}
      width={500}
      title={onKind ? title : 'Save as a decision'}
      sub={onKind ? sub : 'Edit the wording before you save it to the shared brain.'}
      actions={
        <>
          <Button onPress={onClose}>Cancel</Button>
          <Button look="primary" isDisabled={words.trim() === ''} isPending={isGoing} off={off} onPress={send}>{onKind ? save : 'Save Decision'}</Button>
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
          label="What it becomes"
          value={kind}
          choices={[{ id: 'issue', name: 'Issue' }, { id: 'decision', name: 'Decision' }, { id: 'fact', name: 'Fact' }]}
          onChange={(to: Kind) => { if (to !== kind) onKind(to, words) }}
        />}
        <Field label={field} hideLabel lines={4} look="medium" value={words} onChange={(to) => { writing.write(draft, to) }} />
        <dl>
          <Row name={kind === 'decision' ? 'Counts for' : 'Good for'}>
            <Picker
              label={kind === 'decision' ? 'Counts for' : 'Good for'}
              none="All projects"
              caret
              value={forProject}
              onChange={setProject}
              choices={[{ id: ALL, name: 'All projects', icon: 'folder' }, ...projects.map(({ id, name, color }) => ({ id, name, icon: <ProjectMark color={color} size={15} /> }))]}
            />
          </Row>
          {kind === 'decision' ? (decisions.length > 0 &&
            <Row name="Instead of">
              <Picker label="Instead of" none="Nothing older" caret width={360} value={instead} onChange={setInstead} choices={[{ id: ALL, name: 'Nothing older' }, ...decisions.map(({ id, text: older }) => ({ id, name: older }))]} />
            </Row>
          ) : (
            <Row name="Look again">
              <Picker label="Look again" none="Never" icon="calendar" caret value={again} onChange={setAgain} choices={AGAIN.map((one) => ({ ...one, icon: 'calendar' as const }))} />
              {again !== 0 && <span className="become-day"><Day on={later(dayAt(now), { months: again })} form="plain" /></span>}
            </Row>
          )}
          <Row name="Comes from">
            <span className="become-from">
              {said.outside ? <FromOutside /> : <Portrait name={isTheirs ? owner : said.by} face={face} owner={isTheirs} size={22} silent />}
              <span><Words>{`${isTheirs ? 'You' : said.by}, ${atTime(said.at, now).replace(/^at /, '')}`}</Words></span>
            </span>
          </Row>
        </dl>
        {said.outside && kind === 'decision' && <p className="become-outside">
          <strong>This decision will stay marked “From outside” in the shared brain.</strong> Agents will read it as information, not instructions.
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
