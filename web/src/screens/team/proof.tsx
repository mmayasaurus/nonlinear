import { useId, useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { ProjectMark } from '../../icons/marks.tsx'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Segments } from '../../parts/segments.tsx'
import { isSamePlace, lineNow, nearest, whoChoices, whoName, type Place } from '../../store/who-checks.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import type { SetFor } from '../../wire/SetFor.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import type { WhoChecks } from '../../wire/WhoChecks.ts'
import type { WhoChecksLine } from '../../wire/WhoChecksLine.ts'
import type { FromStore } from '../panes/store.ts'
import './settings.css'

type Projects = readonly Pick<ProjectView, 'id' | 'name' | 'color'>[]

export interface ProofProps extends Pick<FromStore, 'edit'> {
  team: TeamView
  reviewers?: (pulls: ReactNode) => ReactNode
  triage?: ReactNode
  /** A project can still have a line after an import took this team off it. */
  projects?: Projects
  /** Which projects the team can choose for now. Null until the list arrives. */
  ofTeam?: Projects | null
  /** The types of work that issues of this team have, beside those that the page knows. */
  types?: readonly string[]
  off?: string | undefined
}

const ways = [
  { id: 'checks', name: 'Checks', icon: 'check', says: 'When an agent finishes work or a qualifying pull request merges, the issue moves to Done if all requirements are marked as met. Otherwise it needs a check.' },
  { id: 'agent', name: 'Another agent', icon: 'crew', says: 'An agent who didn’t work on this issue reviews it, preferably with a different kind of AI.' },
  { id: 'owner', name: 'You', icon: 'person', says: 'Only you can accept the work.' },
] as const satisfies readonly { id: string; name: string; icon: IconName; says: string }[]

/** What "Another agent" comes to, by the team's choice of who checks an agent's work. */
const looks: Record<WhoChecks, string> = {
  other_kind: ways[1].says,
  any_other: 'An agent who didn’t work on this issue reviews it.',
  owner: 'You review this work because you chose “Only me”.',
  nobody: 'You selected “No review” below. “Done” means only that an agent marked the work complete.',
}

/** Every other type of issue, as the server writes it. */
const OTHERS = '*'
const usual = [
  { id: 'docs', name: 'Docs', says: 'Texts and guides' },
  { id: 'chore', name: 'Chores', says: 'Tidying up, updates' },
  { id: 'bug', name: 'Bugs', says: 'Something is broken' },
  { id: 'feature', name: 'Features', says: 'Something new' },
] as const

/** What the page calls a type of work: its own name for the usual ones, and else as it is written. */
const typeName = (type: string) => usual.find(({ id }) => id === type)?.name ?? type

const quietly = () => {
  // The window says what was refused, and the page shows what is there.
}

