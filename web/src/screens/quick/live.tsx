import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { NotSaved } from '../../not-saved.tsx'
import { Button } from '../../parts/button.tsx'
import { toast, Toasts } from '../../parts/toast.tsx'
import { useBasics, useDrafts, useNotNow, useRows, useStanding, useStore } from '../../store/hooks.tsx'
import { prefOf } from '../../store/ops.ts'
import { findIn } from '../command/live.tsx'
import { newIssuesOf } from '../new/filing.ts'
import { aboutNew, draftIn, textsIn } from '../new/kept.ts'
import { useAlike } from '../new/live.tsx'
import { AwayBar } from '../shell/bars.tsx'
import { QuickAdd, type QuickAddProps } from './quick-add.tsx'

/** A window of its own. It doesn't ask for the sidebar, history or other pages' commands. */
export function LiveQuick() {
  const store = useStore()
  const basics = useBasics()
  const standing = useStanding()
  const off = useNotNow()
  const its = newIssuesOf(store, true)
  const now = useSyncExternalStore(its.subscribe, its.now)
  const id = now.open
  const { drafts } = useDrafts(aboutNew(id))
  const draft = draftIn(id, textsIn(drafts), now.begins)
  const rows = useRows({ team: draft.team })
  const { found, isFor } = useAlike(draft.team, draft.title.trim(), null)
  const matches = useMemo(() => {
    const likely = isFor ? found : []
    return [...likely, ...findIn(rows, draft.title).filter((row) => !likely.some((one) => one.id === row.id))]
  }, [draft.title, rows, found, isFor])
  const [added, setAdded] = useState<QuickAddProps['added']>()
  const [keys, setKeys] = useState<readonly string[] | null>(null)
  const [turn, setTurn] = useState(0)
  const opens = useRef(false)
  const box = useRef<HTMLElement>(null)

  const leave = useCallback((issue?: string) => {
    store.call({ window: { quick: issue ? { open: { issue } } : 'hide' } }).then(
      () => { setAdded(null) },
      (why: unknown) => {
        setAdded(null)
        toast({ text: issue ? `Open ${issue} in Nonlinear.` : 'Quick Add couldn’t close.', note: why instanceof Error ? why.message : 'Try again.', wrong: true })
      },
    )
  }, [store])

  const hasTeam = basics.teams.length > 0
  useLayoutEffect(() => {
    if (hasTeam) {
      its.opens()
      return
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) leave()
    }
    window.addEventListener('keydown', escape)
    return () => { window.removeEventListener('keydown', escape) }
  }, [hasTeam, its, leave])

  useLayoutEffect(() => {
    document.title = 'Quick Add'
    const saved = its.shows((one) => {
      if (!one) return
      if (opens.current) leave(one.id)
      else setAdded(one)
    })
    const show = store.showsItself((change) => its.isShownHere(change) && !prefOf(change.op))
    const again = () => {
      setAdded(null)
      setTurn((before) => before + 1)
      if (Object.keys(store.drafts(aboutNew(its.now().open)).drafts).length === 0 && !its.now().creating) its.begin()
    }
    window.addEventListener('nonlinear:quick', again)
    return () => {
      window.removeEventListener('nonlinear:quick', again)
      saved()
      show()
    }
  }, [its, store, leave])

  useEffect(() => {
    if (standing.is !== 'here') return
    let here = true
    store.call({ window: { quick: 'shortcut' } }).then(
      (answer) => { if (here) setKeys(typeof answer === 'object' ? answer.works : null) },
      () => { if (here) setKeys(null) },
    )
    return () => { here = false }
  }, [standing.is, store, turn])

  useLayoutEffect(() => {
    const main = box.current
    if (!main || standing.is !== 'here') return
    const size = new ResizeObserver(() => {
      const height = Math.ceil(main.getBoundingClientRect().height)
      store.call({ window: { quick: { fit: { height } } } }).catch(() => {
        // The window can still scroll at its previous size.
      })
    })
    size.observe(main)
    return () => { size.disconnect() }
  }, [store, standing.is, turn])

  return (
    <>
      <main className="quick-window" ref={box}>
        <h1 className="unseen">Quick Add</h1>
        <AwayBar standing={standing} onTryNow={store.tryNow} />
        {!hasTeam ? (
          <div className="quick-words">
            <p>Add a team in Nonlinear to create an issue.</p>
            <Button onPress={() => { leave() }}>Close</Button>
          </div>
        ) : (
          <QuickAdd
            key={turn}
            basics={basics}
            draft={draft}
            keys={keys}
            onChange={(next) => { its.change(next, draft) }}
            found={matches}
            onOpenIssue={leave}
            onCreate={(_, show) => {
              if (off !== undefined) {
                toast({ text: off, wrong: true })
                return
              }
              opens.current = show
              its.create(isFor && found.length > 0)
            }}
            added={added}
            isCreating={now.creating === id}
            refused={now.refused[id] ?? now.unclear[id] ?? now.unsure[id]}
            onClose={() => { leave() }}
          />
        )}
      </main>
      <Toasts><NotSaved /></Toasts>
    </>
  )
}
