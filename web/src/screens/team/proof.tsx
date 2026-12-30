import type { ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { Words } from '../../parts/long-words.tsx'
import { Segments } from '../../parts/segments.tsx'
import { Switch } from '../../parts/tick.tsx'
import type { TeamView } from '../../wire/TeamView.ts'
import type { FromStore } from '../panes/store.ts'

export interface ProofProps extends Pick<FromStore, 'edit'> {
  team: TeamView
  off?: string | undefined
}

const ways = [
  { id: 'checks', name: 'Checks', icon: 'check', says: 'Done as soon as its pull request is merged, if every line of “Done means” is shown to work.' },
  { id: 'agent', name: 'Another agent', icon: 'crew', says: 'Somebody looks who didn’t work on it, if possible with another AI.' },
  { id: 'owner', name: 'You', icon: 'person', says: 'Only you can say that it is done.' },
] as const satisfies readonly { id: string; name: string; icon: IconName; says: string }[]

/** Every other type of issue, as the server writes it. */
const OTHERS = '*'
const usual = [
  { id: 'docs', name: 'Docs', says: 'Texts and guides' },
  { id: 'chore', name: 'Chores', says: 'Tidying up, updates' },
  { id: 'bug', name: 'Bugs', says: 'Something is broken' },
  { id: 'feature', name: 'Features', says: 'Something new' },
] as const

const quietly = () => {
  // The window says what was refused, and the page shows what is there.
}

/** Who has to look before an issue of a team is done, by its type. */
export function Proof({ team, off, edit }: ProofProps) {
  const { proof_rules: rules, agents_check: isOn } = team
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
        <p className="settings-intro">Who has to look before an issue is done?</p>
        <div className="team-ways">
          {ways.map(({ id, name, icon, says }) => (
            <div key={id}>
              <h2><Icon name={icon} size={18} color="acc" />{name}</h2>
              <p>{says}</p>
            </div>
          ))}
        </div>
        <ul className="team-list" aria-label="Who has to look, by the type of an issue">
          {kinds.map(({ id, name, says }) => (
            <Line key={id} name={<Words>{name}</Words>} says={says}>
              <Segments label={`Who has to look: ${name}`} choices={ways.map((way) => ({ id: way.id, name: way.name }))} value={levelOf(id)} off={off} onChange={(to) => { change(id, to) }} />
            </Line>
          ))}
          <li className="team-line">
            <span className="team-line-means">With the label <strong>I want to see it</strong></span>
            <span className="team-line-shown">Always you</span>
          </li>
        </ul>
        <div className="team-each">
          <p>
            <strong>Agents check each other’s work</strong>
            <span>A waiting check comes before new work. If you turn this off, those checks wait for you.</span>
          </p>
          <Switch
            label="Agents check each other’s work"
            isSelected={isOn}
            off={off}
            onChange={(to) => {
              edit([{ what: { team: team.prefix }, changes: [{ field: 'agents_check', from: isOn, to }] }]).catch(quietly)
            }}
          >
            {isOn ? 'On' : 'Off'}
          </Switch>
        </div>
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
