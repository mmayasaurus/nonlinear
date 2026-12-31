import { useEffect, useEffectEvent, useState } from 'react'
import { Empty } from '../../parts/empty.tsx'
import { useSentIt } from '../../parts/hanging.ts'
import { useAnswer, useNotNow, useSend, useStore } from '../../store/hooks.tsx'
import type { ToolInventory } from '../../wire/ToolInventory.ts'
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
      answers={(question) => <LiveAnswers pair={question.pair} missing={!question.first || !question.second} inventory={answer} problem={problem} />}
    />
  )
}

function LiveAnswers({ pair, missing, inventory, problem }: {
  pair: ToolPair
  missing: boolean
  inventory: ToolInventory
  problem: string | undefined
}) {
  const undoing = useUndoing()
  const { send, refused, isSaving, forget } = useSend(undoing.sent)
  // A saved answer can arrive before the next check of the settings files.
  const [waiting, setWaiting] = useState<ToolInventory>()
  const saving = isSaving || (waiting === inventory && problem === undefined)
  const sent = useSentIt(saving)
  const [from, setFrom] = useState(pair.same)
  const stale = refused !== undefined && from !== pair.same
  const letGo = useEffectEvent(forget)
  useEffect(() => {
    if (stale) letGo()
  }, [stale])
  const off = useNotNow()
  return (
    <Answers
      pair={pair} missing={missing} refused={stale ? undefined : refused} saving={saving} off={off} isOwn={sent.isOwn}
      onAnswer={(same) => {
        if (saving) return
        setFrom(pair.same)
        sent.sent()
        send({ window: { same_tool: { pair, same } } }, (events) => {
          setWaiting(inventory)
          if (pair.same === null || same === null) sent.taken()
          undoing.changed(same === null ? 'Cleared your answer.' : same ? 'Grouped the two tools.' : 'Kept the tools separate.', events ?? [], [])
        })
      }}
    />
  )
}
