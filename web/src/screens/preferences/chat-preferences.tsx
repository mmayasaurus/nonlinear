import type { ReactNode } from 'react'
import { PreferencesColumn, PreferencesHead, type Saving, type Written } from './head.tsx'

/** Settings, Chats and memory: what holds for every chat. */
export function ChatPreferences({ saving, written, children }: { saving?: Saving | undefined; written?: Written | undefined; children: ReactNode }) {
  return (
    <div className="prefs">
      <PreferencesHead on="chats" saving={saving} written={written} />
      <PreferencesColumn label="Settings, Chats and memory" place="preferences-chats">
        {children}
      </PreferencesColumn>
    </div>
  )
}