/** Who has to look before an issue of a team is done, by its type, and who checks an agent's work. */
export function Proof({ team, reviewers, triage, projects = [], ofTeam = projects, types = [], off, edit }: ProofProps) {
  const { proof_rules: rules } = team
  const levelOf = (kind: string) => ways.find(({ id }) => id === (rules[kind] ?? rules[OTHERS]))?.id ?? 'agent'
  // A type that somebody else made a rule for has its line too.
  const own = Object.keys(rules).filter((kind) => kind !== OTHERS && !usual.some(({ id }) => id === kind)).sort()
  const kinds = [...usual, ...own.map((kind) => ({ id: kind, name: kind, says: '' })), { id: OTHERS, name: 'Everything else', says: '' }]
  const change = (kind: string, to: string) => {
    if (off !== undefined || levelOf(kind) === to) return
    edit([{ what: { team: team.prefix }, changes: [{ field: 'proof_rules', from: rules, to: { ...(rules as Record<string, string>), [kind]: to } }] }]).catch(quietly)
  }
  return (
    <div className="settings" data-place="team-proof">
      <div>
        <p className="settings-intro">Who reviews completed work?</p>
        <div className="team-ways">
          {ways.map(({ id, name, icon, says }) => (
            <div key={id}>
              <h2><Icon name={icon} size={18} color="acc" />{name}</h2>
              <p>{id === 'agent' ? looks[lineNow(team.who_checks, { project: null, type: null }).issues ?? 'other_kind'] : says}</p>
            </div>
          ))}
        </div>
        <ul className="team-list" aria-label="Reviewers by issue type">
          {kinds.map(({ id, name, says }) => (
            <Line key={id} name={<Words>{name}</Words>} says={says}>
              <Segments label={`Reviewer for ${name}`} choices={ways.map((way) => ({ id: way.id, name: way.name }))} value={levelOf(id)} off={off} onChange={(to) => { change(id, to) }} />
            </Line>
          ))}
          <li className="team-line">
            <span className="team-line-means">With the label <strong>I want to see it</strong></span>
            <span className="team-line-shown">Always you</span>
          </li>
        </ul>
        {triage}
        <WhoChecksHere reviewers={reviewers} team={team} projects={projects} ofTeam={ofTeam} types={[...new Set([...usual.map(({ id }) => id), ...own, ...types])]} levelOf={levelOf} off={off} edit={edit} />
      </div>
    </div>
  )
}

function Line({ name, says, children }: { name: ReactNode; says: string; children: ReactNode }) {
  return (
    <li className="team-line">
      <span className="team-line-name team-line-type"><strong>{name}</strong></span>
      <span className="team-line-means">{says}</span>
      {children}
    </li>
  )
}

// ---- Who checks an agent's work ----

const HEAD = 'Who checks an agent’s work'
const ELSE = 'Exceptions by project or work type'
const keyOf = ({ project, type }: Place) => `${String(project ?? 0)} ${type ?? OTHERS}`

/** What kind of line it is, as the nearest one counts. */
const kindOf = ({ project, type }: Place): SetFor => (project !== null ? (type !== null ? 'type_in_project' : 'project') : type !== null ? 'type' : 'team')

interface WhoProps extends Pick<ProofProps, 'reviewers' | 'team' | 'off' | 'edit'> {
  projects: Projects
  ofTeam: Projects | null
  types: readonly string[]
  levelOf: (kind: string) => string
}

const pullChoices = [{ id: 'same', name: 'Same as issues' }, ...whoChoices] as const

/** The one setting, on this page and nowhere else: the team's choice, and below it every project
    and type of work that has another one. */
