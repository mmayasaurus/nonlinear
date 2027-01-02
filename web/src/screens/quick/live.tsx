import { usePaneActive } from '../../parts/panes/active.ts'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { NotSaved } from '../../not-saved.tsx'
import { Button } from '../../parts/button.tsx'
import { toast, Toasts } from '../../parts/toast.tsx'
import { useBasics, useDrafts, useNotNow, useStanding, useStore } from '../../store/hooks.tsx'
import { prefOf } from '../../store/ops.ts'
import { isEmpty } from '../new/draft.ts'
import { newIssuesOf } from '../new/filing.ts'
import { aboutNew, draftIn, textsIn } from '../new/kept.ts'
import { useAlike } from '../new/live.tsx'
import { entryNow, useGo } from '../shell/router.tsx'
import { addressOf, type ScreenProps } from '../shell/screen.ts'
import { AwayBar } from '../shell/bars.tsx'
import { QuickAdd, type QuickAddProps } from './quick-add.tsx'

/** Only the small window itself asks the Mac to resize or hide it. */
export function LiveQuick({ close }: Partial<Pick<ScreenProps, 'close'>>) {
  const go = useGo()
  const Frame = close ? 'section' : 'main'
  const store = useStore()
  const basics = useBasics()
  const standing = useStanding()
  const off = useNotNow()
  const its = newIssuesOf(store, true)
  const now = useSyncExternalStore(its.subscribe, its.now)
  const id = now.open
  const { drafts } = useDrafts(aboutNew(id))
  const draft = draftIn(id, textsIn(drafts), now.begins)
  const hasTeam = basics.teams.length > 0
  const team = basics.teams.some(({ prefix }) => prefix === draft.team) ? draft.team : ''
  const { found, isFor } = useAlike(team, draft.title.trim(), null)
  const [added, setAdded] = useState<QuickAddProps['added']>()
  const [keys, setKeys] = useState<readonly string[] | null>(null)
  const [turn, setTurn] = useState(0)
  const opens = useRef(false)
  const box = useRef<HTMLElement>(null)

  const leave = useCallback((issue?: string) => {
    if (close) {
      if (issue) go.to(addressOf('/issue/:issue', { issue }))
      else close()
      return
    }
    // The Mac can hide this window even if its server has stopped.
    if (!issue && !window.dispatchEvent(new Event('nonlinear:hide-quick', { cancelable: true }))) return
    store.call({ window: { quick: issue ? { open: { issue } } : 'hide' } }).catch((why: unknown) => {
      setAdded(null)
      toast({ text: issue ? `Open ${issue} in Nonlinear.` : 'Quick Add couldn’t close.', note: why instanceof Error ? why.message : 'Try again.', wrong: true })
    })
  }, [store, close, go])

  const active = usePaneActive()
  useLayoutEffect(() => {
    if (!active) return
    if (hasTeam) {
      const { open, creating, unsure } = its.now()
      if (!creating && !(open in unsure) && isEmpty(its.draft(open))) its.begin()
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('.veil, .pop')) leave()
    }
    window.addEventListener('keydown', escape)
    return () => { window.removeEventListener('keydown', escape) }
  }, [active, hasTeam, its, leave, turn])

  useLayoutEffect(() => {
    document.title = 'Quick Add'
    const entry = entryNow()
    const saved = its.shows((one) => {
      if (!one || entryNow() !== entry) return
      if (opens.current) leave(one.id)
      else setAdded(one)
    })
    const show = store.showsItself((change) => its.isBeside(change) || (its.isShownHere(change) && !prefOf(change.op)))
    const stayed = () => {
      toast({ text: 'Your changes are still here.', note: 'Press Esc again to hide Quick Add without losing your changes.', wrong: true })
    }
    const again = () => {
      setAdded(null)
      setTurn((before) => before + 1)
    }
    window.addEventListener('nonlinear:quick', again)
    window.addEventListener('nonlinear:quick-stayed', stayed)
    return () => {
      window.removeEventListener('nonlinear:quick', again)
      window.removeEventListener('nonlinear:quick-stayed', stayed)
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
    if (!main || close) return
    let pending: number | undefined
    let fitting = false
    const fit = () => {
      if (fitting || pending === undefined) return
      const height = pending
      pending = undefined
      if (store.standing().is !== 'here') {
        window.dispatchEvent(new CustomEvent('nonlinear:quick-height', { detail: height }))
        return
      }
      fitting = true
      const next = () => {
        fitting = false
        fit()
      }
      // After either answer only the latest size matters.
      store.call({ window: { quick: { fit: { height } } } }).then(next, next)
    }
    const size = new ResizeObserver(() => {
      pending = Math.ceil(main.getBoundingClientRect().height)
      fit()
    })
    size.observe(main)
    return () => {
      pending = undefined
      size.disconnect()
    }
  }, [store, close])

  return (
    <>
      <Frame className="quick-window" ref={box}>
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
            found={isFor ? found : []}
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
            isCreating={now.creating === id || id in now.unsure}
            waiting={now.unsure[id]}
            refused={now.refused[id] ?? now.unclear[id]}
            onClose={() => { leave() }}
          />
        )}
      </Frame>
      {!close && <Toasts><NotSaved /></Toasts>}
    </>
  )
}
