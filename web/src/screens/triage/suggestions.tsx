import { activeScreen } from '../../parts/panes/active.ts'
import { useLayoutEffect, useRef, useState, type ReactElement } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { LabelDot, labelName, priorities, PriorityMark, priorityName, ProjectMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { Button } from '../../parts/button.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { useNextLine } from '../../parts/lines.ts'
import { TextLink } from '../../parts/link.tsx'
import { listed } from '../../parts/listed.ts'
import { Words } from '../../parts/long-words.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Popup } from '../../parts/popup.tsx'
import { Refused } from '../../parts/refused.tsx'
import { FoundLine, foundMark } from '../issue/found-line.tsx'
import { Face, whoName } from '../issues/words.tsx'
import { useSendingTold } from '../panes/sending.tsx'
import type { Suggestion, SuggestedField } from './made-of.ts'
import type { Seen } from './seen.ts'
import type { ShownProps } from './shown.tsx'
import { isOfTeam } from '../issues/of-team.ts'

const fields: Record<SuggestedField, string> = { type: 'Type', project: 'Project', priority: 'Priority', labels: 'Label', owners: 'Owner' }

/** The value in words, with its mark. Nothing if it isn't there any more, such as a label that
    was taken away: then there is nothing left to suggest. */
function valueOf({ field, to }: Pick<Suggestion, 'field' | 'to'>, known: ShownProps['known']): { mark: ReactElement | null; name: string } | undefined {
  switch (field) {
    case 'labels': {
      const label = known.labels.find(({ id }) => id === to)
      return label && { mark: <LabelDot color={label.color} />, name: labelName(label) }
    }
    case 'project': {
      const project = known.projects.find(({ id }) => id === to)
      return project && { mark: <ProjectMark color={project.color} size={15} />, name: project.name }
    }
    case 'priority': return typeof to === 'number' ? { mark: <PriorityMark level={to} size={15} silent />, name: priorityName(to) } : undefined
    case 'owners': return typeof to === 'string' ? { mark: <Face name={to} known={{ teams: [], ...known }} size={18} />, name: whoName(to) } : undefined
    case 'type': return typeof to === 'string' ? { mark: <Icon name="shape" size={15} />, name: to } : undefined
  }
}

/** What stands in a field now, in words. */
function standsThere(issue: ShownProps['issue'], field: SuggestedField, known: ShownProps['known']): string {
  const now = issue[field]
  const names = (Array.isArray(now) ? now : [now]).flatMap((to) => valueOf({ field, to }, known)?.name ?? [])
  return names.length === 0 ? 'nothing' : listed(names)
}

/** What was pressed at one suggestion. `isDone`: the server has it, and the page doesn't show
    that yet. */
interface Pressed {
  take: boolean
  isDone: boolean
}

/** What Nonlinear counted among similar issues, and what an agent would set. One press takes
    one, another turns it down, and nothing changes before that. If something else stands in the
    field by now than what was seen, the server says no, and that is said at this suggestion. */
export function Suggestions({ issue, team, types, known, row, hrefOf, onSettle, onRelate, off, seen }: ShownProps & { seen: Seen }) {
  const { send, stateOf } = useSendingTold()
  /** What stands there now, where the owner was told instead of sending it. */
  const [told, setTold] = useState<Readonly<Record<string, string>>>({})
  const [changes, setChanges] = useState<Readonly<Record<string, string | number>>>({})
  const [pressed, setPressed] = useState<Readonly<Record<string, Pressed>>>({})
  // One that is gone can come back, after an Undo for example. Then it is a new one.
  if (Object.keys(pressed).some((id) => !issue.suggestions.some((one) => one.id === id))) {
    setPressed(Object.fromEntries(Object.entries(pressed).filter(([id]) => issue.suggestions.some((one) => one.id === id))))
  }
  const list = useNextLine()
  const some = issue.suggestions.flatMap((one) => {
    const value = valueOf(one, known)
    const to = changes[one.id] ?? one.to
    const chosen = to === one.to ? value : valueOf({ ...one, to }, known)
    return value && chosen ? [{ one: { ...one, to }, value, chosen }] : []
  })
  /** Which suggestions still have a row that will show an inline refusal when an answer comes. */
  const shownIds = useRef<ReadonlySet<string>>(new Set())
  useLayoutEffect(() => {
    shownIds.current = new Set(some.filter(({ one: { id } }) => pressed[id] !== undefined && told[id] === undefined).map(({ one: { id } }) => id))
    return () => {
      shownIds.current = new Set()
    }
  })
  if (!onSettle || some.length === 0) return null
  const settle = ({ id, field, to }: Suggestion, name: string, take: boolean) => {
    if (off !== undefined || pressed[id]?.isDone || stateOf(id).isSending) return
    // Something else stands there than what was seen. So the owner reads that first.
    if (take && seen.isOther(field)) {
      seen.told(field)
      const isList = field === 'labels' || field === 'owners'
      setTold({ ...told, [id]: `${fields[field]} is ${standsThere(issue, field, known)} now. Press “Use it” again to ${isList ? `add ${name}` : `change that to ${name}`}.` })
      return
    }
    setTold(Object.fromEntries(Object.entries(told).filter(([one]) => one !== id)))
    setPressed((before) => ({ ...before, [id]: { take, isDone: false } }))
    shownIds.current = new Set([...shownIds.current, id])
    const from = seen.fromOf(field)
    const what = `${fields[field]} ${name}`
    send(id, {
      no: take ? `${what} wasn’t set on ${issue.id}.` : `The suggestion “${what}” is still on ${issue.id}.`,
      isSeen: () => shownIds.current.has(id),
    }, async () => {
      const changed = changes[id]
      await onSettle({ id: issue.id, suggestion: id, take, from, ...(take && changed !== undefined && { changed }) })
      if (take) seen.chose(field, field === 'labels' || field === 'owners' ? { add: [to], remove: [] } : to)
    }, () => {
      setPressed((before) => (before[id] ? { ...before, [id]: { take, isDone: true } } : before))
    })
  }
  return (
    <section className="triage-ideas" aria-labelledby={`suggestions-${issue.id}`}>
      <header>
        <h3 id={`suggestions-${issue.id}`}>Suggestions</h3>
        <span>Choose “Use it” to apply a suggestion.</span>
      </header>
      <ul ref={list}>
        {some.map(({ one, value, chosen: { name } }) => {
          const { id, field, by, why } = one
          const { isSending, problem } = stateOf(id)
          const isBusy = isSending || pressed[id]?.isDone === true
          const isTaking = pressed[id]?.take === true
          const what = `${fields[field]} ${name}`
          return (
            <li key={id} data-key={id} tabIndex={-1} aria-label={what}>
              <span className="triage-idea-by">
                {by === null ? <Icon name="same" size={19} color="acc" /> : <Portrait name={by} face={known.crew.find((somebody) => somebody.name === by)?.portrait} size={24} silent />}
              </span>
              <div className="triage-idea-words">
                <p className="triage-idea-what">
                  <span>{fields[field]}</span>
                  {value.mark}
                  <Words>{value.name}</Words>
                </p>
                <p className="triage-idea-why">
                  {'said' in why ? (
                    <Words>{`${by ?? 'Nonlinear'}: “${why.said}”`}</Words>
                  ) : (
                    <>
                      This value appears on <Similar {...why.similar} {...{ issue, row, hrefOf, onRelate, off }} />.
                    </>
                  )}
                </p>
                {name !== value.name && <p className="triage-idea-what"><span>Your choice</span><Words>{name}</Words></p>}
                {told[id] === undefined ? <Refused what="Nothing was changed.">{pressed[id] ? problem : undefined}</Refused> : <Refused what="">{told[id]}</Refused>}
                <span className="triage-idea-acts">
                  <Button off={off} isPending={isBusy && isTaking} isDisabled={isBusy && !isTaking} label={`Use it, ${what}`} onPress={() => { settle(one, name, true) }}>
                    Use it
                  </Button>
                  <Popup label={`Change ${fields[field]}`} side="bottom start" width={270}
                    button={<Button off={off} isDisabled={isBusy} label={`Change it, ${what}`}>Change it</Button>}>
                    {(close) => (
                      <Picker<string | number> label={fields[field]} look="field" showLabel none="Choose a value" off={off}
                        value={typeof one.to === 'number' || typeof one.to === 'string' ? one.to : null}
                        choices={choices(field, known, team.prefix, types)}
                        onChange={(to) => {
                          setTold((was) => Object.fromEntries(Object.entries(was).filter(([key]) => key !== id)))
                          setChanges((was) => ({ ...was, [id]: to }))
                          close()
                        }} />
                    )}
                  </Popup>
                  <Button off={off} isPending={isBusy && !isTaking} isDisabled={isBusy && isTaking} label={`Leave it, ${what}`} onPress={() => { settle(one, name, false) }}>
                    Leave it
                  </Button>
                </span>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function choices(field: SuggestedField, known: ShownProps['known'], team: string, types: readonly string[]) {
  switch (field) {
    case 'type': return types.map((id) => ({ id, name: id }))
    case 'project': return known.projects.filter((one) => isOfTeam(one, team)).map(({ id, name }) => ({ id, name }))
    case 'labels': return known.labels.filter((one) => one.team === null || one.team === team).map((one) => ({ id: one.id, name: labelName(one) }))
    case 'owners': return [{ id: 'owner', name: 'You' }, ...known.crew.map(({ name }) => ({ id: name, name }))]
    case 'priority': return priorities.filter((id) => id !== 0).map((id) => ({ id, name: priorityName(id) }))
  }
}

type SimilarProps = { of: number; have: number; ids: readonly string[] } & Pick<ShownProps, 'issue' | 'row' | 'hrefOf' | 'onRelate' | 'off'>

/** "4 of the 5 most similar issues", and which ones those are. Each can be linked to this one. */
function Similar({ of, have, ids, issue, row, hrefOf, onRelate, off }: SimilarProps) {
  return (
    <Popup label="Similar issues" side="bottom start" width={470} button={<Button look="text">{`${String(have)} of the ${String(of)} most similar issues`}</Button>}>
      <ul className="triage-similar" aria-label="Similar issues">
        {ids.map((id) => {
          const one = row(id)
          const isLinked = issue.links.some((link) => link.issue === id)
          return (
            <li key={id} data-similar={id}>
              {one && foundMark(one)}
              <div>
                <TextLink href={hrefOf(id)}>{one ? <FoundLine issue={one} /> : id}</TextLink>
                {!isLinked && onRelate && <Relate id={id} off={off} no={`${issue.id} and ${id} aren’t linked.`} onRelate={() => onRelate(issue.id, id)} />}
                <p className="triage-linked" role="status">{isLinked && 'Issues linked'}</p>
              </div>
            </li>
          )
        })}
      </ul>
    </Popup>
  )
}

/** Links one of them. Once it is linked, its own link has the focus. */
function Relate({ id, no, off, onRelate }: { id: string; no: string; off: string | undefined; onRelate: () => Promise<unknown> }) {
  const { send, stateOf } = useSendingTold()
  const { isSending, problem } = stateOf(id)
  const box = useGoesAway<HTMLDivElement>(() => activeScreen().querySelector<HTMLElement>(`[data-similar="${CSS.escape(id)}"] .link`), () => true)
  return (
    <div ref={box}>
      <Button
        look="text"
        size="small"
        off={off}
        isPending={isSending}
        label={`${id}: related to this issue`}
        onPress={() => {
          send(id, { no }, onRelate)
        }}
      >
        Related to this issue
      </Button>
      <Refused what="Issues aren’t linked.">{problem}</Refused>
    </div>
  )
}
