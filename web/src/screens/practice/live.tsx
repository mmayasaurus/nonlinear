import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { useClock } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { PageHead } from '../../parts/page-head.tsx'
import { toast } from '../../parts/toast.tsx'
import { Refused } from '../../store/carrier.ts'
import { useAnswer, useBasics, useIssue, useNotNow, usePref, useRows, useStanding, useStore } from '../../store/hooks.tsx'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import { useFinished } from '../issues/finished.ts'
import { Setting } from '../preferences/head.tsx'
import { useWords } from '../shell/router.tsx'
import { Compare, type Mark } from './compare.tsx'
import { practice, Problem, type PracticeProps, type Snapshot } from './parts.tsx'
import { Practice, PracticeSetting } from './practice.tsx'
import { sample } from './sample.ts'

export function LivePracticeSetting() {
  const { copy } = useBasics()
  if (typeof copy !== 'object') return <Everyday general />
  return 'practice' in copy ? <Setting name="Practice"><Button href={practice}>Compare 20</Button></Setting> : null
}

export function LivePractice() {
  const { copy } = useBasics()
  if (typeof copy !== 'object') return <Everyday />
  if ('practice' in copy) return <LiveCompare />
  return <div className="prefs"><PageHead title="Practice" /><p>Open Practice in your everyday window.</p></div>
}

/** The two buttons in the bar of a Practice window: open the discard question in the everyday
    window, or close Practice. */
export function PracticeActions() {
  const store = useStore()
  const notNow = useNotNow()
  const off = useStanding().is === 'here' ? undefined : notNow
  const [doing, setDoing] = useState<'away' | 'closing'>()
  const does = (what: 'away' | 'closing', call: () => Promise<unknown>, not: string) => {
    if (doing !== undefined) return
    setDoing(what)
    call()
      .catch((why: unknown) => {
        toast({ text: not, note: failure(why).message, wrong: true })
      })
      .finally(() => {
        setDoing(undefined)
      })
  }
  return (
    <>
      <Button
        size="small"
        isPending={doing === 'away'}
        onPress={() => {
          does('away', () => store.call({ window: { new_window: { address: `${practice}?away=1` } } }), 'Practice settings didn’t open.')
        }}
        off={off}
      >
        Discard copy…
      </Button>
      <Button
        size="small"
        isPending={doing === 'closing'}
        onPress={() => {
          does('closing', () => store.call({ window: 'close_copy' }), 'This window wasn’t closed.')
        }}
        off={off}
      >
        Close
      </Button>
    </>
  )
}

function failure(why: unknown) {
  if (!(why instanceof Refused)) return { message: why instanceof Error ? why.message : 'Nonlinear didn’t answer. Try again.' }
  const detail = why.detail
  const theirs = detail && typeof detail === 'object' && 'theirs' in detail && detail.theirs
  return { message: why.message, ...(typeof theirs === 'string' && { theirs }) }
}