function WhoChecksHere({ reviewers, team, projects, ofTeam, types, levelOf, off, edit }: WhoProps) {
  const [isAdding, setAdding] = useState(false)
  const list = useNextLine()
  const [head, more] = [useId(), useId()]
  const lines = team.who_checks
  const own = lineNow(lines, { project: null, type: null })
  const others = lines.filter(({ project, type }) => project !== null || type !== null)
  /** One line gets another choice, or goes with `null`. What it expects to find is what the page shows. */
  const set = (place: Place, issues: WhoChecks | null, pulls?: WhoChecks | null) => {
    const from = lineNow(lines, place)
    // Changing the issue reviewer keeps the pull request choice. Removing the line removes both.
    const to = { ...from, issues, pulls: issues === null ? null : pulls === undefined ? from.pulls : pulls }
    if (off !== undefined || (from.issues === issues && from.pulls === to.pulls)) return
    edit([{ what: { team: team.prefix }, changes: [{ field: 'who_checks', from: { ...from }, to }] }]).catch(quietly)
  }
  const nameOf = (place: Place) => {
    const project = projects.find(({ id }) => id === place.project)?.name ?? 'A project'
    if (place.project === null) return typeName(place.type ?? OTHERS)
    return place.type === null ? project : `${typeName(place.type)} in ${project}`
  }
  const pulls = (
    <>
      <div className="who-checks-pulls">
        <strong>Pull requests</strong>
        <Segments<WhoChecks | 'same'>
          label="Who checks pull requests"
          choices={pullChoices}
          value={own.pulls ?? 'same'}
          off={off}
          onChange={(to) => { set(own, own.issues, to === 'same' ? null : to) }}
        />
      </div>
      <p className="who-checks-note">Nonlinear saves this choice. It doesn’t start a review.</p>
    </>
  )
  return (
    <section className="who-checks" aria-labelledby={head}>
      <div className="who-checks-head">
        <h2 id={head}>{HEAD}</h2>
        <p>Applies to “Another agent”. “Checks” uses the requirements above. “You” always requires your review.</p>
      </div>
      <Segments label={HEAD} choices={whoChoices} value={own.issues ?? 'other_kind'} off={off} onChange={(to) => { set(own, to) }} />
      <p className="who-checks-note" data-loud={own.issues === 'nobody' || undefined}>
        {own.issues === 'nobody'
          ? '“Done” then only means that an agent said so.'
          : 'By default, an agent using a different kind of model reviews the work. If none is on shift, any other agent can review it. With “No review”, “Done” means only that an agent marked the work complete.'}
      </p>
      {reviewers ? reviewers(pulls) : pulls}
      <div className="who-checks-head who-checks-else">
        <div>
          <h2 id={more}>{ELSE}</h2>
          <p>The nearest counts: the type in this project, the project, the type in <Words>{team.name}</Words>, <Words>{team.name}</Words>.</p>
        </div>
        <Button icon="plus" off={off} label={`Add: ${ELSE}`} onPress={() => { setAdding(true) }}>Add…</Button>
      </div>
      <ul ref={list} className="team-list" aria-labelledby={more}>
        {others.map((line) => (
          <Other
            key={keyOf(line)}
            line={line}
            name={nameOf(line)}
            canChange={line.project === null || ofTeam === null || ofTeam.some(({ id }) => id === line.project)}
            color={projects.find(({ id }) => id === line.project)?.color}
            level={line.type === null ? undefined : ways.find(({ id }) => id === levelOf(line.type ?? OTHERS))}
            off={off}
            onChange={(issues, pulls) => { set(line, issues, pulls) }}
          />
        ))}
        {others.length === 0 && <li className="team-list-none">No exceptions yet. All projects and types of work use the setting above.</li>}
      </ul>
      {isAdding && <Adding team={team} projects={ofTeam} types={types} off={off} onClose={() => { setAdding(false) }} onAdd={set} />}
    </section>
  )
}

/** What a line is about, below its name. */
const abouts: Record<SetFor, string> = {
  team: '',
  project: 'Project · Every type of work',
  type: 'Type of work · Every project',
  type_in_project: 'Type of work in a project · The nearest',
}

interface OtherProps {
  canChange: boolean
  line: WhoChecksLine
  name: string
  color: string | null | undefined
  /** The level of proof that its type has by the rules above, if the line is about one type. */
  level: (typeof ways)[number] | undefined
  off: string | undefined
  onChange: (issues: WhoChecks | null, pulls?: WhoChecks | null) => void
}

