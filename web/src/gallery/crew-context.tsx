import { useState, type ReactNode } from 'react'
import { ContextControl, CrewContext, type Choice, type SettingProps } from '../screens/chats/context.tsx'
import { Reminder } from '../screens/chats/fill.tsx'
import { ChatPreferences } from '../screens/preferences/chat-preferences.tsx'
import type { JsonValue } from '../wire/serde_json/JsonValue.ts'
import { useMadeUpDrafts } from './lead-server.ts'

function SampleSetting(props: SettingProps) {
  const [current, change] = useState<Choice>(props.field === 'ask' ? 'follow' : props.works ? 'app' : 'off')
  return <ContextControl {...props} current={current} change={change} />
}

export function SampleCrewContext() {
  return <CrewContext control={SampleSetting} />
}

/** `more`: what else stands on the page, and needs a store. */
export function useSampleChatPreferences(more?: ReactNode) {
  const [reminder, setReminder] = useState<JsonValue>(null)
  const writing = useMadeUpDrafts()
  return <ChatPreferences saving="saved"><Reminder raw={reminder} writing={writing} save={(to, _from, then) => { setReminder(to); then?.() }} />{more}</ChatPreferences>
}
