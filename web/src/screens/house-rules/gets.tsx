import type { ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button } from '../../parts/button.tsx'
import { Leads } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import type { RulesTold } from '../../wire/RulesTold.ts'
import type { RuleTold } from '../../wire/RuleTold.ts'
import { CrewScreen } from '../crew/head.tsx'
import { countWords } from './composer.tsx'
import { choicesOf, countOf, keyOf, Mark, namedOf, type RulesKnown } from './who.tsx'
import './house-rules.css'

/** From here on the page says that long texts are followed worse. */
const LONG = 2000
const MANY = 10

export interface GetsProps {
  crew: number
  /** The project that it works in, or nothing for what it has now. */
  project: number | null
  told: RulesTold | undefined
  problem: string | undefined
  known: RulesKnown
  onCrew: (id: number) => void
  onProject: (id: number | null) => void
  /** Where the rules for this are changed. */
  hrefOf: (key: string) => string
  onCopy: (text: string) => void
  saved: ReactNode
}

/** What one agent gets, piece by piece and then word for word. */
export function Gets({ crew, project, told, problem, known, onCrew, onProject, hrefOf, onCopy, saved }: GetsProps) {
  const { name } = namedOf(`crew-${String(crew)}`, known)
  const pieces: { key: string; rules: RuleTold[] }[] = []
  for (const rule of told?.rules ?? []) {
    const key = keyOf(rule.because)
    const last = pieces.at(-1)
    if (last?.key === key) last.rules.push(rule)
    else pieces.push({ key, rules: [rule] })
  }
  const all = choicesOf(known, [])
  const count = countWords(told?.text ?? '')
  const rules = told?.rules.length ?? 0
  return (
    <CrewScreen page="rules" isLoading={!told && problem === undefined} action={saved}>
      <Scroller label={`What ${name} gets`} className="house">
        <div className="house-inside house-gets-page">
          <div className="house-way">
            <Leads href={hrefOf(`crew-${String(crew)}`)} className="house-back">Rules · <Words>{name}</Words></Leads>
            <Icon name="chevron" size={13} color="mut" />
            <h2>What <Words>{name}</Words> gets</h2>
          </div>
          <div className="house-pick">
            <Picker
              label="Agent" none="Choose an agent" caret width={280} search="Find an agent"
              choices={all.filter(({ id }) => id.startsWith('crew-')).map(({ id, name: called, icon }) => ({ id, name: called, ...(icon && { icon }) }))}
              value={`crew-${String(crew)}`} onChange={(key) => { onCrew(Number(key.slice(5))) }}
            />
            <Picker
              label="Working on" none="Current issues" caret width={300} search="Find a project"
              choices={[
                { id: 'now', name: 'Current issues', icon: 'board' },
                ...known.projects.map(({ id }) => ({ id: `project-${String(id)}`, ...namedOf(`project-${String(id)}`, known) })),
              ]}
              value={project === null ? 'now' : `project-${String(project)}`}
              onChange={(key) => { onProject(key === 'now' ? null : Number(key.slice(8))) }}
            />
            <span className="house-fill" />
            {told && told.text !== '' && <Button icon="link" onPress={() => { onCopy(told.text) }}>Copy all</Button>}
          </div>
          {problem !== undefined && <p role="alert">{problem}</p>}
          {told?.last_model !== undefined && (
            <p>
              In its last conversation, <Words>{name}</Words> used <Words>{told.last_model}</Words>. This preview uses that model’s rules. The agent may use a different model next time.
            </p>
          )}
          {told && (told.text === '' ? (
            <div className="house-card house-none">None of your rules apply here.</div>
          ) : (
            <>
              <p className="house-sum">
                <strong>{countOf(rules)}, about {count.toLocaleString('en-US')} {count === 1 ? 'word' : 'words'}.</strong> Agents get rules when they start and in each issue brief.
                {(count >= LONG || rules >= MANY) && ' Agents follow long instructions less closely. Try shortening or removing some rules.'}
                {told.not_at_start > 0 && ` ${countOf(told.not_at_start)} ${told.not_at_start === 1 ? 'doesn’t' : 'don’t'} fit at startup. Nonlinear tells the agent to run “non rules” to read them all.`}
              </p>
              <ul className="house-card house-pieces" aria-label="Rules that apply">
                {pieces.map(({ key, rules: its }) => {
                  const { name: whose, icon } = namedOf(key, known)
                  const words = its.reduce((sum, one) => sum + countWords(one.words), 0)
                  return (
                    <li key={key}>
                      <div className="house-from">
                        <Mark icon={icon} />
                        <div>
                          <h3><Words>{whose}</Words></h3>
                          <span>{countOf(its.length)}, {words.toLocaleString('en-US')} {words === 1 ? 'word' : 'words'}</span>
                          <Leads href={hrefOf(key)} className="house-change">Change<span className="unseen"> the rules for {whose}</span></Leads>
                        </div>
                      </div>
                      <div>{its.map((one) => <p key={one.id} className="house-said"><Words>{one.words}</Words></p>)}</div>
                    </li>
                  )
                })}
              </ul>
              <section className="house-part" aria-label="Word for word">
                <div className="house-head"><h2>Word for word</h2></div>
                <p className="house-card house-exact"><Words>{told.text}</Words></p>
              </section>
            </>
          ))}
          <p className="house-besides">
            <Icon name="folder" size={15} />
            <span>Each issue brief also includes the project’s “How to work here”. The agent’s program reads repository files such as AGENTS.md too.</span>
          </p>
        </div>
      </Scroller>
    </CrewScreen>
  )
}
