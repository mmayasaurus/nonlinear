import { useRef } from 'react'
import type { IconName } from '../../icons/icons.ts'
import { IconButton } from '../../parts/button.tsx'
import { Keys } from '../../parts/keys.tsx'
import { Menu, MenuItem } from '../../parts/menu.tsx'
import { Segments } from '../../parts/segments.tsx'
import { useBelowToasts } from '../../parts/toast.tsx'

// What somebody draws with. Excalidraw's own bar is hidden: it has windows of its makers in it.

export type Tool = 'selection' | 'freedraw' | 'rectangle' | 'ellipse' | 'diamond' | 'arrow' | 'line' | 'text' | 'eraser' | 'note'
export type Marking = 'spot' | 'area' | 'loop'

const shapes: readonly { id: Tool; name: string; key: string }[] = [
  { id: 'rectangle', name: 'Box', key: 'R' }, { id: 'ellipse', name: 'Circle', key: 'O' }, { id: 'diamond', name: 'Diamond', key: 'D' },
  { id: 'arrow', name: 'Arrow', key: 'A' }, { id: 'line', name: 'Line', key: 'L' },
]
const isShape = (tool: Tool) => shapes.some(({ id }) => id === tool)

export function Tools({ tool, onTool, marking, onMarking, onPicture, off }: {
  tool: Tool
  onTool: (tool: Tool) => void
  marking: Marking
  onMarking: (marking: Marking) => void
  onPicture: () => void
  /** Why nothing can be drawn here, in a backup that is only looked into. */
  off: string | undefined
}) {
  const bar = useRef<HTMLDivElement>(null)
  useBelowToasts(bar)
  const one = (id: Tool, icon: IconName, label: string) => (
    <span className="canvas-tool" data-on={tool === id || undefined}>
      <IconButton icon={icon} label={label} size={34} iconSize={19} aria-pressed={tool === id} off={off} onPress={() => { onTool(id) }} />
    </span>
  )
  return (
    <div className="canvas-tools" ref={bar}>
      {tool === 'note' && (
        <div className="canvas-marking">
          <Segments
            label="What the note is on"
            choices={[{ id: 'spot', name: 'A spot' }, { id: 'area', name: 'An area' }, { id: 'loop', name: 'A loop' }]}
            value={marking}
            onChange={onMarking}
            size="medium"
          />
        </div>
      )}
      <div className="canvas-bar" role="toolbar" aria-label="Drawing tools">
        {one('selection', 'point', 'Select (V)')}
        {one('freedraw', 'write', 'Draw by hand (P)')}
        <span className="canvas-tool" data-on={isShape(tool) || undefined}>
          <Menu label="Shapes" side="top" width={190} button={<IconButton icon="shape" label="Shapes" size={34} iconSize={19} off={off} />}>
            {shapes.map(({ id, name, key }) => <MenuItem key={id} right={<Keys press={[key]} />} onAction={() => { onTool(id) }}>{name}</MenuItem>)}
          </Menu>
        </span>
        {one('text', 'text', 'Text (T)')}
        <span className="canvas-tool"><IconButton icon="mock" label="Add a picture" size={34} iconSize={19} off={off} onPress={onPicture} /></span>
        {one('eraser', 'brush', 'Erase (E)')}
        {one('note', 'comment', 'Write a note (N)')}
      </div>
    </div>
  )
}
