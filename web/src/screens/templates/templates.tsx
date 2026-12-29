import { useEffect, useRef, useState, type ReactElement, type ReactNode, type RefObject } from 'react'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { LabelDot, priorities, PriorityMark, priorityName, ProjectMark, StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { Button, IconButton, MayBeOff } from '../../parts/button.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import { Empty } from '../../parts/empty.tsx'
import { FieldAsk } from '../../parts/field-ask.tsx'
import { Field } from '../../parts/field.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem } from '../../parts/menu.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Segments } from '../../parts/segments.tsx'
import type { Basics } from '../../wire/Basics.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { pickedLabels } from '../issues/edits.ts'
import { OWNER } from '../issues/words.tsx'
import { useSending } from '../panes/sending.tsx'
import { TeamStep, type TeamStepProps } from '../team/step.tsx'
import { InPlace, WithHoles } from './in-place.tsx'
import type { Ask, DefaultFor, IssueShape, ProjectShape, TemplateView } from './made-of.ts'
import { besideName, forWhom, labelName, linesOf, partsOf, usedSays } from './words.ts'
import './templates.css'

export interface TemplatesProps extends Pick<TeamStepProps, 'tabs'> {
  team: TeamView
  known: Pick<Basics, 'projects' | 'labels' | 'crew'>
  types: readonly string[]
  /** The steps of the team's scale. With none it has no estimates, and nothing shows of them. */
  estimates: readonly { value: number; name: string }[]
  templates: readonly TemplateView[]
  /** The number of the one that is open. `null`: the first one. */
  open: number | null
  onOpen: (template: number | null) => void
  /** Each of these gives a promise. It is kept once the server has it, and breaks with the
      server's sentence if that says no. `seen` is the template as it was before this change, so
      that nothing is written over that came meanwhile. */
  onSave: (template: TemplateView, seen: TemplateView) => Promise<unknown>
  /** Makes an empty one for issues, and gives its number. */
  onNew: (name: string) => Promise<number>
  /** Into the trash, from where it can come back. */
  onTrash: (template: number) => Promise<unknown>
  /** Of the store. A template is `template-3` there. */
  useDrafts: (about: string) => Drafting
  /** Why nothing can be changed now. */
  off?: string | undefined
}

type Kind = 'issue' | 'form' | 'project'
const kinds: Record<Kind, { head: string; icon: IconName }> = {
  issue: { head: 'Issues', icon: 'mine' }, form: { head: 'Forms', icon: 'todo' }, project: { head: 'Projects', icon: 'folder' },
}
const kindOf = ({ body }: TemplateView): Kind => ('issue' in body ? 'issue' : 'form' in body ? 'form' : 'project')

/** What issues, forms and projects of a team begin with. */
export function Templates(props: TemplatesProps) {
  const { team, tabs, templates, open, onOpen, onTrash, off } = props
  const list = useRef<HTMLElement>(null)
  const { send, stateOf } = useSending()
  const shown = templates.find(({ id }) => id === open) ?? (open === null ? sorted(templates)[0] : undefined)
  /** One was put in the trash here, and its menu had the focus. The menu can still be fading away
      when the server answers, and then it can't give the focus back. */
  const isThrown = useRef(false)
  useEffect(() => {
    if (!isThrown.current) return
    isThrown.current = false
    if (document.activeElement === null || document.activeElement === document.body) toCurrent(list.current)?.focus()
  }, [shown?.id])
  const toList = () => toCurrent(list.current)
  return (
    <TeamStep team={team} tabs={tabs} name="Templates" width={960}>
      <div className="templates">
        <nav ref={list} aria-label="Templates" className="templates-list">
          {(Object.keys(kinds) as Kind[]).map((kind) => {
            const its = templates.filter((one) => kindOf(one) === kind)
            const { head, icon } = kinds[kind]
            return its.length > 0 && (
              <section key={kind} aria-labelledby={`templates-${kind}`}>
                <h3 id={`templates-${kind}`}>{head}</h3>
                {its.map((one) => (
                  <MayBeOff key={one.id} className="templates-line" aria-current={one.id === shown?.id || undefined} onPress={() => { onOpen(one.id) }}>
                    <Icon name={icon} size={17} />
                    <span><Words>{one.name}</Words></span>
                    <small>{besideName(one)}</small>
                  </MayBeOff>
                ))}
              </section>
            )
          })}
          <NewTemplate {...props} />
        </nav>
        {shown ? (
          <OneTemplate
            key={shown.id}
            {...props}
            template={shown}
            problem={stateOf(`trash ${String(shown.id)}`).problem}
            returnTo={toList}
            onTrash={() => {
              if (off !== undefined) return
              send(`trash ${String(shown.id)}`, async () => {
                await onTrash(shown.id)
              }, () => {
                isThrown.current = true
                onOpen(null)
              })
            }}
          />
        ) : (
          <article className="template">
            {templates.length === 0
              ? <Empty title="There is no template yet">A template gives each issue the same parts, so that whoever writes one forgets nothing.</Empty>
              : <Empty title="This isn’t here any more.">Choose something else at the left.</Empty>}
          </article>
        )}
      </div>
    </TeamStep>
  )
}

