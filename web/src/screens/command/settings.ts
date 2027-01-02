import type { Built } from '../shell/screen.ts'
import { buildOutside, buildSettingsGroups, buildTeamGroups, findSettings, type SettingHit } from '../shell/settings-find.ts'
import type { Command } from './commands.tsx'

/** The same lists as Settings and the settings of this team have: with the old names, and with what
    stands in the app. */
export function settingCommands(offered: readonly Built[], words: string, choose: (hit: SettingHit) => void, team?: { name: string; prefix: string }): Command[] {
  if (!words.trim()) return []
  const ofTeam = team ? buildTeamGroups(team) : []
  const inTeam = (hit: SettingHit) => hit.href.startsWith('/team/')
  return findSettings([...buildSettingsGroups(offered), ...ofTeam], words, buildOutside(offered))
    // Whole screens and pages are commands of their own.
    .filter((hit) => hit.settingId !== undefined)
    .map((hit) => ({ id: hit.key, icon: 'display', words: hit.name, right: hit.kind === 'setting' ? `${inTeam(hit) ? 'Team settings' : 'Settings'}, ${hit.way}` : hit.way, onDo: () => { choose(hit) } }))
}
