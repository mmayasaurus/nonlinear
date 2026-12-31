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
      <Settings label={`${team.name} settings`} place="team-general">
        <SettingsLine name="Name">
          <SavedText label="Name" writing={name} must="Enter a team name. The previous name stays until you do." width={300} off={off} isSaving={isSaving} />
        </SettingsLine>
        <SettingsLine name="Issue ID prefix">
          <div><span className="team-begins">{team.prefix}</span></div>
          <p className="opened-note">This prefix is permanent. Issues, branches, and pull requests already use it.</p>
        </SettingsLine>
        <SettingsLine name="Issue links">
          <Switch
            label="Treat issue mentions as links"
            isSelected={team.related_by_name}
            off={off}
            onChange={(to) => {
              edit([{ what, changes: [{ field: 'related_by_name', from: team.related_by_name, to }] }]).catch(() => {
                // The window says what couldn't be saved.
              })
            }}
          />
          <p className="opened-note">When off, mentions appear only under “Mentioned in” on the issue.</p>
        </SettingsLine>
        {planning}
        <SettingsLine name="Trash">
          <div><Button icon="trash" off={off} onPress={onTrash}>Move team to Trash…</Button></div>
          <p className="opened-note">Its projects, issues, and files move to Trash with it. You can restore the team.</p>
        </SettingsLine>
      </Settings>
    </div>
  )
}
