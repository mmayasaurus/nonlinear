import { useCallback, useEffect, useMemo } from 'react'
import { useClock } from '../../parts/ago.tsx'
import { useAnswer, useBasics, useNotNow, useRows, useSend, useStore } from '../../store/hooks.tsx'
import type { Op } from '../../wire/Op.ts'
import { askAgain } from '../crew/live-asks.ts'
import { useIsBuilt, useKept } from '../shell/around.ts'
import { useChoice } from '../shell/router.tsx'
import { addressOf, type ScreenProps } from '../shell/screen.ts'
import type { Span } from '../usage-and-files.ts'
import { IssuesBehind, type Behind } from './behind.tsx'
import { daysOf, nowOf, plansOf, tokensOf, workOf } from './from-server.ts'
import { ways, type Way } from './tokens.tsx'
import { Usage } from './usage.tsx'
import { UsageWork } from './work.tsx'

// "Usage and stats" with what the server has. How far back it goes and how the numbers are put
// together stand in the address, so both pages are about the same days.

const SPANS: readonly Span[] = ['7', '30', '90', 'all']
const usual: Span = '30'
const wayIds: readonly Way[] = ways.map(({ id }) => id)

export function UsageScreen({ page }: ScreenProps) {
  return page === 'work' ? <Work /> : <Plans />
}

/** What both pages have: the days, where the other page is, and the list behind a number. */
function useBoth() {
  const isBuilt = useIsBuilt()
  const [span, onSpan] = useChoice<Span>('days', usual, SPANS)
  const [look, setLook] = useChoice('as', 'chart', ['chart', 'table'])
  const [behind, setBehind] = useKept<Behind | null>('behind', null)
  const [by, onBy] = useChoice<Way>('by', 'agent', wayIds)
  // What was chosen goes along to the other page, and is still so on the way back. The usual ones
  // aren't written.
  const chosen = new URLSearchParams({ ...(span !== usual && { days: span }), ...(look !== 'chart' && { as: look }), ...(by !== 'agent' && { by }) }).toString()
  const more = chosen === '' ? '' : `?${chosen}`
  // Nothing is a link that would lead nowhere: then only its words are left.
  const issueHref = (id: string) => (isBuilt('/issue/:issue') ? addressOf('/issue/:issue', { issue: id }) : '')
  return {
    isBuilt,
    by,
    onBy,
    list: <IssuesBehind behind={behind} issueHref={issueHref} onClose={() => { setBehind(behind && { ...behind, isOpen: false }) }} />,
    props: {
      span,
      onSpan,
      issueHref,
      asTable: look === 'table',
      onAsTable: (asTable: boolean) => { setLook(asTable ? 'table' : 'chart') },
      plansHref: `${addressOf('/usage/:page?')}${more}`,
      workHref: `${addressOf('/usage/:page?', { page: 'work' })}${more}`,
      onShowIssues: (issues: string[], title: string) => { setBehind({ issues, title, isOpen: true }) },
      off: useNotNow(),
    },
  }
}

const counts = (on: boolean): Op => ({ window: { count_tokens: { on } } })

function Plans() {
  const { isBuilt, by, onBy, list, props } = useBoth()
  const { crew } = useBasics()
  const rows = useRows()
  const store = useStore()
  const { answer: limits, problem } = useAnswer({ window: 'limits' }, { parts: ['usage', 'crew'] })
  // A window asks only while this page is mounted. The server shares the ten-minute
  // wait with other windows and with work on shift.
  const minute = useClock((at) => Math.floor(at / 60_000))
  const ask = useCallback(() => {
    store.askAgain({ window: 'limits' }).catch(() => {
      // useAnswer shows the problem alongside the last reading.
    })
  }, [store])
  const next = Math.min(...(limits ?? []).flatMap((one) => one.can_ask && one.known ? [one.known.at + 600_000] : []))
  useEffect(() => {
    if (!props.off && next <= minute * 60_000) ask()
  }, [minute, next, ask, props.off])
  const tokensOp = { window: { tokens: { days: daysOf[props.span] } } } as const
  // The titles of a few issues are in it, so it goes by those too. One that comes out of the trash
  // isn't among them yet.
  const named = store.answered(tokensOp).answer as { issues?: { id: string }[] } | undefined
  const { answer: said, problem: tokenProblem } = useAnswer(tokensOp, { parts: ['usage', 'crew', 'trash'], issues: (named?.issues ?? []).map(({ id }) => id) })
  const { answer: folders, problem: folderProblem } = useAnswer({ window: 'session_folders' }, { parts: ['usage', 'crew'] })
  const accounts = useMemo(() => (limits ? plansOf(limits, crew, rows) : null), [limits, crew, rows])
  const tokens = useMemo(() => tokensOf(said, { span: props.span, limits: limits ?? [], folders }), [said, props.span, limits, folders])
  // On and off are one choice, so there is one sender for both: never two at the same time.
  const { send, isSaving, refused } = useSend()
  const isOff = tokens !== null && 'folders' in tokens
  return (
    <>
      <Usage
        {...props}
        problem={problem}
        accounts={accounts}
        onAsk={accounts?.some((one) => one.canAsk) ? ask : undefined}
        asking={accounts?.filter(({ answer, isAsking }) => isAsking || answer.kind === 'asking').map(({ id }) => id) ?? []}
        accountsHref={isBuilt('/crew/:page?') ? addressOf('/crew/:page?', { page: 'accounts' }) : undefined}
        tokens={tokens}
        tokenProblem={tokenProblem ?? (said?.is_counting === false ? folderProblem : undefined)}
        by={by}
        onBy={onBy}
        onCount={() => { send(counts(true)) }}
        isTurningOn={isSaving && isOff}
        onStopCounting={() => { send(counts(false)) }}
        isTurningOff={isSaving && !isOff}
        refused={refused}
      />
      {list}
    </>
  )
}

function Work() {
  const { isBuilt, list, props } = useBoth()
  const rows = useRows()
  const { answer: asks, problem: askProblem } = useAnswer('ask_list', { parts: ['asks'] })
  // Whatever happens to an issue can change these numbers, and so does another day.
  const store = useStore()
  const work = { window: { work_stats: { days: daysOf[props.span] } } } as const
  const { answer: said, problem } = useAnswer(work, { anyIssue: true, parts: ['usage', 'crew', 'projects', 'asks'] })
  const trouble = problem ?? askProblem
  const stats = useMemo(() => workOf(said, props.span), [said, props.span])
  return (
    <>
      <UsageWork
        {...props}
        now={asks ? nowOf(asks, rows) : null}
        stats={stats}
        trouble={trouble ? { message: trouble, retry: () => { askAgain(store, problem ? work : 'ask_list') } } : undefined}
        projectHref={(project) => isBuilt('/project/:project/:page?') ? addressOf('/project/:project/:page?', { project }) : ''}
        waitingHref={isBuilt('/waiting') ? addressOf('/waiting') : undefined}
      />
      {list}
    </>
  )
}