/** Where the focus goes in the list: to the one that is open, or else to the first. */
const toCurrent = (list: HTMLElement | null) => list?.querySelector<HTMLElement>('[aria-current]') ?? list?.querySelector<HTMLElement>('button')

const order: readonly Kind[] = ['issue', 'form', 'project']
/** As they stand in the list. */
const sorted = (templates: readonly TemplateView[]) => templates.toSorted((a, b) => order.indexOf(kindOf(a)) - order.indexOf(kindOf(b)))

/** Asks for the name of a new one, and opens it. */
function NewTemplate({ onNew, onOpen, off }: TemplatesProps) {
  const [name, setName] = useState('')
  const [isOpen, setOpen] = useState(false)
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('new')
  const make = () => {
    const called = name.trim()
    if (called === '' || off !== undefined) return
    send('new', async () => {
      const id = await onNew(called)
      onOpen(id)
    }, () => {
      setName('')
      setOpen(false)
    })
  }
  return (
    <NameAsk
      title="What is the new template called?"
      act="Add it"
      {...{ name, isOpen, isSending, problem, off }}
      onName={setName}
      onOpenChange={setOpen}
      onDone={make}
      button={<Button look="quiet" icon="plus" off={off}>New template</Button>}
    />
  )
}

interface NameAskProps {
  title: string
  act: string
  name: string
  onName: (name: string) => void
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
  onDone: () => void
  isSending: boolean
  problem: string | undefined
  off: string | undefined
}

function NameAsk({ title, act, name, onName, onDone, isSending, problem, off, ...hung }: NameAskProps & ({ button: ReactElement } | { anchor: RefObject<HTMLElement | null> })) {
  return (
    <FieldAsk
      {...hung}
      title={title}
      side="bottom start"
      width={340}
      answers={(close) => (
        <>
          <Button onPress={close}>Cancel</Button>
          <Button look="primary" isDisabled={name.trim() === ''} isPending={isSending} off={off} onPress={onDone}>{act}</Button>
        </>
      )}
    >
      <Field
        label="Name"
        hideLabel
        autoFocus
        value={name}
        onChange={onName}
        onKeyDown={(event) => {
          if (event.key === 'Enter') onDone()
          else event.continuePropagation()
        }}
      />
      <Refused what="Not saved." isKept>{problem}</Refused>
    </FieldAsk>
  )
}

type Change = (template: TemplateView) => TemplateView

