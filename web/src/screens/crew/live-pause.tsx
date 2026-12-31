import { useEffect, useState } from 'react'
import type { ReturnTo } from '../../parts/hanging.ts'
import { toast } from '../../parts/toast.tsx'
import { useAnswer, useBasics, useNotNow, useSend, useStore } from '../../store/hooks.tsx'
import type { AccountView } from '../../wire/AccountView.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { PauseView } from '../../wire/PauseView.ts'
import type { PauseWhat } from '../../wire/PauseWhat.ts'
import type { UndoAll } from '../../wire/UndoAll.ts'
import { useNow } from '../rooms/use-now.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { ACCOUNTS, byCrew, useClosesWithItsData } from './live-asks.ts'
import { No } from './no.tsx'
import { PausedBar, PausedList, PauseNew } from './pause.tsx'
import { TakeBack } from './take-back.tsx'
import { sinceChoices } from './times.ts'

export function LivePause({ start = 'all', fixed = false, onClose, returnTo }: { start?: PauseWhat; returnTo?: ReturnTo | undefined; fixed?: boolean; onClose: () => void }) {
  const { teams, projects, crew } = useBasics()
  const { answer, problem } = useAnswer(ACCOUNTS, byCrew)
  const undoing = useUndoing()
  const saving = useSend(undoing.sent)
  useClosesWithItsData(true, onClose)
  return <PauseNew {...{ teams, projects, crew, start, onClose, returnTo }} accounts={answer?.accounts ?? []} isFixed={fixed}
    saving={{ ...saving, refused: saving.refused ?? problem }} off={useNotNow()}
    onPause={(what, until) => {
      saving.send({ owner: { pause: { what, until } } }, (events) => {
        undoing.changed('Paused new claims.', events ?? [], [])
        onClose()
      })
    }} />
}

function usePauses() {
  const { answer, problem } = useAnswer({ window: 'pauses' }, { parts: ['crew', 'projects', 'teams', 'trash'] })
  const undoing = useUndoing()
  const saving = useSend(undoing.sent)
  const [id, setId] = useState(0)
  const resume = (one: PauseView) => {
    if (saving.isSaving) return
    const sent = saving.send({ owner: { go_on: { what: one.what } } }, (events) => {
      undoing.changed(`Resumed new claims for ${one.name}.`, events ?? [], [])
    })
    if (sent) setId(one.id)
  }
  const off = useNotNow()
  return { pauses: answer ?? [], problem, resume, saving, id, off }
}

export function LivePaused({ accounts }: { accounts: readonly AccountView[] }) {
  const { teams, projects, crew } = useBasics()
  const { pauses, problem, resume, saving, id, off } = usePauses()
  return <>
    {problem && <No>{problem}</No>}
    <PausedList {...{ teams, projects, crew, accounts, pauses }} goingOn={{ [id]: saving }} onGoOn={resume}
      off={off ?? (saving.isSaving ? 'Resuming new work…' : undefined)} />
  </>
}

export function PauseAbove({ team, project }: { team: string | undefined; project: number | undefined }) {
  const { pauses, resume, saving, id, off } = usePauses()
  const now = useNow()
  const [another, setAnother] = useState<PauseWhat>()
  const here = pauses.filter(({ until }) => until === null || until > now)
  const pause = here.find(({ what }) => what !== 'all' && 'project' in what && what.project === project)
    ?? here.find(({ what }) => what !== 'all' && 'team' in what && what.team === team)
    ?? here.find(({ what }) => what === 'all') ?? null
  return <>
    <PausedBar pause={pause} goingOn={pause?.id === id ? saving : { isSaving: false, refused: undefined }}
      onAnother={() => { if (pause) setAnother(pause.what) }} onGoOn={() => { if (pause) resume(pause) }} off={off} />
    {another && <LivePause start={another} fixed onClose={() => { setAnother(undefined) }} />}
  </>
}

export function LiveTakeBack({ crew, onClose, returnTo }: { crew: CrewView; returnTo: ReturnTo; onClose: () => void }) {
  const store = useStore()
  const undoing = useUndoing()
  const saving = useSend(undoing.sent)
  const now = useNow()
  const [from, setFrom] = useState(() => ({ since: sinceChoices(now)[0]?.at ?? now, before: null as number | null }))
  const [all, setAll] = useState<UndoAll>()
  const [problem, setProblem] = useState<string>()
  const [changed, setChanged] = useState(false)
  const off = useNotNow()
  useClosesWithItsData(true, onClose)

  // Keep the list still while the owner reads it. The writer checks it again on the press.
  useEffect(() => {
    let current = true
    store.call({ window: { preview_undo: { crew: crew.id, ...from } } }).then(
      (list) => { if (current) setAll(list) },
      (why: unknown) => { if (current) setProblem(why instanceof Error ? why.message : 'Couldn’t load changes. Try again.') },
    )
    return () => { current = false }
  }, [store, crew.id, from])

  const look = (since: number, before: number | null) => {
    if (saving.isSaving) return
    saving.changed()
    setAll(undefined)
    setProblem(undefined)
    setChanged(false)
    setFrom({ since, before })
  }
  return <TakeBack returnTo={returnTo} crew={crew} since={from.since} all={all} trouble={problem} off={off} onClose={onClose}
    onSince={(since) => { look(since, null) }} onAgain={() => { look(from.since, from.before) }}
    onNewest={from.before === null ? undefined : () => { look(from.since, null) }}
    onOlder={() => { if (all) look(from.since, all.before) }}
    saving={{ ...saving, changed: () => { saving.changed(); setChanged(false) }, refused: saving.refused ?? (changed ? 'The list changed. Review it before undoing anything.' : undefined) }}
    onTakeBack={(events) => {
      if (!all) return
      const also = events.filter((event) => all.moved_on.some((line) => line.event === event))
      saving.send({ owner: { undo_since: { crew: crew.id, ...from, shown: all.shown, also } } }, (done) => {
        if (done && done.events.length === 0) {
          setAll(done)
          setChanged(true)
          return
        }
        if (done) undoing.changed(`Undid changes by ${crew.name}.`, done.events, [])
        else toast({ text: 'The reply expired. Check History to see what changed.' })
        onClose()
      })
    }} />
}
