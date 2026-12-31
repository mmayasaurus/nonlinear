import { useState, type ComponentProps } from 'react'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Segments } from '../../parts/segments.tsx'
import { Tick } from '../../parts/tick.tsx'
import { toast } from '../../parts/toast.tsx'
import { Problem, useSending } from '../panes/sending.tsx'
import type { HowToSave } from './excalidraw.ts'
import { WhatToTake, type Part } from './take.tsx'

type Kind = HowToSave['as']
const kinds: Readonly<Record<Kind, string>> = {
  html: 'Open the screen in a browser. Drawings on top aren’t included.',
  png: 'A picture for any app.',
  svg: 'Sharp at any size, for websites and design apps.',
  excalidraw: 'You can keep editing it here or in Excalidraw.',
}

/** "Save as…": the drawing as a file, wherever somebody wants it. */
export function SaveAs({ parts, first, draw, onSave, onClose, returnTo, off }: {
  parts: readonly Part[]
  /** What is chosen when it opens. */
  first: Part
  draw: ComponentProps<typeof WhatToTake>['draw']
  /** Asks where, and answers where it is, or `null` if nobody chose a place. */
  onSave: (part: Part, how: HowToSave) => Promise<string | null>
  onClose: () => void
  returnTo: ComponentProps<typeof Dialog>['returnTo'] & {}
  off: string | undefined
}) {
  const [part, setPart] = useState(first)
  const [as, setAs] = useState<Kind>('png')
  const [size, setSize] = useState<'1' | '2'>('2')
  const [hasGround, setGround] = useState(true)
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('save')
  const save = () => {
    send('save', async () => {
      const place = await onSave(part, { as, scale: size === '1' ? 1 : 2, hasGround })
      if (place === null) return
      toast({ text: `Saved “${place.split('/').at(-1) ?? place}”.` })
      onClose()
    })
  }
  return (
    <Dialog
      title="Save as"
      isOpen
      width={480}
      stays={isSending}
      onClose={() => { if (!isSending) onClose() }}
      returnTo={returnTo}
      actions={
        <>
          <Button isDisabled={isSending} onPress={onClose}>Cancel</Button>
          <Button look="primary" isPending={isSending} off={off} onPress={save}>Save…</Button>
        </>
      }
    >
      <div className="canvas-form" inert={isSending}>
        <WhatToTake {...{ parts, draw }} value={part} onChange={(next) => { setPart(next); if (!next.hasHtml && as === 'html') setAs('png') }} />
        <div className="canvas-form-line">
          <span>Format</span>
          <div>
            <Segments label="Format" size="medium" choices={[{ id: 'png', name: 'PNG' }, { id: 'svg', name: 'SVG' }, { id: 'excalidraw', name: 'Excalidraw' }, ...(part.hasHtml ? [{ id: 'html' as const, name: 'HTML' }] : [])]} value={as} onChange={setAs} />
            <p>{kinds[as]}</p>
          </div>
        </div>
        {as === 'png' && (
          <div className="canvas-form-line">
            <span>Size</span>
            <Segments label="Size" size="medium" choices={[{ id: '1', name: 'Normal' }, { id: '2', name: 'Double' }]} value={size} onChange={setSize} />
          </div>
        )}
        {(as === 'png' || as === 'svg') && <Tick label="White background" isSelected={hasGround} onChange={setGround} />}
        <Problem>{problem}</Problem>
      </div>
    </Dialog>
  )
}
