import { useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { ProjectMark } from '../../icons/marks.tsx'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Segments } from '../../parts/segments.tsx'
import { areOn, exceptionsOf, hasOwnList, numberAbove, numberAt, reviewsName, withNumber, type Exception } from '../../store/review-numbers.ts'
import { isSamePlace, lineNow, nearest, whoChoices, whoName, type Place } from '../../store/who-checks.ts'
import { same } from '../../store/shown.ts'
import type { Change } from '../../wire/Change.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import type { SetFor } from '../../wire/SetFor.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import type { WhoChecks } from '../../wire/WhoChecks.ts'
import type { FromStore } from '../panes/store.ts'
import { Section, Setting } from '../settings/section.tsx'
import { TeamPage } from './step.tsx'
import './settings.css'

type Projects = readonly Pick<ProjectView, 'id' | 'name' | 'color'>[]

export interface ProofProps extends Pick<FromStore, 'edit'> {
  team: TeamView
  /** "Review before pull requests". */
  reviewers?: ReactNode
  /** A project can still have a line after an import took this team off it. */
  projects?: Projects
  /** Which projects the team can choose for now. Null until the list arrives. */
  ofTeam?: Projects | null
  /** The types of work that issues of this team have, beside those that the page knows. */
  types?: readonly string[]
  off?: string | undefined
}

const ways = [{ id: 'checks', name: 'Checks' }, { id: 'agent', name: 'Another agent' }, { id: 'owner', name: 'You' }] as const

/** Every other type of issue, as the server writes it. */
const OTHERS = '*'
const usual = [
  { id: 'docs', name: 'Docs' },
  { id: 'chore', name: 'Chores' },
  { id: 'bug', name: 'Bugs' },
  { id: 'feature', name: 'Features' },
] as const

/** What the page calls a type of work: its own name for the usual ones, and else as it is written. */
const typeName = (type: string) => usual.find(({ id }) => id === type)?.name ?? type

const quietly = () => {
  // The window says what was refused, and the page shows what is there.
}

/** Who has to look before an issue of a team is done, by its type, and who checks an agent's work. */
export function Proof({ team, reviewers, projects = [], ofTeam = projects, types = [], off, edit }: ProofProps) {
  const { proof_rules: rules } = team
  const levelOf = (kind: string) => ways.find(({ id }) => id === (rules[kind] ?? rules[OTHERS]))?.id ?? 'agent'
  // A type that somebody else made a rule for has its line too.
  const own = Object.keys(rules).filter((kind) => kind !== OTHERS && !usual.some(({ id }) => id === kind)).sort()
  const kinds = [...usual, ...own.map((kind) => ({ id: kind, name: kind })), { id: OTHERS, name: 'Everything else' }]
  const change = (kind: string, to: string) => {
    if (off !== undefined || levelOf(kind) === to) return
    edit([{ what: { team: team.prefix }, changes: [{ field: 'proof_rules', from: rules, to: { ...(rules as Record<string, string>), [kind]: to } }] }]).catch(quietly)
  }
  return (
    <TeamPage place="team-proof">
      <Section name="What counts as done" setting="team-done" note="With “Checks,” Nonlinear checks the requirements when an agent finishes work or a qualifying pull request merges. If all are marked as met, the issue moves to Done. Otherwise, it moves to Needs a check.">
        {kinds.map(({ id, name }) => (
          <Setting key={id} name={name}>
            <Segments label={`Review requirement for ${name}`} choices={ways} value={levelOf(id)} off={off} onChange={(to) => { change(id, to) }} />
          </Setting>
        ))}
        <Setting name="Issues labeled “I want to see it”"><span>Always you</span></Setting>
      </Section>
      <WhoChecksHere reviewers={reviewers} team={team} projects={projects} ofTeam={ofTeam} types={[...new Set([...usual.map(({ id }) => id), ...own, ...types])]} levelOf={levelOf} off={off} edit={edit} />
    </TeamPage>
  )
}

// ---- Who checks an agent's work ----

