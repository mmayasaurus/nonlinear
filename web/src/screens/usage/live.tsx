import { SETTINGS, settingsHref } from '../settings/table.ts'
import { LongChat } from '../chats/context.tsx'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useThrowAway } from '../../parts/thrown-away.ts'
import { useClock } from '../../parts/ago.tsx'
import { toast } from '../../parts/toast.tsx'
import { useAnswer, useLast, useNotNow, useRows, usePref, useDrafts, useSend, useStore } from '../../store/hooks.tsx'
import { keeps } from '../../store/ops.ts'
import type { Op } from '../../wire/Op.ts'
import { askAgain, byWork, CREW } from '../crew/live-asks.ts'
import { runningAs } from '../crew/words.ts'
import { useToday } from '../brain/today.ts'
import { useIsBuilt, useKept } from '../shell/around.ts'
import { useChoice, useWords } from '../shell/router.tsx'
import { addressOf, type ScreenProps } from '../shell/screen.ts'
import type { Period, Span } from '../usage-and-files.ts'
import { IssuesBehind, type Behind } from './behind.tsx'
import { daysOf, nowOf, plansOf, tokensOf, workOf } from './from-server.ts'
import { dayAt, later } from '../../parts/days.ts'
import { PlanPrice, periodDates, type PlanProps } from './at-prices.tsx'
import { periods, ways, type Way } from './tokens.tsx'
import { Usage } from './usage.tsx'
import { UsageWork } from './work.tsx'

// "Usage and stats" with what the server has. How far back it goes and how the numbers are put
// together stand in the address, so both pages are about the same days.

const SPANS = periods.map(({ id }) => id)
const usual: Span = '30'
const wayIds: readonly Way[] = ways.map(({ id }) => id)

export function UsageScreen({ page }: ScreenProps) {
  return page === 'work' ? <Work /> : <Plans />
}

