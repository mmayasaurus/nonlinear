import type { ReactNode } from 'react'
import { PreferencesColumn, PreferencesHead } from './head.tsx'

export function ChatPreferences({ children }: { children: ReactNode }) {
  return (
    <div className="prefs">
      <PreferencesHead on="chats" />
      <PreferencesColumn label="Preferences, Chats" place="preferences-chats">
        <h2>All chats</h2>
        {children}
      </PreferencesColumn>
    </div>
  )
}
