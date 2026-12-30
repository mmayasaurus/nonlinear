import { useState } from 'react'
import { FromOutside } from '../../icons/marks.tsx'
import { Button } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import { Picker } from '../../parts/picker.tsx'
import { hasWords } from '../../parts/plain.ts'
import { Tick } from '../../parts/tick.tsx'
import type { PracticeChoices } from '../../wire/PracticeChoices.ts'
import type { PracticeName } from '../../wire/PracticeName.ts'
import type { PracticeTeam } from '../../wire/PracticeTeam.ts'
import type { StatusKind } from '../../wire/StatusKind.ts'
import { AsNamed } from '../said/folder-name.tsx'
import { asOneLine } from '../said/folders.ts'
import { counted } from '../said/said.ts'
import { Foot, security, type PracticeProps } from './parts.tsx'

// Keep only a few pickers on the page, even when the workspace has hundreds of people.
function useMatches<T>(items: T[], label: string, words: (one: T) => string) {
  const [typed, type] = useState('')
  const [limit, setLimit] = useState(12)
  const matches = items.filter((one) => hasWords(words(one), typed))
  return {
    search: <Field label={label} icon="search" look="medium" value={typed} onChange={(text) => { type(text); setLimit(12) }} />,
    matches,
    shown: matches.slice(0, limit),
    more: matches.length === 0 ? <p role="status">No matches. Try another name.</p> : matches.length > 12 &&
      <Button again look="text" onPress={() => { setLimit(limit >= matches.length ? 12 : limit + 12) }}>
        {limit >= matches.length ? 'Show fewer' : 'Show more'}
      </Button>,
  }
}

type Step = Pick<PracticeProps, 'off' | 'pending'>

export function Teams({ teams, back, start, off, pending }: Step & {
  teams: PracticeTeam[]
  back: () => void
  start: (ids: string[]) => void
}) {
  const [picked, pick] = useState<string[]>([])
  const { search, shown, matches, more } = useMatches(teams, 'Find a team', (one) => one.key + ' ' + one.name)
  const selected = new Set(picked)
  const issues = teams.reduce((total, one) => total + (selected.has(one.id) ? one.issue_count : 0), 0)
  return <>
    <h2>Choose which teams to copy into Practice</h2>
    {search}
    <section className="practice-list">
      <div className="practice-line">
        <h3>{counted(teams.length, 'team')} your key can see</h3>
        <Button look="text" isDisabled={!matches.length} onPress={() => { pick([...new Set([...picked, ...matches.map((one) => one.id)])]) }}>
          {teams.length === matches.length ? 'Select all' : 'Select all matches'}
        </Button>
        <Button look="text" onPress={() => { pick([]) }}>Clear</Button>
      </div>
      {shown.map((one) => (
        <div key={one.id} data-key={one.id} className="practice-line" data-picked={selected.has(one.id) || undefined}>
          <Tick label={asOneLine(one.key + ' · ' + one.name)} isSelected={selected.has(one.id)}
            onChange={(on) => { pick(on ? [...picked, one.id] : picked.filter((id) => id !== one.id)) }} />
          {one.outside && <FromOutside />}
          <strong>{counted(one.issue_count, 'issue')}</strong>
        </div>
      ))}
      {more}
    </section>
    <p>Archived issues come too. Issues in Linear’s trash stay there and are counted separately.</p>
    <div className="practice-box">
      <h3>Is a team missing?</h3>
      <p>Check which teams the key can see. Add the team in Linear or make another key.</p>
      <div className="practice-line">
        <Button look="text" href={security}>Open Linear’s Security &amp; Access</Button>
        <Button onPress={back}>Use a different key</Button>
      </div>
    </div>
    <Foot note={`${counted(picked.length, 'team')} chosen · ${counted(issues, 'issue')}`}>
      <Button onPress={back} isPending={pending}>Back</Button>
      <Button look="primary" off={off} isDisabled={!picked.length} isPending={pending} onPress={() => { start(picked) }}>Continue</Button>
    </Foot>
  </>
}

const meanings = [
  { id: 'progress', name: 'In progress' },
  { id: 'review', name: 'In review' },
  { id: 'needs_check', name: 'Needs a check' },
] as const