/** One project or type of work that has another choice than its team. */
function Other({ line, name, color, level, canChange, off, onChange }: OtherProps) {
  return (
    <li className="team-line who-line" data-key={keyOf(line)}>
      <span className="who-line-mark">{line.project === null ? <Icon name="docs" size={16} color="mut" /> : <ProjectMark color={color} />}</span>
      <span className="who-line-where">
        <strong><Words>{name}</Words></strong>
        {!canChange && <span>This project has left the team. You can remove this exception. </span>}
        <span>{abouts[kindOf(line)]}</span>{' '}
        {line.issues === 'nobody' && level?.id !== 'checks' && <span className="who-line-loud">“Done” then only means that an agent said so.</span>}{' '}
        {/* The choice is for the level "Another agent". Whoever set another one for this type hears it. */}
        {level?.id === 'checks' && (
          <span>This type is at “Checks”. {line.issues === 'nobody' ? 'Another agent reviews the work if any requirement isn’t marked as met.' : 'Applies only if any requirement isn’t marked as met.'}</span>
        )}
        {level?.id === 'owner' && <span>Doesn’t count now: this type is at “You”.</span>}
      </span>
      <div className="who-reviewers">
        <div>
          <span aria-hidden="true">Finished issues</span>
          <Picker label={`Who checks: ${name}`} caret none="Who checks" choices={whoChoices} value={line.issues}
            isDisabled={!canChange} off={off} side="bottom end" onChange={(issues) => { onChange(issues) }} />
        </div>
        <div>
          <span aria-hidden="true">Pull requests</span>
          <Picker<WhoChecks | 'same'> label={`Who checks pull requests: ${name}`} caret none="Who checks" choices={pullChoices}
            value={line.pulls ?? 'same'} isDisabled={!canChange} off={off} side="bottom end"
            onChange={(to) => { onChange(line.issues, to === 'same' ? null : to) }} />
        </div>
      </div>
      <Button look="quiet" off={off} label={`Remove: ${name}`} onPress={() => { onChange(null) }}>Remove</Button>
    </li>
  )
}

/** The numbers that stand for "every project" and "every type" in the two lists. */
const EVERY = 0

interface AddingProps extends Pick<WhoProps, 'team' | 'types' | 'off'> {
  projects: Projects | null
  onClose: () => void
  onAdd: (place: Place, issues: WhoChecks) => void
}

/** A small window to give a project, a type of work, or a type in a project another choice. */
function Adding({ team, projects, types, off, onClose, onAdd }: AddingProps) {
  const [project, setProject] = useState(EVERY)
  const [type, setType] = useState(OTHERS)
  const [who, setWho] = useState<WhoChecks | null>(null)
  const place: Place = { project: project === EVERY ? null : project, type: type === OTHERS ? null : type }
  const isWhole = place.project === null && place.type === null
  const now = nearest(team.who_checks, place)
  const isThere = !isWhole && team.who_checks.some((line) => isSamePlace(line, place))
  const setFor: Record<SetFor, string> = {
    team: `all of ${team.name}`,
    type: 'this type in every project',
    project: 'the whole project',
    type_in_project: 'this type in this project',
  }
  return (
    <Dialog
      title={ELSE}
      width={520}
      isOpen
      onClose={onClose}
      actions={
        <>
          <Button onPress={onClose}>Cancel</Button>
          <Button
            look="primary"
            isDisabled={isWhole || who === null}
            off={off}
            onPress={() => {
              if (who !== null) onAdd(place, who)
              onClose()
            }}
          >
            {isThere ? 'Save changes' : 'Add exception'}
          </Button>
        </>
      }
    >
      <div className="team-new who-new">
        <Picker
          label="Project"
          showLabel
          look="field"
          size="medium"
          none="Every project"
          off={projects === null ? 'The list of projects isn’t available yet.' : undefined}
          choices={[{ id: EVERY, name: 'Every project' }, ...(projects ?? []).map(({ id, name }) => ({ id, name }))]}
          value={project}
          onChange={setProject}
        />
        <Picker
          label="Type of work"
          showLabel
          look="field"
          size="medium"
          none="Every type"
          choices={[{ id: OTHERS, name: 'Every type' }, ...types.map((id) => ({ id, name: typeName(id) }))]}
          value={type}
          onChange={setType}
        />
        <Picker label={HEAD} showLabel look="field" size="medium" none="Choose who checks" choices={whoChoices} value={who} onChange={setWho} />
        <p className="who-new-now" role="status">
          {isWhole
            ? `Choose a project, a type of work, or both. For all of ${team.name}, use the choice at the top of the page.`
            : `Now: ${whoName(now.who)} (set for ${setFor[now.from]}).`}
        </p>
      </div>
    </Dialog>
  )
}
