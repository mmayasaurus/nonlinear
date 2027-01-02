import { Switch } from '../../parts/tick.tsx'
import { Button } from '../../parts/button.tsx'
import type { TeamView } from '../../wire/TeamView.ts'
import { SavedText } from '../panes/saved-text.tsx'
import type { FromStore } from '../panes/store.ts'
import { Section, Setting } from '../settings/section.tsx'
import { isBeingSaved } from './name-in-place.tsx'
import { TeamPage } from './step.tsx'

export interface GeneralProps extends Pick<FromStore, 'useField' | 'useUnsaved' | 'edit'> {
  team: TeamView
  /** Asks first. */
  onTrash: () => void
  off?: string | undefined
}

/** A team's name, what its issues begin with, and the way into the trash. */
export function General({ team, onTrash, off, useField, useUnsaved, edit }: GeneralProps) {
  const what = { team: team.prefix }
  const name = useField(what, 'name', team.name)
  const isSaving = isBeingSaved(useUnsaved(what))
  return (
    <TeamPage place="team-general">
      <Section label={`${team.name} settings`}>
        <Setting id="team-name" name="Name">
          <SavedText label="Name" writing={name} must="Enter a team name. Until then, the current name won’t change." width={300} off={off} isSaving={isSaving} />
        </Setting>
        <Setting id="team-prefix" name="Issue ID prefix" hint="This prefix is permanent. Issues, branches, and pull requests already use it.">
          <span className="team-begins">{team.prefix}</span>
        </Setting>
        <Setting id="team-links" name="Treat issue mentions as links" hint="When off, mentions appear only under “Mentioned in” on the issue.">
          <Switch
            label="Treat issue mentions as links"
            isSelected={team.related_by_name}
            off={off}
            onChange={(to) => {
              edit([{ what, changes: [{ field: 'related_by_name', from: team.related_by_name, to }] }]).catch(() => {
                // The window says what couldn't be saved.
              })
            }}
          >{''}</Switch>
        </Setting>
      </Section>
      <Section>
        <Setting id="team-trash" name="Trash" hint="You can restore the team. Its issues, files, and projects move to Trash with it, except projects shared with another active team.">
          <Button icon="trash" off={off} onPress={onTrash}>Move team to Trash…</Button>
        </Setting>
      </Section>
    </TeamPage>
  )
}
