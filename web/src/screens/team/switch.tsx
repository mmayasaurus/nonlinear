import { Button } from '../../parts/button.tsx'
import { Icon } from '../../icons/icon.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuRule, MenuSection } from '../../parts/menu.tsx'
import type { TeamView } from '../../wire/TeamView.ts'
import './team.css'

export interface TeamSwitchProps {
  teams: readonly TeamView[]
  /** The prefix of the team that the window shows. */
  value: string
  onChange: (prefix: string) => void
  /** How many of a team's issues are open, and how many things there wait for the owner. */
  counts: (prefix: string) => { open: number; waiting: number }
  settingsHref: string
  onAdd: () => void
  /** Only for adding one: going to another team changes nothing. */
  off?: string | undefined
}

/** The name of the team at the top left, and the menu that leads to another one. */
export function TeamSwitch({ teams, value, onChange, counts, settingsHref, onAdd, off }: TeamSwitchProps) {
  const here = teams.find(({ prefix }) => prefix === value)
  return (
    <Menu
      label="Teams"
      side="bottom start"
      width={262}
      button={
        <Button look="plain" label={`${here?.name ?? value}, go to another team`}>
          <span className="team-name"><Words>{here?.name ?? value}</Words></span>
          <span className="team-caret"><Icon name="chevron" size={13} color="mut" /></span>
        </Button>
      }
    >
      <MenuSection label="Teams" value={value} onChange={onChange}>
        {teams.map(({ prefix, name }) => {
          const { open, waiting } = counts(prefix)
          return (
            <MenuItem
              key={prefix}
              id={prefix}
              text={name}
              icon={<span className="team-prefix">{prefix}</span>}
              note={
                <>
                  {open} open
                  {waiting > 0 && <>, <span className="team-waits">{waiting} {waiting === 1 ? 'waits' : 'wait'} for you</span></>}
                </>
              }
            >
              <Words>{name}</Words>
            </MenuItem>
          )
        })}
      </MenuSection>
      <MenuRule />
      <MenuItem icon="display" href={settingsHref}>Settings of this team</MenuItem>
      <MenuItem icon="plus" off={off} onAction={onAdd}>Add a team</MenuItem>
    </Menu>
  )
}
