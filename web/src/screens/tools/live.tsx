import { useState } from 'react'
import { Empty } from '../../parts/empty.tsx'
import { useAnswer, useNotNow, useSend, useStore } from '../../store/hooks.tsx'
import type { ToolPair } from '../../wire/ToolPair.ts'
import { CrewScreen } from '../crew/head.tsx'
import { useAskedOnReturn, useCrewLinks } from '../crew/live-asks.ts'
import { useChoice } from '../shell/router.tsx'
import { useUndoing } from '../shell/undoing.tsx'
import { Answers, ToolsPage } from './tools.tsx'

const request = { window: 'tools' } as const

export function LiveTools() {
  const store = useStore()
  const off = useNotNow()
  const { accounts } = useCrewLinks()
  const [tab, setTab] = useChoice('show', 'tools', ['tools', 'skills'] as const)
  const { answer, problem } = useAnswer(request, { parts: ['crew', 'prefs'] })
  const [asking, setAsking] = useState(false)
  useAskedOnReturn(request)
  const check = () => {
    setAsking(true)
    store.askAgain(request).catch(() => {
      // useAnswer shows the problem alongside the last successful look.
    }).finally(() => { setAsking(false) })
  }
  if (!answer) {
    return (
      <CrewScreen page="tools" isLoading={problem === undefined}>
        {problem !== undefined && <div className="crew-empty"><Empty icon="blocked" title="Tools and skills can’t be shown">{problem}</Empty></div>}
      </CrewScreen>
    )
  }
  return (
    <ToolsPage
      inventory={answer} accountsHref={accounts} tab={tab} onTab={setTab} off={off}
      checking={asking} onCheck={check} problem={problem}
      answers={(pair) => <LiveAnswers pair={pair} />}
    />
  )
}

function LiveAnswers({ pair }: { pair: ToolPair }) {
  const undoing = useUndoing()
  const { send, refused, isSaving } = useSend(undoing.sent)
  const off = useNotNow()
  return (
    <Answers
      pair={pair} refused={refused} saving={isSaving} off={off}
      onAnswer={(same) => {
        send({ window: { same_tool: { pair, same } } }, (events) => {
          undoing.changed(same ? 'Grouped the two tools.' : 'Kept the tools separate.', events ?? [], [])
        })
      }}
    />
  )
}