/** What both pages have: the days, where the other page is, and the list behind a number. */
function useBoth() {
  const isBuilt = useIsBuilt()
  const [period, onSpan] = useChoice<Period>('days', usual, SPANS)
  const [unit, onUnit] = useChoice('unit', 'tokens', ['tokens', 'prices'])
  const [custom, setCustom] = useWords('dates')
  const span = period === 'last' || period === 'month' || period === 'custom' ? usual : period
  const [look, setLook] = useChoice('as', 'chart', ['chart', 'table'])
  const [behind, setBehind] = useKept<Behind | null>('behind', null)
  const [by, onBy] = useChoice<Way>('by', 'agent', wayIds)
  // Work only offers rolling periods and All. Leave calendar and custom dates on Plans.
  const chosen = new URLSearchParams({ ...(span !== usual && { days: span }), ...(unit !== 'tokens' && { unit }), ...(look !== 'chart' && { as: look }), ...(by !== 'agent' && { by }) }).toString()
  const more = chosen === '' ? '' : `?${chosen}`
  // Nothing is a link that would lead nowhere: then only its words are left.
  const issueHref = (id: string) => (isBuilt('/issue/:issue') ? addressOf('/issue/:issue', { issue: id }) : '')
  return {
    isBuilt, period, unit, onUnit, custom, setCustom,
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

const WAITING = { window: 'waiting' } as const
const counts = (on: boolean): Op => ({ window: { count_tokens: { on } } })

function Monthly(props: PlanProps) {
  const key = 'usage.plan.' + props.account.key.replace(' ', '.')
  const [cents] = usePref<number>(key, -1)
  const sending = useSend()
  return <PlanPrice {...props} cents={cents >= 0 ? cents : null} sending={sending}
    onPrice={(to, then) => { sending.send(keeps(key, to, null), then) }} />
}

function Plans() {
  const { isBuilt, by, onBy, period, unit, onUnit, custom, setCustom, list, props } = useBoth()
  const today = useClock(dayAt)
  const dates = periodDates(period, custom, today)
  useEffect(() => {
    if (period === 'custom' && custom !== `${dates.from}..${dates.to}`) setCustom(`${dates.from}..${dates.to}`)
  }, [period, custom, dates.from, dates.to, setCustom])
  const { answer: members, problem: crewProblem } = useAnswer(CREW, byWork)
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
  const refresh = () => {
    store.call({ window: 'refresh_limits' }).then(ask, (why: unknown) => {
      toast({ text: 'Couldn’t refresh plan usage.', note: why instanceof Error ? why.message : 'Try again.', wrong: true })
    })
  }
  const next = Math.min(...(limits ?? []).flatMap((one) => one.can_ask && one.known ? [one.known.at + 600_000] : []))
  useEffect(() => {
    if (!props.off && next <= minute * 60_000) ask()
  }, [minute, next, ask, props.off])
  const range: [number, number] = [new Date(dates.from + 'T00:00').getTime(), new Date(later(dates.to, { days: 1 }) + 'T00:00').getTime()]
  const [limit, setLimit] = useState(7)
  const writing = useDrafts('crew')
  // Two prices brought back by Undo must never run together into a larger one.
  const drop = useThrowAway({ ...writing, between: () => ' / ' })
  const [plan, setPlan] = useWords('plan')
  const issues: [boolean, number] = [unit === 'prices', limit]
  const tokensOp = { window: { tokens: {
    ...(period === props.span ? { days: daysOf[props.span] } : { days: null, range }),
    ...(by === 'issue' && (unit === 'prices' || limit > 7) && { issues }),
  } } } as const
  // The titles of a few issues are in it, so it goes by those too. One that comes out of the trash
  // isn't among them yet.
  const named = store.answered(tokensOp).answer as { issues?: { id: string }[] } | undefined
  const { answer: fresh, problem: tokenProblem } = useAnswer(tokensOp, { parts: ['usage', 'crew', 'trash', 'projects'], anyIssue: by === 'project', issues: (named?.issues ?? []).map(({ id }) => id) })
  const said = useLast(fresh, `${period} ${dates.from} ${dates.to}`)
  const { answer: folders, problem: folderProblem } = useAnswer({ window: 'session_folders' }, { parts: ['usage', 'crew'] })
  // Whoever is at work stays on the account that their run began with. If that can't be read, the plans
  // stand there without anybody on them: a wrong place would be worse.
  const running = useMemo(() => members?.map(runningAs) ?? (crewProblem === undefined ? undefined : []), [members, crewProblem])
  const accounts = useMemo(() => (limits && running ? plansOf(limits, running, rows) : null), [limits, running, rows])
  const tokens = useMemo(() => tokensOf(said, { span: period, limits: limits ?? [], folders }), [said, period, limits, folders])
  // On and off are one choice, so there is one sender for both: never two at the same time.
  const { send, isSaving, refused } = useSend()
  const isOff = tokens !== null && 'folders' in tokens
  return (
    <>
      <Usage
        longChat={<LongChat />}
        {...props}
        span={period}
        unit={unit}
        onUnit={onUnit}
        dates={dates}
        onDates={(from, to) => { setCustom(`${from}..${to}`) }}
        Price={Monthly}
        planDrafts={{ writing, drop, plan, setPlan }}
        onIssueLimit={setLimit}
        spent={said?.spent}
        problem={problem}
        accounts={accounts}
        onAsk={accounts?.some((one) => one.canAsk) ? refresh : undefined}
        asking={accounts?.filter(({ answer, isAsking }) => isAsking || answer.kind === 'asking').map(({ id }) => id) ?? []}
        accountsHref={isBuilt(SETTINGS, 'accounts') ? settingsHref('accounts') : undefined}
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
  const { answer: waiting, problem: waitProblem } = useAnswer(WAITING, { anyIssue: true, parts: ['asks', 'teams'] })
  // Whatever happens to an issue can change these numbers, and so does another day.
  const store = useStore()
  const work = { window: { work_stats: { days: daysOf[props.span] } } } as const
  const { answer: said, problem } = useAnswer(work, { anyIssue: true, parts: ['usage', 'crew', 'projects', 'asks'] })
  const today = useToday()
  const day = useRef(today)
  useEffect(() => {
    if (day.current === today) return
    day.current = today
    askAgain(store, { window: { work_stats: { days: daysOf[props.span] } } })
  }, [store, props.span, today])
  const trouble = problem ?? waitProblem
  const stats = useMemo(() => workOf(said, props.span), [said, props.span])
  return (
    <>
      <UsageWork
        {...props}
        now={waiting ? nowOf(waiting, rows) : null}
        stats={stats}
        trouble={trouble ? { message: trouble, retry: () => { askAgain(store, problem ? work : WAITING) } } : undefined}
        projectHref={(project) => isBuilt('/project/:project/:page?') ? addressOf('/project/:project/:page?', { project }) : ''}
        waitingHref={isBuilt('/waiting') ? addressOf('/waiting') : undefined}
      />
      {list}
    </>
  )
}