const HEAD = 'Who checks an agent’s work'
const ELSE = 'Exceptions'
const keyOf = ({ project, type }: Place) => `${String(project ?? 0)} ${type ?? OTHERS}`

/** What kind of line it is, as the nearest one counts. */
const kindOf = ({ project, type }: Place): SetFor => (project !== null ? (type !== null ? 'type_in_project' : 'project') : type !== null ? 'type' : 'team')

interface WhoProps extends Pick<ProofProps, 'reviewers' | 'team' | 'off' | 'edit'> {
  projects: Projects
  ofTeam: Projects | null
  types: readonly string[]
  levelOf: (kind: string) => string
}

/** Pull requests go by what holds for finished issues, until somebody chooses something else. */
const pullChoices = (issues: WhoChecks) => [{ id: 'same', name: `Default · ${whoName(issues)}, from finished issues` }, ...whoChoices] as const

/** The one setting, on this page and nowhere else: the team's choice, and below it every project
    and type of work that has another one. */
function WhoChecksHere({ reviewers, team, projects, ofTeam, types, levelOf, off, edit }: WhoProps) {
  const [isAdding, setAdding] = useState(false)
  const list = useNextLine()
  const lines = team.who_checks
  const own = lineNow(lines, { project: null, type: null })
  const others = exceptionsOf(team, new Map(projects.map(({ id, name }) => [id, name])))
  /** One line gets another choice, or goes with `null`. What it expects to find is what the page shows.
      `count` is how many reviews come before a pull request there, and `null` goes by what is above. */
  const set = (place: Place, issues: WhoChecks | null, pulls?: WhoChecks | null, count?: number | null) => {
    if (off !== undefined) return
    const from = lineNow(lines, place)
    // Changing the issue reviewer keeps the pull request choice. Removing the line removes both.
    const to = { ...from, issues, pulls: issues === null ? null : pulls === undefined ? from.pulls : pulls }
    const changes: Change[] = from.issues === issues && from.pulls === to.pulls ? [] : [{ field: 'who_checks', from: { ...from }, to }]
    const list = count === undefined ? undefined : withNumber(team, place, count ?? undefined)
    if (list !== undefined && !same(list, team.reviewers ?? null)) changes.push({ field: 'reviewers', from: team.reviewers ?? null, to: list })
    if (changes.length) edit([{ what: { team: team.prefix }, changes }]).catch(quietly)
  }
  const nameOf = (place: Place) => {
    const project = projects.find(({ id }) => id === place.project)?.name ?? 'A project'
    if (place.project === null) return typeName(place.type ?? OTHERS)
    return place.type === null ? project : `${typeName(place.type)} in ${project}`
  }
  const issues = own.issues ?? 'other_kind'
  // Once every pull request is reviewed before it opens, this choice has nothing left to say.
  const reviews = team.reviewers?.rules ?? []
  const isPullsNeeded = !reviews.some((one) => one.project === null && one.on) || reviews.some((one) => !one.on)
  return (
    <>
      <Section name="Who may review" note="Choose who can review work set to “Another agent.” “Checks” uses the issue’s requirements. “You” always requires your review.">
        <Setting id="team-who-reviews" name={HEAD} wide hint={own.issues === 'nobody'
          ? 'With No review, an agent can mark the work done without another review.'
          : 'With “Different model if available,” any other eligible agent can review if no agent using a different model is on shift.'}>
          <Segments label={HEAD} choices={whoChoices} value={issues} off={off} onChange={(to) => { set(own, to) }} />
        </Setting>
        {isPullsNeeded && <Setting name="Pull requests" hint="This sets who may review. To start reviews automatically, turn on Review before pull requests.">
          <Picker<WhoChecks | 'same'> label="Who checks pull requests" look="plain" caret none="Who checks" side="bottom end" choices={pullChoices(issues)}
            value={own.pulls ?? 'same'} off={off} onChange={(to) => { set(own, own.issues, to === 'same' ? null : to) }} />
        </Setting>}
      </Section>
      {reviewers}
      <Section name={ELSE} setting="team-exceptions" bare
        note={<>Nonlinear uses the first matching rule. It checks the work type in the project, then the project, then the work type in <Words>{team.name}</Words>, then <Words>{team.name}</Words>.</>}
        end={<Button icon="plus" off={off} label="Add an exception" onPress={() => { setAdding(true) }}>Add…</Button>}>
        <ul ref={list} className="team-list" aria-label={ELSE}>
          {others.map((line) => (
            <Other
              key={keyOf(line)}
              line={line}
              name={nameOf(line)}
              team={team}
              canChange={line.project === null || ofTeam === null || ofTeam.some(({ id }) => id === line.project)}
              color={projects.find(({ id }) => id === line.project)?.color}
              level={line.type === null ? undefined : ways.find(({ id }) => id === levelOf(line.type ?? OTHERS))}
              off={off}
              onChange={(issues, pulls, count) => { set(line, issues, pulls, count) }}
            />
          ))}
          {others.length === 0 && <li className="team-list-none">No exceptions yet. All projects and work types use the team’s reviewer settings.</li>}
        </ul>
      </Section>
      {isAdding && <Adding team={team} projects={ofTeam} types={types} off={off} onClose={() => { setAdding(false) }} onAdd={set} />}
    </>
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
  team: TeamView
  line: Exception
  name: string
  color: string | null | undefined
  /** The level of proof that its type has by the rules above, if the line is about one type. */
  level: (typeof ways)[number] | undefined
  off: string | undefined
  onChange: (issues: WhoChecks | null, pulls?: WhoChecks | null, count?: number | null) => void
}

/** Stands for "as above" in the two lists of numbers. */
const ABOVE = -1
const numberChoices = (above: ReturnType<typeof numberAbove> | undefined, now = 0) => [
  ...(above === undefined ? [] : [{ id: ABOVE, name: `Default · ${reviewsName(above.count)}, from ${above.from}` }]),
  ...[...new Set([0, 1, 2, 3, now])].map((id) => ({ id, name: reviewsName(id) })),
]

/** One project or type of work that has another choice than its team. */
function Other({ team, line, name, color, level, canChange, off, onChange }: OtherProps) {
  // With reviews before pull requests, who may look at an open one says nothing here.
  const isReviewed = areOn(team, line.project)
  const count = numberAt(team, line)
  const hasList = hasOwnList(team, line)
  const above = nearest(team.who_checks.filter((one) => !isSamePlace(one, line)), line)
  const source = above.from === 'project' ? 'the project' : above.from === 'type' ? 'the type of work' : 'the team'
  return (
    <li className="team-line who-line" data-key={keyOf(line)}>
      <span className="who-line-mark">{line.project === null ? <Icon name="docs" size={16} color="mut" /> : <ProjectMark color={color} />}</span>
      <span className="who-line-where">
        <strong><Words>{name}</Words></strong>
        {!canChange && <span>This project has left the team. You can remove this exception. </span>}
        <span>{abouts[kindOf(line)]}</span>{' '}
        {line.issues === 'nobody' && level?.id !== 'checks' && <span className="who-line-loud">An agent can mark the work done without another review.</span>}{' '}
        {isReviewed && count === 0 && <span className="who-line-loud">Pull requests open without a review.</span>}{' '}
        {isReviewed && hasList && <span>This project has its own reviewers.</span>}{' '}
        {/* The choice is for the level "Another agent". Whoever set another one for this type hears it. */}
        {line.issues !== null && level?.id === 'checks' && (
          <span>This type is at “Checks”. {line.issues === 'nobody' ? 'Another agent reviews the work if any requirement isn’t marked as met.' : 'Applies only if any requirement isn’t marked as met.'}</span>
        )}
        {line.issues !== null && level?.id === 'owner' && <span>This exception doesn’t apply to finished issues while this type of work is set to “You.”</span>}
      </span>
      <div className="who-reviewers">
        <div>
          <span aria-hidden="true">Finished issues</span>
          {/* A line that is only about pull requests goes by the nearest one for finished issues. */}
          <Picker<WhoChecks | 'above'> label={`Who checks: ${name}`} caret none="Who checks"
            choices={line.issues === null || (isReviewed && count !== undefined && !hasList) ? [{ id: 'above', name: `Default · ${whoName(above.who)}, from ${source}` }, ...whoChoices] : whoChoices}
            value={line.issues ?? 'above'} isDisabled={!canChange} off={off} side="bottom end"
            // An old "No review" for pull requests goes with the line, so its number is written down first.
            onChange={(to) => { if (to === 'above') onChange(null, null, count); else onChange(to) }} />
        </div>
        <div>
          <span aria-hidden="true">{isReviewed ? 'Reviews before pull requests' : 'Pull requests'}</span>
          {isReviewed
            ? <Picker label={`Reviews before pull requests: ${name}`} caret none="Reviews"
                choices={numberChoices(hasList ? undefined : numberAbove(team, line), count)} value={count ?? ABOVE}
                isDisabled={!canChange} off={off} side="bottom end"
                onChange={(to) => { if (to === ABOVE) onChange(line.issues, line.pulls === 'nobody' ? null : line.pulls, null); else onChange(line.issues, undefined, to) }} />
            : <Picker<WhoChecks | 'same'> label={`Who checks pull requests: ${name}`} caret none="Who checks" choices={pullChoices(line.issues ?? above.who)}
                value={line.pulls ?? 'same'} isDisabled={!canChange || line.issues === null} off={off} side="bottom end"
                onChange={(to) => { onChange(line.issues, to === 'same' ? null : to) }} />}
        </div>
      </div>
      <Button look="quiet" off={off} label={`Remove: ${name}`} onPress={() => { onChange(null, null, hasList ? undefined : null) }}>Remove</Button>
    </li>
  )
}

/** The numbers that stand for "every project" and "every type" in the two lists. */
const EVERY = 0

interface AddingProps extends Pick<WhoProps, 'team' | 'types' | 'off'> {
  projects: Projects | null
  onClose: () => void
  onAdd: (place: Place, issues: WhoChecks | null, pulls: undefined, count: number | undefined) => void
}

/** A small window to give a project, a type of work, or a type in a project another choice. */
function Adding({ team, projects, types, off, onClose, onAdd }: AddingProps) {
  const [project, setProject] = useState(EVERY)
  const [type, setType] = useState(OTHERS)
  const [who, setWho] = useState<WhoChecks | null>(null)
  const [count, setCount] = useState(ABOVE)
  const place: Place = { project: project === EVERY ? null : project, type: type === OTHERS ? null : type }
  const isWhole = place.project === null && place.type === null
  const now = nearest(team.who_checks, place)
  const isReviewed = areOn(team, place.project)
  const reviews = numberAt(team, place)
  const isThere = !isWhole && (team.who_checks.some((line) => isSamePlace(line, place)) || (team.reviewers?.numbers ?? []).some((one) => isSamePlace(one, place)))
  const nothing = who === null && (!isReviewed || count === ABOVE)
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
            isDisabled={isWhole || nothing}
            off={off}
            onPress={() => {
              onAdd(place, who ?? lineNow(team.who_checks, place).issues, undefined, isReviewed && count !== ABOVE ? count : undefined)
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
        {isReviewed && !isWhole && (
          <Picker label="Reviews before pull requests" showLabel look="field" size="medium" none="Reviews"
            choices={[{ id: ABOVE, name: `Keep current setting · ${reviewsName(reviews ?? numberAbove(team, place).count)}` }, ...numberChoices(undefined)]} value={count} onChange={setCount} />
        )}
        <p className="who-new-now" role="status">
          {isWhole
            ? `Choose a project, a type of work, or both. For all of ${team.name}, use “Who may review” on this page.`
            : `Now: ${whoName(now.who)} (set for ${setFor[now.from]}).`}
        </p>
      </div>
    </Dialog>
  )
}
