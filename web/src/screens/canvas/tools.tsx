import { useRef } from 'react'
import type { IconName } from '../../icons/icons.ts'
import { Button, IconButton } from '../../parts/button.tsx'
import { Keys } from '../../parts/keys.tsx'
import { Menu, MenuItem, MenuRule } from '../../parts/menu.tsx'
import { Segments } from '../../parts/segments.tsx'
import { useBelowToasts } from '../../parts/toast.tsx'

// What somebody draws with. Excalidraw's own bar is hidden: it has windows of its makers in it.

export type Tool = 'selection' | 'freedraw' | 'rectangle' | 'ellipse' | 'diamond' | 'arrow' | 'line' | 'text' | 'eraser' | 'note'
/** `part`: one thing that is there already, such as a button on a screen. `draw`: strokes over one. */
export type Marking = 'spot' | 'area' | 'part' | 'draw'

export interface ScreenSize {
  name: string
  w: number
  h: number
}
/** How big an empty screen is. */
export const sizes: readonly ScreenSize[] = [{ name: 'Phone', w: 390, h: 844 }, { name: 'Tablet', w: 820, h: 1180 }, { name: 'Desktop', w: 1440, h: 900 }]
export const ScreenSizes = ({ onScreen }: { onScreen: (size: ScreenSize) => void }) =>
  sizes.map((size) => <MenuItem key={size.name} right={<span className="canvas-size">{`${String(size.w)} × ${String(size.h)}`}</span>} onAction={() => { onScreen(size) }}>{size.name}</MenuItem>)

const shapes: readonly { id: Tool; name: string; key: string }[] = [
  { id: 'rectangle', name: 'Box', key: 'R' }, { id: 'ellipse', name: 'Circle', key: 'O' }, { id: 'diamond', name: 'Diamond', key: 'D' },
  { id: 'arrow', name: 'Arrow', key: 'A' }, { id: 'line', name: 'Line', key: 'L' },
]
const isShape = (tool: Tool) => shapes.some(({ id }) => id === tool)

export function Tools({ onTouchUp, tool, onTool, marking, onMarking, onPicture, onScreen, onAskScreen, off }: {
  /** While one picture is selected. */
  onTouchUp: (() => void) | undefined
  tool: Tool
  onTool: (tool: Tool) => void
  marking: Marking
  onMarking: (marking: Marking) => void
  onPicture: () => void
  onScreen: (size: ScreenSize) => void
  onAskScreen: () => void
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
            choices={[{ id: 'spot', name: 'A spot' }, { id: 'area', name: 'An area' }, { id: 'part', name: 'A part of a screen' }, { id: 'draw', name: 'Drawing' }]}
            value={marking}
            onChange={onMarking}
            size="medium"
          />
        </div>
      )}
      {onTouchUp && tool === 'selection' && <div className="canvas-marking"><Button look="plain" icon="brush" onPress={onTouchUp}>Touch up…</Button></div>}
      <div className="canvas-bar" role="toolbar" aria-label="Drawing tools">
        {one('selection', 'point', 'Select (V)')}
        {one('freedraw', 'write', 'Draw by hand (P)')}
        <span className="canvas-tool" data-on={isShape(tool) || tool === 'eraser' || undefined}>
          <Menu label="Shapes" side="top" width={190} button={<IconButton icon="shape" label="Shapes" size={34} iconSize={19} off={off} />}>
            {shapes.map(({ id, name, key }) => <MenuItem key={id} right={<Keys press={[key]} />} onAction={() => { onTool(id) }}>{name}</MenuItem>)}
            <MenuRule />
            <MenuItem icon="brush" right={<Keys press={['E']} />} onAction={() => { onTool('eraser') }}>Eraser</MenuItem>
          </Menu>
        </span>
        {one('text', 'text', 'Text (T)')}
        <span className="canvas-tool"><IconButton icon="proof" label="Add a picture" size={34} iconSize={19} off={off} onPress={onPicture} /></span>
        <span className="canvas-tool">
          <Menu label="Add a screen" side="top" width={230} button={<IconButton icon="mock" label="Add a screen" size={34} iconSize={19} off={off} />}>
            <MenuItem icon="crew" onAction={onAskScreen}>Ask agents for a screen…</MenuItem>
            <MenuRule />
            <ScreenSizes onScreen={onScreen} />
          </Menu>
        </span>
        {one('note', 'comment', 'Write a note (N)')}
      </div>
    </div>
  )
}

/** How big the drawing is, at the bottom right. */
export function Zoom({ zoom, onZoom, onAll }: { zoom: number; onZoom: (zoom: number) => void; onAll: () => void }) {
  const percent = String(Math.round(zoom * 100))
  return (
    <div className="canvas-zoom" role="group" aria-label="Zoom">
      <Button look="quiet" size="small" again label="Zoom out" onPress={() => { onZoom(zoom / 1.25) }}>−</Button>
      <Button look="quiet" size="small" again label={`Show everything. Zoom is ${percent}%`} onPress={onAll}>{`${percent}%`}</Button>
      <Button look="quiet" size="small" again label="Zoom in" onPress={() => { onZoom(zoom * 1.25) }}>+</Button>
    </div>
  )
}
