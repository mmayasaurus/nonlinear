import { useState } from 'react'
import { ContextControl, CrewContext, type Choice, type SettingProps } from '../screens/chats/context.tsx'

function SampleSetting(props: SettingProps) {
  const [current, change] = useState<Choice>(props.field === 'ask' ? 'follow' : props.works ? 'app' : 'off')
  return <ContextControl {...props} current={current} change={change} />
}

export function SampleCrewContext() {
  return <CrewContext control={SampleSetting} />
}
