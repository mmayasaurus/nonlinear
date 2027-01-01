import { useMemo, useState } from 'react'
import { PageHead, type PageTab } from '../../parts/page-head.tsx'
import { Refused } from '../../parts/refused.tsx'
import { useAnswer, useBasics, useDrafts, useNotNow, useRows, useSend, useStore } from '../../store/hooks.tsx'
import type { OwnField } from '../../wire/OwnField.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { useFinished, withFinished } from '../issues/finished.ts'
import { showThere } from '../issues/kept-view.ts'
import { usualView, type Condition, type OwnBy } from '../issues/view.ts'
import { useGo } from '../shell/router.tsx'
import { IssuesBehind } from '../usage/behind.tsx'
import { aboutOf } from '../panes/store.ts'
import { addressOf } from '../shell/screen.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { readField } from '../table/field-draft.ts'
import { FieldNew } from '../table/field-new.tsx'
import { moved } from './field-values.ts'
import { TeamFields } from './team-fields.tsx'

export function useFields(team?: string) {
  const { crew, retired } = useBasics()
  const { answer, problem } = useAnswer(team === '' ? undefined : { fields: { team: team ?? null } }, { parts: ['fields', 'teams', 'trash'] })
  const fields = useMemo(() => (answer ?? []).filter((f) => team !== undefined || f.team === null).map((f) => f.kind !== 'person' ? f : {
    ...f,
    choices: [{ id: 0, name: 'You' }, ...crew, ...retired].map(({ id, name }, position) => ({ id, name, position, color: 'mut', retired: position > crew.length })),
  }), [answer, team, crew, retired])
  return { fields, problem, loading: answer === undefined }
}

export function useFieldEditor(team: TeamView, fields: readonly Pick<OwnField, 'position' | 'name'>[]) {
  const off = useNotNow()
  const undoing = useUndoing()
  const writing = useDrafts(aboutOf({ team: team.prefix }))
  const text = writing.drafts['new-field']?.text
  const draft = readField(text)
  const sending = useSend(undoing.sent)
  const [open, set] = useState(false)
  const save = (field: OwnField) => {
    const save_field = field.kind === 'person' ? { ...field, choices: [] } : field
    sending.send({ owner: { save_field } }, (reply) => {
      if (!reply) return
      undoing.changed('Saved the field.', reply[1], [])
      if (!field.id) {
        if (text) writing.putAway('new-field', text)
        set(false)
      }
    })
  }
  const onAdd = () => { sending.forget(); set(true) }
  const dialog = (
    <FieldNew team={team.name} chooseTeam isOpen={open} draft={draft}
      onClose={() => { set(false) }} onDraft={(value) => { writing.write('new-field', JSON.stringify(value), undefined, 'choice') }}
      taken={fields.map(({ name }) => name)} off={off} refused={sending.refused} isSaving={sending.isSaving}
      onAdd={(field) => {
        save({ ...field, id: 0, revision: 0, team: draft.allTeams ? null : team.prefix,
          choices: field.choices.map((c, i) => ({ ...c, id: i + 1, position: i + 1 })),
          position: (fields.at(-1)?.position ?? 0) + 1024 })
      }} />
  )
  return { dialog, onAdd, open, sending, save, undoing, off }
}

export function openTeamTable(go: ReturnType<typeof useGo>, team: TeamView, condition: Condition, data: number) {
  showThere(`team-${String(team.id)}`, { ...usualView, layout: 'table', groupBy: 'nothing', finished: 'all', snoozed: 'show', filter: [condition] }, data)
  go.to(addressOf('/team/:team/issues', { team: team.prefix }) + '?view=table')
}

export function LiveFields({ team, tabs }: { team: TeamView; tabs: readonly PageTab[] }) {
  const store = useStore()
  const { fields, problem, loading } = useFields(team.prefix)
  const finished = useFinished(true)
  const rows = withFinished(useRows(), finished, () => true)
  const go = useGo()
  /** The field whose issues are shown. Its list grows while the older ones are still coming. */
  const [behind, setBehind] = useState<number | null>(null)
  const filled = (field: number) => rows.filter((row) => row.fields?.[String(field)] !== undefined)
  const shown = fields.find(({ id }) => id === behind)
  const { dialog, onAdd, open, sending, save, undoing, off } = useFieldEditor(team, fields)
  if (loading) return <>
    <PageHead title={`${team.name} settings`} tabs={tabs} page="fields" />
    {problem ? <Refused what="Couldn’t load custom fields.">{problem}</Refused> : <p role="status">Loading custom fields…</p>}
  </>
  return (
    <>
      <Refused what="Couldn’t refresh custom fields.">{problem}</Refused>
      <TeamFields team={team.name} tabs={tabs} page="fields" fields={fields} off={off}
        used={(field) => filled(field).length}
        issuesOf={(id) => () => {
          const field = fields.find((one) => one.id === id)
          if (!field) return
          // A shared field counts issues from other teams too. No one team's table can show them all.
          if (field.team === null) {
            setBehind(id)
            return
          }
          openTeamTable(go, team, { by: `own ${String(id)}` as OwnBy, is: false, any: [null] }, store.whichData())
        }}
        onAdd={onAdd}
        onName={(id, name, from) => {
          const f = fields.find((f) => f.id === id && f.name === from)
          if (f) save({ ...f, name })
        }}
        onAgents={(id, agents_may_set) => {
          const f = fields.find((f) => f.id === id)
          if (f) save({ ...f, agents_may_set })
        }}
        onMove={(id, before) => {
          const next = moved(fields, id, before)
          const at = next.findIndex((f) => f.id === id)
          const field = next[at]
          const a = next[at - 1]?.position
          const b = next[at + 1]?.position
          if (field) save({ ...field, position: b === undefined ? (a ?? 0) + 1024 : a === undefined ? b - 1024 : b - a <= 1 ? b : Math.floor((a + b) / 2) })
        }}
        onTrash={({ id }) => {
          sending.send({ owner: { trash: [{ kind: 'own_field', id: String(id) }] } }, (events) => {
            undoing.changed('Moved the field to Trash.', events ?? [], [])
          })
        }} />
      <IssuesBehind finished={finished} behind={shown ? { title: `Issues with ${shown.name}`, issues: filled(shown.id).map((row) => row.id), isOpen: true } : null}
        issueHref={(issue) => addressOf('/issue/:issue', { issue })} onClose={() => { setBehind(null) }} />
      {!open && <Refused what="Couldn’t update the field.">{sending.refused}</Refused>}
      {dialog}
    </>
  )
}
