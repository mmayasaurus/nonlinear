import { Switch } from '../../parts/tick.tsx'
import { Button } from '../../parts/button.tsx'
import { Settings, SettingsLine } from '../../parts/settings.tsx'
import type { TeamView } from '../../wire/TeamView.ts'
import { SavedText } from '../panes/saved-text.tsx'
import type { FromStore } from '../panes/store.ts'
import { isBeingSaved } from './name-in-place.tsx'

export interface GeneralProps extends Pick<FromStore, 'useField' | 'useUnsaved' | 'edit'> {
  planning?: React.ReactNode
  team: TeamView
  /** Asks first. */
  onTrash: () => void
  off?: string | undefined
}

/** A team's name, what its issues begin with, and the way into the trash. */
export function General({ planning, team, onTrash, off, useField, useUnsaved, edit }: GeneralProps) {
  const what = { team: team.prefix }
  const name = useField(what, 'name', team.name)
  const isSaving = isBeingSaved(useUnsaved(what))
  return (
    <div className="project-settings">
      <Settings label={`Settings of ${team.name}`} place="team-general">
        <SettingsLine name="Name">
          <SavedText label="Name" writing={name} must="A team needs a name. Until it has one, the old one stays." width={300} off={off} isSaving={isSaving} />
        </SettingsLine>
        <SettingsLine name="Its issues begin with">
          <div><span className="team-begins">{team.prefix}</span></div>
          <p className="opened-note">This can’t be changed: issues, branches and pull requests already have these letters in their names.</p>
        </SettingsLine>
        <SettingsLine name="Ties">
          <Switch
            label="Issues that name each other count as tied"
            isSelected={team.related_by_name}
            off={off}
            onChange={(to) => {
              edit([{ what, changes: [{ field: 'related_by_name', from: team.related_by_name, to }] }]).catch(() => {
                // The window says what couldn't be saved.
              })
            }}
          />
          <p className="opened-note">Off, they only stand under “Named in” on the issue’s page.</p>
        </SettingsLine>
        {planning}
        <SettingsLine name="Trash">
          <div><Button icon="trash" off={off} onPress={onTrash}>Put this team in the trash…</Button></div>
          <p className="opened-note">Its projects, issues and files go with it. You can put it back.</p>
        </SettingsLine>
      </Settings>
    </div>
  )
}
