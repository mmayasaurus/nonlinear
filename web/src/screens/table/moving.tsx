import { useCallback, useEffect, useEffectEvent, useRef } from 'react'
import { Button as Handle } from 'react-aria-components/Button'
import { useDragAndDrop } from 'react-aria-components/useDragAndDrop'
import { Grip } from '../../icons/marks.tsx'
import { isComposing } from '../../parts/composing.ts'
import { restKeys } from '../../parts/hanging.ts'
import './moving.css'

interface MovingProps {
  isDisabled?: boolean
  /** The lines that there are now, by their keys, from the top down. */
  keys: readonly string[]
  nameOf: (key: string) => string
  onTake?: (key: string) => void
  onMove: (keys: ReadonlySet<string>, to: string, place: 'before' | 'after') => void
}

/** For a `GridList` whose lines are moved by their grip, with the pointer or the keys: Enter
    takes a line, the arrows lead to the place, and Enter puts it there. Esc leaves it. Give the
    list all that this gives back: `<GridList {...useMoving({ … })}>`. */
export function useMoving({ keys, nameOf, onTake, onMove, isDisabled = false }: MovingProps) {
  const box = useRef<HTMLElement>(null)
  /** What is moved now, and the lines that there were then. */
  const moved = useRef<{ key: string; all: readonly string[] } | null>(null)
  const { dragAndDropHooks } = useDragAndDrop({
    isDisabled,
    getItems: (all) => [...all].map((key) => ({ 'text/plain': nameOf(String(key)) })),
    pointerDragSource: 'handle',
    onDragStart: ({ keys: [key] }) => {
      moved.current = { key: String(key), all: keys }
      onTake?.(String(key))
    },
    onReorder: ({ keys: which, target }) => {
      if (target.dropPosition !== 'on') onMove(new Set([...which].map(String)), String(target.key), target.dropPosition)
    },
  })
  /** The line went while somebody moved it with the keys. React Aria goes on with the move then,
      and keeps all keys for it. So that ends, and the focus goes to the nearest line that is
      left, as `useNextLine` in parts/lines.ts has it: the one below, else the one above. */
  const look = useEffectEvent(() => {
    const was = moved.current
    if (!was || keys.includes(was.key) || !dragAndDropHooks.isVirtualDragging?.()) return
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    const i = was.all.indexOf(was.key)
    const next = [...was.all.slice(i + 1), ...was.all.slice(0, i).reverse()].find((key) => keys.includes(key))
    const line = next === undefined ? null : box.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(next)}"]`)
    ;(line ?? box.current)?.focus()
    // Nobody here took it away, and the next key was meant for the move.
    restKeys()
  })
  const all = keys.join(' ')
  useEffect(() => {
    look()
  }, [all])
  const ref = useCallback((list: HTMLElement | null) => {
    box.current = list
    list?.addEventListener('keydown', onEscape, true)
    return () => {
      list?.removeEventListener('keydown', onEscape, true)
    }
  }, [])
  // The fields and buttons in a line keep the arrows and the letters, and Tab goes from one to the
  // next.
  return { ref, dragAndDropHooks, keyboardNavigationBehavior: 'tab' as const }
}

/** With `keyboardNavigationBehavior="tab"` React Aria lets no key but Tab out of a line, and so
    whatever stands around the list never hears Esc. It hears it from the list's place instead.
    While a line is moved this never comes here: Esc ends the move. */
function onEscape(event: KeyboardEvent) {
  const { target, currentTarget } = event
  if (event.key !== 'Escape' || isComposing(event)) return
  if (!(target instanceof Element) || !(currentTarget instanceof Element) || target.matches('[role=row]')) return
  // In a name being changed in place, Esc cancels the edit.
  if (target.closest('[data-keeps-escape]')) return
  event.preventDefault()
  event.stopPropagation()
  currentTarget.parentElement?.dispatchEvent(new KeyboardEvent('keydown', event))
}

export function MoveGrip({ name, className = 'table-grip' }: { name: string; className?: string }) {
  return <Handle slot="drag" className={className} aria-label={`Move ${name}`}><Grip /></Handle>
}
