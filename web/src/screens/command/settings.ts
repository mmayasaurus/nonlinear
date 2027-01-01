import type { Built } from '../shell/screen.ts'
import { buildSettingsGroups, findSettings, type SettingHit } from '../shell/settings-find.ts'
import type { Command } from './commands.tsx'

/** The settings list also knows the old names and which tab to open. */
export function settingCommands(offered: readonly Built[], words: string, choose: (hit: SettingHit) => void): Command[] {
  if (!words.trim()) return []
  return findSettings(buildSettingsGroups(offered), words)
    .filter((hit) => hit.kind === 'setting')
    .map((hit) => ({ id: hit.key, icon: 'display', words: hit.name, right: hit.way, onDo: () => { choose(hit) } }))
}