function Name({ one, all }: { one: PracticeName; all: PracticeName[] }) {
  return <div>
    <strong><AsNamed>{one.name}</AsNamed></strong> {one.outside && <FromOutside />}
    {one.team && <p><AsNamed>{one.team}</AsNamed></p>}
    {all.some((other) => other.name === one.name && other.id !== one.id) && <p><AsNamed>{one.id}</AsNamed></p>}
  </div>
}

export function Who({ choose, crew, send, off, pending }: Pick<PracticeProps, 'crew' | 'send'> & Step & { choose: PracticeChoices }) {
  const { people, started, groups, suggested } = choose
  const [value, set] = useState(suggested)
  const { search, shown, more } = useMatches(people, 'Find a person', (one) => one.name + ' ' + one.id)
  const [options, show] = useState(false)
  const missing = started.filter(({ id }) => !Object.hasOwn(value.started, id)).length
  const choices = [
    { id: 'name', name: 'Stay a name only' }, { id: 'me', name: 'You' },
    ...crew.map((name) => ({ id: 'crew-' + name, name })),
  ]
  const groupChoices = [{ id: '', name: 'No group' }, ...groups.map(({ id, name, team }) => ({
    id, name: asOneLine(name), note: asOneLine(team ?? id),
  }))]
  return <>
    <h2>Who is who, and what statuses mean</h2>
    <p>Check the suggestions. Everyone else stays a name on what they wrote.</p>
    <section className="practice-list">
      <h3>People · {people.length} found</h3>
      {search}
      {shown.map((one) => {
        const id = one.id
        const assigned = Object.hasOwn(value.crew, id) ? value.crew[id] : undefined
        return <div key={id} data-key={id} className="practice-line">
          <Name one={one} all={people} />
          {suggested.me === id && value.me === id && <span>Suggested</span>}
          <Picker label={'Who is ' + asOneLine(one.name)} choices={choices} none="Stay a name only" caret
            value={value.me === id ? 'me' : assigned === undefined ? 'name' : 'crew-' + assigned}
            onChange={(to) => {
              const next = Object.fromEntries(Object.entries(value.crew).filter(([person]) => person !== id))
              set({ ...value, me: to === 'me' ? id : value.me === id ? null : value.me,
                crew: to.startsWith('crew-') ? { ...next, [id]: to.slice(5) } : next })
            }} />
        </div>
      })}
      {more}
    </section>
    <section className="practice-list">
      <h3>Statuses · {started.length} of Linear’s “Started” kind</h3>
      {started.map((one) => (
        <div key={one.id} data-key={one.id} className="practice-line">
          <Name one={one} all={started} />
          {Object.hasOwn(suggested.started, one.id) && suggested.started[one.id] === value.started[one.id] && <span>Suggested</span>}
          <Picker<StatusKind> label={asOneLine(one.name)} choices={meanings} none="Choose what it means" caret
            value={Object.hasOwn(value.started, one.id) ? value.started[one.id] ?? null : null}
            onChange={(to) => { set({ ...value, started: { ...value.started, [one.id]: to } }) }} />
        </div>
      ))}
    </section>
    {groups.length > 0 && <>
      <Button look="text" aria-expanded={options} onPress={() => { show(!options) }}>More options · Label groups for Type and Area</Button>
      {options && <div className="practice-box">
        <FromOutside />
        {(['type_group', 'area_group'] as const).map((key) => (
          <Picker key={key} label={key === 'type_group' ? 'Type' : 'Area'} showLabel choices={groupChoices}
            none="No group" value={value[key] ?? ''} onChange={(id) => { set({ ...value, [key]: id || null }) }} />
        ))}
      </div>}
    </>}
    <Foot note={missing ? `Choose a meaning for ${counted(missing, 'status', 'statuses')}.` : 'Your team’s names stay as they are.'}>
      <Button off={off} isPending={pending} onPress={() => { send('practice_stop') }}>Stop</Button>
      <Button look="primary" off={off} isDisabled={missing > 0} isPending={pending} onPress={() => { send({ practice_choose: value }) }}>Fill Practice</Button>
    </Foot>
  </>
}
