import { useState } from 'react'
import type { ReturnTo } from '../../parts/hanging.ts'
import { toast } from '../../parts/toast.tsx'
import { useAnswer, useBasics, useDrafts, useNotNow, useSend, useStore } from '../../store/hooks.tsx'
import { same } from '../../store/shown.ts'
import type { Change } from '../../wire/Change.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import { useKeyModels, useSharedChatsData } from '../chats/live.tsx'
import { toSend } from '../crew/agent-draft.ts'
import { addressOf } from '../shell/screen.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { accountOf, BY_CHATS, isSameTuning, modelOf } from './from-chats.ts'
import { LeadSet } from './lead-set.tsx'

function sameRole(project: ProjectView, saved: ProjectView) {
  return project.orchestrator === saved.orchestrator && project.shown_name === saved.shown_name
    && (project.orchestrator_face ?? null) === (saved.orchestrator_face ?? null)
    && (project.orchestrator_model ?? null) === (saved.orchestrator_model ?? null)
    && isSameTuning(project.orchestrator_tuning ?? {}, saved.orchestrator_tuning ?? {})
}

export function Assign({ project, chat, returnTo, close }: { project: ProjectView; chat: number | null | undefined; returnTo: ReturnTo; close: () => void }) {
  const [seen, setSeen] = useState(project)
  const store = useStore()
  const undoing = useUndoing()
  const { crew, retired } = useBasics()
  const off = useNotNow()
  const { answer: currentChat } = useAnswer(chat ? { window: { chats: { open: { chat, before: null } } } } : undefined, BY_CHATS)
  const writing = useDrafts(`project-${String(project.id)}`)
  const shared = useSharedChatsData()
  const { keyDialog, browseKeyModels } = useKeyModels(shared.companyKeys)
  const add = useSend()
  const edit = useSend(undoing.sent)
  const open = useSend()
  const [problem, setProblem] = useState<string>()
  const projectId = project.id
  const sending = {
    isSaving: add.isSaving || edit.isSaving || open.isSaving,
    refused: problem ?? add.refused ?? edit.refused,
    changed: () => { setProblem(undefined); add.changed(); edit.changed(); open.changed() },
  }

  return (
    <>
      <LeadSet
        {...shared}
        current={project}
        roleChanged={!edit.isSaving && !sameRole(project, seen)}
        currentChat={currentChat ?? undefined}
        chatRefused={open.refused}
        {...{ crew, retired, writing, off, returnTo, sending }}
        accountsHref={addressOf('/crew/:page?', { page: 'accounts' })}
        onBrowseKeyModels={browseKeyModels}
        project={project.name}
        onClose={close}
        onGive={({ who, tuning, place, model }, then, picked) => {
          setProblem(undefined)
          const data = store.whichData()
          const assign = (id: number, name: string, shown: string | null, face: string | null) => {
            if (store.whichData() !== data) return
            // Adding a new agent can take long enough for the role to change again.
            const current = store.basics()?.projects.find((one) => one.id === projectId)
            if (!current || !sameRole(current, project)) return
            const fields: Change[] = [
              { field: 'orchestrator', from: project.orchestrator, to: name },
              { field: 'shown_name', from: project.shown_name, to: shown },
              { field: 'orchestrator_face', from: project.orchestrator_face ?? null, to: face },
              { field: 'orchestrator_model', from: project.orchestrator_model ?? null, to: model },
              { field: 'orchestrator_tuning', from: project.orchestrator_tuning ?? {}, to: tuning },
            ]
            // Replacing the role clears all its settings, even the ones we chose again.
            const changes = project.orchestrator !== name ? fields : fields.filter(({ from, to }) => !same(from, to))
            const start = () => {
              if (store.whichData() !== data) return
              const finish = () => {
                if (store.whichData() !== data) return
                then()
                if ('new' in who) {
                  writing.putAway('lead kind', 'crew')
                  writing.putAway('lead who', String(id))
                }
                close()
              }
              // Tuning is a patch. Settings left out of it stay as they are.
              if (currentChat?.chat.lead_crew === id && modelOf(currentChat.chat, [picked])
                && Object.entries(tuning).every(([key, value]) => same(currentChat.tuning[key], value))) finish()
              else open.send({ window: { chats: { lead: { project: projectId, crew: id, model: picked.id, tuning } } } }, finish)
            }
            if (changes.length === 0) start()
            else edit.send({ edit: [{ what: { project: projectId }, changes }] }, (events) => {
              if (store.whichData() !== data) return
              // If only opening the conversation fails, the saved role is the starting point for a retry.
              const saved = { ...project, orchestrator: name, shown_name: shown, orchestrator_model: model, orchestrator_tuning: tuning }
              if (face === null) delete saved.orchestrator_face
              else saved.orchestrator_face = face
              setSeen(saved)
              undoing.changed(`Assigned an orchestrator to ${project.name}.`, events ?? [], [])
              start()
            })
          }
          if ('crew' in who) {
            const member = crew.find((one) => one.id === who.crew.id)
            if (member) assign(member.id, member.name, who.crew.shown_name, who.crew.face)
            return
          }
          const { name, face } = who.new
          const account = accountOf(place, shared.accounts)?.account.label ?? null
          const { agent } = toSend({ name, face, account, strengths: '', only: [project.team], isLimited: true }, undefined, shared.accounts.map((one) => one.account))
          add.send({ owner: { add_crew: agent } }, (id) => {
            if (id === undefined) {
              setProblem('The agent was added. Choose the agent from the crew to continue.')
              return
            }
            if (store.whichData() !== data) return
            // If assigning the role fails, retry with this member instead of adding a second one.
            writing.write('lead kind', 'crew', '', 'choice')
            writing.write('lead who', String(id), '', 'choice')
            toast({ text: `Added ${name} to the crew.` })
            assign(id, name, name, face)
          })
        }}
      />
      {keyDialog}
    </>
  )
}