function Everyday({ general = false }: { general?: boolean }) {
  const store = useStore()
  const { crew } = useBasics()
  const off = useNotNow()
  const here = useStanding().is === 'here'
  const [askedAway, setAskedAway] = useWords('away')
  const [view, setView] = useState<Snapshot>()
  const [report, setReport] = useState<{ since: number; answer: PracticeProps['report']; urls: Record<string, string> }>()
  const [problem, setProblem] = useState<PracticeProps['error']>()
  const [error, setError] = useState<PracticeProps['error']>()
  const [pending, setPending] = useState(false)
  const busy = useRef(false)
  const turn = useRef(0)
  const reading = useRef(0)
  // Progress lives beside the database. It sends no event to this or another window.
  // Looking at the whole copy counts every file, so only do that on entry or a change.
  const read = async (full: boolean) => {
    const mine = ++turn.current
    try {
      const progress = await store.call({ window: 'practice_progress' })
      if (mine !== turn.current) return
      const changed = progress?.phase !== view?.progress?.phase
      if (view && !full && !changed && !problem) {
        setView({ ...view, progress })
        return
      }
      const look = await store.call({ window: 'practice_look' })
      if (mine !== turn.current) return
      // A problem with Keychain mustn't hide an ongoing copy or prevent replacing a key.
      let keyProblem: PracticeProps['error']
      const saved = general && !look ? null : await store.call({ window: 'linear_key' }).catch((why: unknown) => {
        keyProblem = failure(why)
        return null
      })
      if (mine !== turn.current) return
      setView({ saved, look, progress })
      setProblem(keyProblem)
      if (!general && look && report?.since !== look.since && (!progress || progress.phase === 'done')) {
        const answer = await store.call({ window: 'practice_report' })
        if (mine !== turn.current) return
        const urls: Record<string, string> = {}
        if (answer && 'missing' in answer && answer.missing.length > 0) {
          const ids = [...new Set(answer.missing.map((item) => item.id).filter(Boolean))].slice(0, 20)
          const found = await Promise.all(ids.map((id) =>
            store.call({ window: { practice_issue_url: { id } } }).then((url) => [id, url] as const, () => [id, null] as const),
          ))
          if (mine !== turn.current) return
          for (const [id, url] of found) {
            if (url) urls[id] = url
          }
        }
        setReport({ since: look.since, answer, urls })
      }
    } catch (why) {
      if (mine === turn.current) throw why
    }
  }
  const lookNow = (full: boolean) => {
    reading.current++
    read(full).catch((why: unknown) => { setProblem(failure(why)) }).finally(() => { reading.current-- })
  }
  const refresh = useEffectEvent((full: boolean) => {
    // A big copy can take longer than until the next look, which would replace each one before it ends.
    if (!busy.current && (full || reading.current === 0)) lookNow(full)
  })
  const tick = useClock((now) => now)
  useEffect(() => {
    if (!here) return
    const focus = () => { refresh(true) }
    window.addEventListener('focus', focus)
    return () => { window.removeEventListener('focus', focus) }
  }, [here])
  const previous = useRef(false)
  useEffect(() => {
    if (here) refresh(!previous.current)
    previous.current = here
  }, [here, tick])

  if (!view) {
    const loading = <><Problem error={problem} />{problem && <Button off={off} onPress={() => { lookNow(true) }}>Try again</Button>}</>
    return general ? <Setting name="Practice">{loading}</Setting> :
      <div className="prefs" aria-busy={!problem}><PageHead title="Practice" />{loading}</div>
  }
  const run = (work: () => Promise<void>) => {
    if (busy.current || off) return
    busy.current = true
    turn.current++
    setPending(true)
    setError(undefined)
    work().finally(() => {
      busy.current = false
      setPending(false)
    }).catch((why: unknown) => { setError(failure(why)) })
  }
  const props: PracticeProps = {
    ...view, crew: crew.map(({ name }) => name), off, pending, error: error ?? problem,
    report: report && report.since === view.look?.since ? report.answer : undefined,
    missingUrls: report && report.since === view.look?.since ? report.urls : undefined,
    teams: (then) => { run(async () => { then(await store.call({ window: 'practice_teams' })) }) },
    send: (action, then) => {
      run(async () => {
        let cancelled = false
        try {
          if (typeof action === 'object' && ('away' in action || 'practice_start' in action)) {
            const now = await store.call({ window: 'practice_look' })
            const was = view.look
            if (now && was && now.since === was.since && (now.issues !== was.issues || now.changes !== was.changes || now.comments !== was.comments)) {
              setError({ message: 'Practice changed. Check the numbers and try again.' })
              return
            }
          }
          if (typeof action === 'object' && 'away' in action) {
            await store.call({ window: { practice_throw_away: { since: action.since } } })
            if (action.away) {
              await store.call({ window: 'forget_linear_key' }).catch((why: unknown) => {
                setError({ message: 'Practice moved to your Mac’s Trash. ' + failure(why).message })
              })
            }
          } else if (typeof action === 'object' && 'practice_save_report' in action) {
            cancelled = !await store.call({ window: action })
            if (!cancelled) toast({ text: 'Report saved.' })
          } else {
            const answer = await store.call({ window: action })
            cancelled = action === 'ask_linear_key' && answer === null
          }
        } finally {
          await read(true).catch((why: unknown) => { setProblem(failure(why)) })
        }
        then?.(cancelled)
      })
    },
  }
  // A question about the old copy must never turn into consent to replace the new one.
  return general ? <PracticeSetting key={view.look?.since} {...props} /> : (
    <Practice
      key={view.look?.since}
      {...props}
      question={askedAway === '1' && view.look ? 'away' : undefined}
      onQuestionClose={() => { if (askedAway) setAskedAway('') }}
    />
  )
}

const isSample = (ids: JsonValue): ids is string[] =>
  Array.isArray(ids) && ids.length <= 20 && ids.every((id) => typeof id === 'string' && id.length > 0)

function LiveCompare() {
  const [ids, keep] = usePref<string[]>('practice.sample', [], isSample)
  const [index, go] = useState(0)
  const id = ids[index]
  if (!id) return <Pick keep={keep} />
  return <Marked ids={ids} id={id} index={index} go={go} />
}

function Pick({ keep }: { keep: (ids: string[]) => void }) {
  const current = useRows()
  const finished = useFinished(true)
  const loaded = !finished.problem && finished.pages.length === finished.begins.length
  const empty = loaded && !current.length && !finished.rows.length
  useEffect(() => {
    if (loaded && !empty) keep(sample([...current, ...finished.rows].map(({ id }) => id)))
  }, [loaded, empty, current, finished, keep])
  return <div className="prefs"><PageHead title="Compare 20" />
    {finished.problem ? <Problem error={{ message: finished.problem }} /> :
      <p role="status">{empty ? 'There are no issues to compare.' : 'Choosing issues…'}</p>}</div>
}

function Marked({ ids, index, id, go }: { ids: string[]; index: number; id: string; go: (to: number) => void }) {
  const { issue, problem, isGone } = useIssue(id)
  const url = useAnswer({ window: { practice_issue_url: { id } } }, { issues: [id] })
  const links = useAnswer({ links: { id } }, { issues: [id] })
  const [marks, set] = usePref<Record<string, Mark>>('practice.marks', {}, (value): value is Record<string, Mark> =>
    !!value && typeof value === 'object' && !Array.isArray(value) && Object.values(value).every((one) =>
      !!one && typeof one === 'object' && 'note' in one && typeof one.note === 'string' && 'answer' in one &&
      (one.answer === 'Right' || one.answer === 'Wrong' || one.answer === null)))
  return <Compare ids={ids} index={index} go={go} marks={marks} mark={(one) => { set({ ...marks, [id]: one }) }}
    issue={issue} url={url.answer} links={links.answer} problem={isGone ? 'This issue is no longer in Practice.' : problem ?? links.problem ?? url.problem} off={useNotNow()} />
}
