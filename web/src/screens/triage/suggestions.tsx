import { useState, type ReactElement } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { LabelDot, PriorityMark, priorityName, ProjectMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem } from '../../parts/menu.tsx'
import { Refused } from '../../parts/refused.tsx'
import { FoundLine, foundMark } from '../issue/found-line.tsx'
import { Face, whoName } from '../issues/words.tsx'
import { useSending } from '../panes/sending.tsx'
import type { Suggestion, SuggestedField } from './made-of.ts'
import type { ShownProps } from './shown.tsx'

const fields: Record<SuggestedField, string> = { type: 'Type', project: 'Project', priority: 'Priority', labels: 'Label', owners: 'Owner' }

/** The value in words, with its mark. Nothing if it isn't there any more, such as a label that
    was taken away: then there is nothing left to suggest. */
function valueOf({ field, to }: Suggestion, known: ShownProps['known']): { mark: ReactElement | null; name: string } | undefined {
  switch (field) {
    case 'labels': {
      const label = known.labels.find(({ id }) => id === to)
      return label && { mark: <LabelDot color={label.color} />, name: label.name }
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

/** What Nonlinear counted among similar issues, and what an agent would set. One press takes
    one, another turns it down, and nothing changes before that. */
export function Suggestions({ issue, known, row, hrefOf, onSettle, off }: ShownProps) {
  const { send, stateOf } = useSending()
  /** The ones that the server has settled, and the page doesn't show so yet. */
  const [settled, setSettled] = useState<ReadonlySet<string>>(new Set())
  const [last, setLast] = useState<{ id: string; take: boolean } | null>(null)
  const list = useNextLine()
  const some = issue.suggestions.flatMap((one) => {
    const value = valueOf(one, known)
    return value ? [{ one, value }] : []
  })
  if (some.length === 0) return null
  const settle = (id: string, take: boolean) => {
    if (off !== undefined || settled.has(id)) return
    setLast({ id, take })
    send(id, async () => {
      await onSettle(issue.id, id, take)
    }, () => {
      setSettled((before) => new Set(before).add(id))
    })
  }
  return (
    <section className="triage-ideas" aria-labelledby={`suggestions-${issue.id}`}>
      <header>
        <h3 id={`suggestions-${issue.id}`}>Suggestions</h3>
        <span>Nothing changes until you press</span>
      </header>
      <ul ref={list}>
        {some.map(({ one, value: { mark, name } }) => {
          const { id, field, by, why } = one
          const isBusy = stateOf(id).isSending || settled.has(id)
          const what = `${fields[field]} ${name}`
          const isTaking = last?.id === id && last.take
          return (
            <li key={id} data-key={id} tabIndex={-1} aria-label={what}>
              <span className="triage-idea-by">
                {by === null ? <Icon name="same" size={19} color="acc" /> : <Portrait name={by} face={known.crew.find((somebody) => somebody.name === by)?.portrait} size={24} silent />}
              </span>
              <div className="triage-idea-words">
                <p className="triage-idea-what">
                  <span>{fields[field]}</span>
                  {mark}
                  <Words>{name}</Words>
                </p>
                <p className="triage-idea-why">
                  {'said' in why ? (
                    <Words>{`${by ?? 'Nonlinear'}: “${why.said}”`}</Words>
                  ) : (
                    <>
                      <Similar {...why.similar} row={row} hrefOf={hrefOf} /> have it.
                    </>
                  )}
                </p>
              </div>
              <span className="triage-idea-acts">
                <Button off={off} isPending={isBusy && isTaking} isDisabled={isBusy && !isTaking} label={`Use it: ${what}`} onPress={() => { settle(id, true) }}>
                  Use it
                </Button>
                <IconButton icon="close" iconSize={15} off={off} isPending={isBusy && !isTaking} isDisabled={isBusy && isTaking} label={`No, not this: ${what}`} onPress={() => { settle(id, false) }} />
              </span>
            </li>
          )
        })}
      </ul>
      <Refused what="Nothing was changed.">{last === null ? undefined : stateOf(last.id).problem}</Refused>
    </section>
  )
}

/** "4 of the 5 most similar issues", and which ones those are. */
function Similar({ of, have, ids, row, hrefOf }: { of: number; have: number; ids: readonly string[] } & Pick<ShownProps, 'row' | 'hrefOf'>) {
  return (
    <Menu label="The most similar issues" side="bottom start" width={430} button={<Button look="text">{`${String(have)} of the ${String(of)} most similar issues`}</Button>}>
      {ids.map((id) => {
        const one = row(id)
        return (
          <MenuItem key={id} text={one ? `${id} ${one.title}` : id} href={hrefOf(id)} {...(one && { icon: foundMark(one) })}>
            {one ? <FoundLine issue={one} /> : id}
          </MenuItem>
        )
      })}
    </Menu>
  )
}
