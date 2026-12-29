import { useCallback, useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { nameOfChange } from '../../store/named.ts'
import { useBasics, useDrafts, useField, useNotNow, useSend, useStore, useUnsaved } from '../../store/hooks.tsx'
import type { Edit } from '../../wire/Edit.ts'
import { ProjectBrain } from '../brain/live.tsx'
import { useToday } from '../brain/today.ts'
import { ProjectIssues } from '../issues/screen.tsx'
import { useIsBuilt, useTeamShown } from '../shell/around.ts'
import type { ScreenProps } from '../shell/screen.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { ProjectNew } from './new.tsx'
import { ProjectPlace, TrashingProject } from './place.tsx'
import { ProjectSettings } from './settings.tsx'

// A project, with what the store has: its pages, its settings, and making one.

/** The pages of a project. */
export function Project(props: ScreenProps) {
  const { project, page } = props
  if (!project) return null
  if (page !== 'brain') return <ProjectIssues {...props} />
  return <ProjectPlace project={project} page="brain"><ProjectBrain project={project} /></ProjectPlace>
}

/** What is changed in the settings shows there by itself, so nothing says it. ⌘Z takes it back. */
function useNoted() {
  const store = useStore()
  const undoing = useUndoing()
  return useCallback((answer: Promise<readonly number[]>, edits: Edit[]) => {
    const about = store.basics()
    answer.then(
      (events) => {
        undoing.noted(events, [], about && `${nameOfChange({ edit: edits }, about)} was changed.`)
      },
      () => {
        // The window says what was refused, and why.
      },
    )
    undoing.sent(answer)
  }, [store, undoing])
}
const useNotedField: typeof useField = (what, field, shown, draftName) => useField(what, field, shown, draftName, useNoted())

export function SettingsOfProject({ project }: ScreenProps) {
  const store = useStore()
  const noted = useNoted()
  const { crew, labels } = useBasics()
  const off = useNotNow()
  const today = useToday()
  const [isAsking, setAsking] = useState(false)
  if (!project) return null
  return (
    <>
      <ProjectSettings
        {...{ project, crew, today, off, useUnsaved }}
        useField={useNotedField}
        edit={(edits) => {
          const answer = store.edit(edits)
          noted(answer, edits)
          return answer
        }}
        labels={labels.filter(({ team }) => team === null || team === project.team)}
        onTrash={() => {
          setAsking(true)
        }}
      />
      {isAsking && <TrashingProject project={project} onClose={() => { setAsking(false) }} />}
    </>
  )
}

/** Over whatever screen was there. */
export function NewProject({ close }: ScreenProps) {
  const store = useStore()
  const { crew } = useBasics()
  const off = useNotNow()
  const team = useTeamShown()
  const hasTeams = useIsBuilt()('/teams/new')
  if (team === undefined) {
    return (
      <Dialog
        title="Make a project"
        isOpen
        onClose={close}
        width={480}
        actions={
          <>
            <Button onPress={close}>Close</Button>
            {hasTeams && <Button look="primary" href="/teams/new">Add a team</Button>}
          </>
        }
      >
        <p>There is no team yet, and every project belongs to one. Add a team first.</p>
      </Dialog>
    )
  }
  // Not what the window has: that can be from before the answer.
  const isThere = async (id: number) => (await store.call({ window: 'basics' })).projects.some((one) => one.id === id)
  return <ProjectNew {...{ team, crew, off, useSend, useUnsaved, useDrafts }} isOpen onClose={close} isThere={isThere} />
}