/** The template that is open. Where it is used it has a `key`. */
function OneTemplate({ template: given, problem, returnTo, onTrash, ...props }: Omit<TemplatesProps, 'onTrash'> & { template: TemplateView; problem: string | undefined; returnTo: () => HTMLElement | null | undefined; onTrash: () => void }) {
  const { onSave, useDrafts, off } = props
  const writing = useDrafts(`template-${String(given.id)}`)
  const { send, stateOf } = useSending()
  /** What was changed here and the server doesn't have yet. It shows at once. */
  const [changes, setChanges] = useState<readonly Change[]>([])
  const template = changes.reduce((one, change) => change(one), given)
  const [renamed, setRenamed] = useState<string | null>(null)
  const more = useRef<HTMLButtonElement>(null)
  const box = useGoesAway<HTMLElement>(returnTo)
  /** `seen` puts back what stood in its place when the writing began, if that was before now. */
  const save = (place: string, change: Change, then?: () => void, seen: Change = (one) => one) => {
    if (off !== undefined) return
    setChanges((all) => [...all, change])
    send(place, async () => {
      try {
        await onSave(change(template), seen(template))
      } finally {
        setChanges((all) => all.filter((one) => one !== change))
      }
    }, then, true)
  }
  const { body, name, used, default_for: who } = template
  const kind = kindOf(template)
  const rename = () => {
    const to = renamed?.trim() ?? ''
    if (to === '') return
    save('name', (one) => ({ ...one, name: to }), () => { setRenamed(null) })
  }
  return (
    <article ref={box} className="template" aria-label={name}>
      <header>
        <h3><Words>{name}</Words></h3>
        <small>{usedSays(used)}</small>
        <Menu label={`More about “${name}”`} width={190} returnTo={returnTo} button={<IconButton ref={more} icon="more" label={`More about “${name}”`} off={off} />}>
          <MenuItem icon="write" onAction={() => { setRenamed(name) }}>Rename it…</MenuItem>
          <MenuItem icon="trash" onAction={onTrash}>Put it in the trash</MenuItem>
        </Menu>
        <NameAsk
          title="What is it called?"
          act="Rename it"
          anchor={more}
          isOpen={renamed !== null}
          onOpenChange={(isOpen) => {
            if (!isOpen) setRenamed(null)
          }}
          name={renamed ?? ''}
          onName={setRenamed}
          onDone={rename}
          isSending={stateOf('name').isSending}
          problem={stateOf('name').problem}
          off={off}
        />
      </header>
      <Refused what="It isn’t in the trash.">{problem}</Refused>
      {kind === 'issue' && (
        <div className="template-who">
          <div>
            <strong>Used by itself for</strong>
            <Segments<DefaultFor>
              label="Used by itself for"
              size="medium"
              off={off}
              choices={[{ id: 'nobody', name: 'Nobody' }, { id: 'owner', name: 'Me' }, { id: 'agents', name: 'My agents' }, { id: 'both', name: 'Both' }]}
              value={who}
              onChange={(now) => {
                save('who', (one) => ({ ...one, default_for: now }))
              }}
            />
          </div>
          <p>{forWhom[who]}</p>
          <Refused what="Not changed.">{stateOf('who').problem}</Refused>
        </div>
      )}
      {'issue' in body && <Shape {...props} shape={body.issue} writing={writing} stateOf={stateOf} onChange={(place, change, then, seen) => {
        const inIssue = (does: (shape: IssueShape) => IssueShape): Change => (one) => ('issue' in one.body ? { ...one, body: { issue: does(one.body.issue) } } : one)
        save(place, inIssue(change), then, seen && inIssue(seen))
      }} />}
      {'form' in body && <Questions asks={body.form.asks} />}
      {'project' in body && <Steps shape={body.project} />}
      <p className="template-foot">
        {kind === 'issue' && 'What stands in a dashed box is filled in each time. Until then it says “Still to fill in”. '}
        A change here changes no {kind === 'project' ? 'project' : 'issue'} that is there already.
      </p>
    </article>
  )
}

type InShape = (shape: IssueShape) => IssueShape

