import type { Ref, RefObject } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { dayAt } from '../../parts/days.ts'
import { useGoesAway } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { Markdown } from '../../parts/markdown.tsx'
import { number } from '../../parts/number.ts'
import { Opens } from '../../parts/numbers.tsx'
import { WhileHere } from '../../parts/while-here.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import { OWNER, whoName } from '../issues/words.tsx'
import type { ProjectUpdate } from '../planning/made-of.ts'
import { HealthWord, SaidBy, type OnShowIssues } from '../planning/pieces.tsx'
import { capital, counted, lateWords, range } from '../planning/words.ts'

interface UpdateProps {
  today: string
  /** The project hasn't begun, so nobody asks for one. */
  isPlanned: boolean
  update: ProjectUpdate | null
  crew: readonly CrewView[]
  onShowIssues: OnShowIssues
  onWrite: () => void
  off: string | undefined
}

/** The three parts never mix: what somebody said about it, the words, and what was counted. */
export function Update({ ref, today, isPlanned, update, crew, onShowIssues, onWrite, off }: UpdateProps & { ref?: Ref<HTMLElement> }) {
  if (isPlanned && !update) {
    return (
      <section ref={ref} tabIndex={-1} aria-label="Latest update" className="update">
        <h2>No update yet</h2>
        <p className="update-later">Updates are asked for once the project runs.</p>
      </section>
    )
  }
  return (
    <section ref={ref} tabIndex={-1} aria-label="Latest update" className="update">
      <div className="update-head"><h2>Latest update</h2>{update && <span className="plan-quiet"><When at={update.at} form="day" /></span>}</div>
      {update
        ? <Said update={update} {...{ today, crew, onShowIssues }} />
        : <p className="plan-quiet">No update yet. One says in a few words how it is going, beside what Nonlinear counted.</p>}
      {/* One button for both, so that it keeps the focus. */}
      <WhileHere returnTo={(section) => section}>
        <Button off={off} onPress={onWrite}>{update ? 'Write the next one…' : 'Write the first one…'}</Button>
      </WhileHere>
    </section>
  )
}

function Said({ today, update, crew, onShowIssues }: Omit<UpdateProps, 'update' | 'isPlanned' | 'onWrite' | 'off'> & { update: ProjectUpdate }) {
  const { health, text, facts, late_steps: late = [], drafted_by, published_by } = update
  const isOwn = drafted_by === published_by
  const who = isOwn ? `Written by ${inside(drafted_by)}` : `Written by ${inside(drafted_by)}, published by ${inside(published_by)}`
  const days = range(dayAt(facts.from), dayAt(facts.to), today)
  return (
    <>
      <p><HealthWord health={health} size={17} /></p>
      {health === 'on_track' && late.map((step) => (
        <p key={step.id} className="update-late">
          <Icon name="calendar" size={17} color="prog" />
          <span>The step <strong><Words>{step.name}</Words></strong> {lateWords(step, today, 'date')}</span>
        </p>
      ))}
      <div className="update-text"><Markdown text={text} /></div>
      <p className="update-who plan-quiet">
        <Portrait name={whoName(drafted_by)} face={crew.find(({ name }) => name === drafted_by)?.portrait} owner={drafted_by === OWNER} size={20} silent />
        <span><Words>{who}</Words></span>
      </p>
      <div className="update-counted">
        <h3>Counted by Nonlinear, {days}</h3>
        <ul>
          {counted(facts).map(({ issues, what }) => (
            <li key={what}>
              {issues.length === 0 ? <><strong>0</strong> {what}</> : (
                <Opens label={`${number(issues.length)} ${what}, ${days}: show the issues`} onPress={() => { onShowIssues(issues, `${capital(what)}, ${days}`) }}><strong>{number(issues.length)}</strong> {what}</Opens>
              )}
            </li>
          ))}
        </ul>
      </div>
    </>
  )
}

/** Inside a sentence the owner is "you". */
const inside = (name: string) => (name === OWNER ? 'you' : name)

/** In a small window: one line above the steps. All of it stands further down. */
export function UpdateInShort({ update, whole }: { update: ProjectUpdate; whole: RefObject<HTMLElement | null> }) {
  // In a wider window it goes, and all of it stands beside the steps.
  const box = useGoesAway<HTMLElement>(() => whole.current)
  return (
    <section ref={box} aria-label="Latest update, in short" className="update-short">
      <HealthWord health={update.health} size={15} />
      <SaidBy said={{ health: update.health, by: update.published_by, at: update.at }} />
      <Button onPress={() => { whole.current?.focus() }}>Read the update</Button>
    </section>
  )
}
