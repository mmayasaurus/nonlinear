import { useEffect } from 'react'
import { Segments } from '../../parts/segments.tsx'
import { useAllDrafts, useAnswer, useBasics, useDrafts, useNotNow, useStore } from '../../store/hooks.tsx'
import type { IssueTemplate } from '../../wire/IssueTemplate.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import type { Answered } from '../../store/store.ts'
import type { InSettings } from '../../wire/InSettings.ts'
import { Problem } from '../panes/sending.tsx'
import { TeamStep } from '../team/step.tsx'
import { useChoices } from '../issue/screen.tsx'
import { crewOf } from '../new/draft.ts'
import { useWords } from '../shell/router.tsx'
import { useKept } from '../shell/around.ts'
import { useUndoing } from '../shell/undoing.tsx'
import type { TemplateView } from './made-of.ts'
import { Templates, type TemplatesProps } from './templates.tsx'
import { emptyShape } from './words.ts'

export function useTemplates(team: string | null) {
  return useAnswer(team === '' ? undefined : { templates: { team } }, { parts: ['teams', 'trash'] })
}

export function useSaveTemplate() {
  const store = useStore()
  const undoing = useUndoing()
  return (from: IssueTemplate | null, to: IssueTemplate, old?: readonly TemplateView[]) => {
    const replace = old?.length ? old.map(({ id, name, default_for }): [number, string, TemplateView['default_for']] => [id, name, default_for]) : undefined
    const { answer } = store.send({ owner: { save_template: { from, to, ...(replace && { replace }) } } }, (saved) => {
      if (saved) undoing.changed(from ? 'Template updated.' : 'Template saved.', saved.events, [])
    })
    undoing.sent(answer)
    return answer
  }
}

export function LiveTemplates({ team, tabs, counts }: { counts: Answered<InSettings>; team: TeamView; tabs: TemplatesProps['tabs'] }) {
  const store = useStore()
  const off = useNotNow()
  const basics = useBasics()
  const undoing = useUndoing()
  const { types } = useChoices({ team: team.prefix })
  const [target, setTarget] = useWords('template')
  const [group] = useWords('scope')
  const initial = group === 'all' ? 'all' : 'team'
  const [keptScope, setScope] = useKept<'team' | 'all'>('scope', initial)
  const scope = target ? initial : keptScope
  const known = scope === 'team'
    ? { ...basics, crew: crewOf(basics.crew, team.prefix) }
    : { ...basics, projects: [], labels: basics.labels.filter((one) => one.team === null) }
  const [keptOpen, onOpen] = useKept<number | null>(scope, null)
  const open = target ? (/^\d+$/.test(target) ? Number(target) : null) : keptOpen
  const { answer, problem } = useTemplates(team.prefix)
  const save = useSaveTemplate()
  useEffect(() => {
    if (!target || !answer || !counts.answer) return
    setScope(scope)
    onOpen(open)
    setTarget('')
  }, [target, answer, counts.answer, setTarget, scope, setScope, open, onOpen])
  if (!answer || !counts.answer) return (
    <TeamStep team={team} tabs={tabs} name="Templates" width={960}>
      {problem || counts.problem ? <Problem>{problem ?? counts.problem}</Problem> : <p role="status">Loading templates…</p>}
    </TeamStep>
  )
  const uses = new Map(counts.answer.templates.map(({ id, issues }) => [id, issues]))
  const prefix = scope === 'team' ? team.prefix : null
  const templates = answer.filter((one) => one.team === prefix).map(({ id, name, shape }) => ({
    id, name, body: { issue: { ...emptyShape, ...shape } }, default_for: shape.default_for, used: uses.get(id) ?? 0,
  }))
  const saved = ({ id, name, body, default_for }: TemplateView): IssueTemplate => {
    if (!('issue' in body)) throw new Error('Choose an issue template.')
    const { title, description, kind, priority, labels, owner, project, done_means } = body.issue
    return { id, name, team: prefix, shape: { title, description, kind, priority, owner, project, labels: [...labels], done_means: [...done_means], default_for } }
  }
  return <Templates key={scope} resumeNew={target === 'new'} shared={scope === 'all'} {...{ team, tabs, open, onOpen, types, templates, known, off, useAllDrafts, useDrafts }} estimates={[]} write={store.write}
    scope={<Segments label="Use templates in" value={scope} choices={[{ id: 'team', name: 'This team' }, { id: 'all', name: 'All teams' }]} onChange={setScope} />}
    onSave={(to, from, replace) => save(saved(from), saved(to), replace)}
    onNew={(name) => save(null, saved({ id: 0, name, default_for: 'nobody', used: 0, body: { issue: emptyShape } })).then(({ id }) => id)}
    onTrash={(id) => {
      const { answer } = store.send({ owner: { trash: [{ kind: 'template', id: String(id) }] } }, (events) => {
        if (events) undoing.changed('Moved the template to Trash.', events, [])
      })
      undoing.sent(answer)
      return answer
    }} />
}