interface ShapeProps extends Pick<TemplatesProps, 'team' | 'known' | 'types' | 'estimates' | 'off'> {
  shape: IssueShape
  writing: Drafting
  stateOf: ReturnType<typeof useSending>['stateOf']
  onChange: (place: string, change: InShape, then?: () => void, seen?: InShape) => void
}

const HOLES = 'What stands in [square brackets] is filled in each time.'

/** What an issue begins with, as it will look. */
function Shape({ shape, writing, stateOf, onChange, ...given }: ShapeProps) {
  const { off } = given
  const place = (label: string) => ({ label, writing, off, isSending: stateOf(label).isSending, problem: stateOf(label).problem })
  const list = (text: string, lead: ReactNode) => (
    <span className="template-lines">
      {linesOf(text).map((line, i) => <span key={i}>{lead}<span><WithHoles>{line}</WithHoles></span></span>)}
    </span>
  )
  const todo = <StatusMark kind="todo" size={16} silent />
  return (
    <div className="template-shape">
      <div className="template-title">
        <InPlace {...place('Title')} text={shape.title} isLine none="A title to begin with" hint={HOLES} onSave={(from, title, then) => { onChange('Title', (one) => ({ ...one, title }), then, (one) => ({ ...one, title: from })) }}>
          {(text) => <WithHoles>{text}</WithHoles>}
        </InPlace>
      </div>
      <div className="template-description">
        <InPlace {...place('Text')} text={shape.description} none="A text to begin with" hint={HOLES} onSave={(from, description, then) => { onChange('Text', (one) => ({ ...one, description }), then, (one) => ({ ...one, description: from })) }}>
          {(text) => <WithHoles>{text}</WithHoles>}
        </InPlace>
      </div>
      <section>
        <h4>Done means</h4>
        <InPlace {...place('Done means')} text={shape.done_means.join('\n')} none="Add what has to be so for it to be done" hint="One below the other." onSave={(from, to, then) => { onChange('Done means', (one) => ({ ...one, done_means: linesOf(to) }), then, (one) => ({ ...one, done_means: linesOf(from) })) }}>
          {(text) => list(text, todo)}
        </InPlace>
      </section>
      <section>
        <h4>Sub-issues</h4>
        <InPlace {...place('Sub-issues')} text={shape.parts.map(({ title }) => title).join('\n')} none="Add sub-issues that come with it" hint="One below the other." onSave={(from, to, then) => { onChange('Sub-issues', (one) => ({ ...one, parts: partsOf(linesOf(to), one.parts) }), then, (one) => ({ ...one, parts: partsOf(linesOf(from), one.parts) })) }}>
          {(text) => list(text, todo)}
        </InPlace>
      </section>
      <Picks {...given} shape={shape} onPick={(change) => { onChange('picks', change) }} />
      <Refused what="Not changed.">{stateOf('picks').problem}</Refused>
    </div>
  )
}

const NONE = ' none'
const NO_NUMBER = -1

