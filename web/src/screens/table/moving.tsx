import { Button as Handle } from 'react-aria-components/Button'
import { useDragAndDrop } from 'react-aria-components/useDragAndDrop'
import { Grip } from '../../icons/marks.tsx'
import './moving.css'

/** For a `GridList` whose lines are moved by their grip, with the pointer or the keys: Enter
    takes a line, the arrows lead to the place, and Enter puts it there. Esc leaves it. */
export function useMoving(nameOf: (key: string) => string, onMove: (keys: ReadonlySet<string>, to: string, place: 'before' | 'after') => void) {
  return useDragAndDrop({
    getItems: (keys) => [...keys].map((key) => ({ 'text/plain': nameOf(String(key)) })),
    pointerDragSource: 'handle',
    onReorder: ({ keys, target }) => {
      if (target.dropPosition !== 'on') onMove(new Set([...keys].map(String)), String(target.key), target.dropPosition)
    },
  }).dragAndDropHooks
}

export function MoveGrip({ name }: { name: string }) {
  return <Handle slot="drag" className="table-grip" aria-label={`Move ${name}`}><Grip /></Handle>
}
