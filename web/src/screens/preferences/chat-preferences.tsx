import type { ReactNode } from 'react'
import { PreferencesColumn, PreferencesHead } from './head.tsx'

/** Settings, Chats and memory: what holds for every chat. */
export function ChatPreferences({ children }: { children: ReactNode }) {
  return (
    <div className="prefs">
      <PreferencesHead on="chats" />
      <PreferencesColumn label="Settings, Chats and memory" place="preferences-chats">
        {children}
      </PreferencesColumn>
    </div>
  )
}