function Picks({ team, known, types, estimates, off, shape, onPick }: Pick<ShapeProps, 'team' | 'known' | 'types' | 'estimates' | 'off' | 'shape'> & { onPick: (change: InShape) => void }) {
  const { kind, priority, labels, project, owner, estimate } = shape
  const ofTeam = known.labels.filter((one) => one.team === null || one.team === team.prefix)
  const labelled = ofTeam.filter((one) => labels.includes(labelName(one))).map(({ id }) => id)
  return (
    <div className="template-picks">
      <Picker label="Type" none="Type" icon="shape" off={off} value={kind}
        choices={[{ id: NONE, name: 'No type' }, ...[...new Set([...(kind === null ? [] : [kind]), ...types])].map((name) => ({ id: name, name, icon: 'shape' as const }))]}
        onChange={(to) => { onPick((one) => ({ ...one, kind: to === NONE ? null : to })) }} />
      <Picker label="Priority" none="Priority" icon={<PriorityMark level={3} size={14} silent />} off={off} value={priorities.find((level) => level === priority && level !== 0) ?? null}
        choices={priorities.map((level) => ({ id: level, name: priorityName(level), icon: <PriorityMark level={level} size={14} silent /> }))}
        onChange={(to) => { onPick((one) => ({ ...one, priority: to })) }} />
      <Picker label="Label" none="Label" icon="tag" several search="Find a label" off={off} value={labelled}
        choices={ofTeam.map(({ id, name, color, group }) => ({ id, name, icon: <LabelDot color={color} />, ...(group !== null && { group }) }))}
        onChange={(now) => {
          const picked = pickedLabels(known.labels, now, labelled)
          onPick((one) => ({
            ...one,
            // One that is in the trash has no line here, and stays.
            labels: [...one.labels.filter((name) => !ofTeam.some((label) => labelName(label) === name)), ...picked.flatMap((id) => ofTeam.filter((label) => label.id === id).map(labelName))],
          }))
        }} />
      <Picker label="Project" none="Project" icon="folder" off={off} value={project}
        choices={[{ id: NO_NUMBER, name: 'No project' }, ...known.projects.filter((one) => one.team === team.prefix).map(({ id, name, color }) => ({ id, name, icon: <ProjectMark color={color} size={15} /> }))]}
        onChange={(to) => { onPick((one) => ({ ...one, project: to === NO_NUMBER ? null : to })) }} />
      <Picker label="Owner" none="Owner" icon="person" off={off} value={owner}
        choices={[
          { id: NONE, name: 'No owner' }, { id: OWNER, name: 'You', icon: <Portrait name="You" owner size={18} silent /> },
          ...known.crew.map(({ name, portrait }) => ({ id: name, name, icon: <Portrait name={name} face={portrait} size={18} silent /> })),
        ]}
        onChange={(to) => { onPick((one) => ({ ...one, owner: to === NONE ? null : to })) }} />
      {estimates.length > 0 && (
        <Picker label="Estimate" none="Estimate" icon="stats" off={off} value={estimate}
          choices={[{ id: NO_NUMBER, name: 'No estimate' }, ...estimates.map(({ value, name }) => ({ id: value, name }))]}
          onChange={(to) => { onPick((one) => ({ ...one, estimate: to === NO_NUMBER ? null : to })) }} />
      )}
    </div>
  )
}

function askSays({ kind }: Ask): string {
  if (typeof kind === 'object') return 'one_of' in kind ? `One of: ${kind.one_of.join(', ')}` : `Some of: ${kind.some_of.join(', ')}`
  return { text: 'A few words', long_text: 'A text', date: 'A day', only_text: 'Only something to read' }[kind]
}

/** What a form asks, to read. */
function Questions({ asks }: { asks: readonly Ask[] }) {
  return (
    <ol className="template-shape template-asks" aria-label="What it asks">
      {asks.map((ask) => (
        <li key={ask.name}>
          <strong><Words>{ask.name}</Words></strong>
          <span><Words>{askSays(ask)}</Words>{ask.kind !== 'only_text' && !ask.needed && ', only if you know it'}</span>
        </li>
      ))}
    </ol>
  )
}

const holesOf = (one: IssueShape) => one.title

/** What a project begins with, to read. */
function Steps({ shape: { steps, issues } }: { shape: ProjectShape }) {
  const its = (at: number | null) => issues.filter(([, step]) => step === at)
  const lines = (at: number | null) => <ul>{its(at).map(([one], i) => <li key={i}><StatusMark kind="todo" size={16} silent /><span><WithHoles>{holesOf(one)}</WithHoles></span></li>)}</ul>
  return (
    <div className="template-shape template-steps">
      {steps.map(([name, days], at) => (
        <section key={at}>
          <h4><Words>{name}</Words>{days !== null && <small>{days === 0 ? 'On the first day' : days === 1 ? '1 day after the start' : `${String(days)} days after the start`}</small>}</h4>
          {lines(at)}
        </section>
      ))}
      {its(null).length > 0 && <section><h4>Without a step</h4>{lines(null)}</section>}
    </div>
  )
}
