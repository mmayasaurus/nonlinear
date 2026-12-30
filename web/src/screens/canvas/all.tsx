import { useRef, useState, type ReactElement } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Empty } from '../../parts/empty.tsx'
import { Field } from '../../parts/field.tsx'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import type { CanvasRow } from '../../wire/CanvasRow.ts'
import { Problem, useSending } from '../panes/sending.tsx'
import { counted } from '../said/said.ts'
import './all.css'

// The canvases of a project and of an issue, and a new one.

interface CanvasesProps {
  /** `undefined`: they are still being loaded. */
  canvases: readonly CanvasRow[] | undefined
  problem?: string | undefined
  /** How many open notes each has, by its number. */
  openNotes: ReadonlyMap<number, number>
  href: (id: number) => string
  /** Makes one, and leads to it. */
  onAdd: (title: string) => Promise<unknown>
  off: string | undefined
}

/** "New canvas", with the question what it is about. */
function NewCanvas({ onAdd, off, button }: Pick<CanvasesProps, 'onAdd' | 'off'> & { button: (open: () => void) => ReactElement }) {
  const [title, setTitle] = useState<string | null>(null)
  const opener = useRef<HTMLSpanElement>(null)
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('new')
  const isEmpty = (title ?? '').trim() === ''
  const add = () => {
    if (title === null || isEmpty || off !== undefined) return
    send('new', async () => { await onAdd(title.trim()) }, () => { setTitle(null) })
  }
  return (
    <span ref={opener}>
      {button(() => { setTitle('') })}
      {title !== null && (
        <Dialog
          title="New canvas"
          isOpen
          width={440}
          onClose={() => { setTitle(null) }}
          returnTo={() => opener.current?.querySelector('button')}
          actions={
            <>
              <Button onPress={() => { setTitle(null) }}>Cancel</Button>
              <Button look="primary" isDisabled={isEmpty} isPending={isSending} off={off} onPress={add}>Create canvas</Button>
            </>
          }
        >
          <form onSubmit={(event) => { event.preventDefault(); add() }}>
            <Field label="Title" autoFocus value={title} onChange={setTitle} placeholder="What do you want to sketch?" />
          </form>
          <Problem>{problem}</Problem>
        </Dialog>
      )}
    </span>
  )
}

function Row({ canvas, notes, href, from }: { canvas: CanvasRow; notes: number; href: string; from?: string | undefined }) {
  const { title, change } = canvas
  return (
    <li className="canvas-row">
      <Icon name="shape" size={18} color="mut" />
      <span className="canvas-row-title">
        <TextLink href={href}><Words>{title}</Words></TextLink>
        {from !== undefined && <span className="canvas-row-from"><Words>{from}</Words></span>}
      </span>
      {notes > 0 && <span className="canvas-row-notes">{counted(notes, 'open note')}</span>}
      <span className="canvas-row-much">{change === 0 ? 'Empty' : counted(change, 'change')}</span>
    </li>
  )
}

/** The page "Canvases" of a project: its own, and those of its issues. */
export function AllCanvases({ canvases, problem, openNotes, href, onAdd, off, titleOf }: CanvasesProps & { titleOf: (issue: string) => string | undefined }) {
  const add = <NewCanvas onAdd={onAdd} off={off} button={(open) => <Button look="primary" icon="plus" off={off} onPress={open}>New canvas</Button>} />
  if (canvases === undefined) return <div className="canvas-all" aria-busy={problem === undefined}><Problem>{problem}</Problem></div>
  return (
    <div className="canvas-all" data-place="canvases">
      <Problem>{problem}</Problem>
      {canvases.length === 0
        ? <Empty icon="shape" title="Sketch with your agents" actions={add}>Draw an idea, point at a spot and say what you think. Your agents see it, answer and draw along.</Empty>
        : (
          <>
            <div className="canvas-all-head"><p>Sketch an idea, and your agents can draw along.</p>{add}</div>
            <ul className="canvas-rows" aria-label="Canvases">
              {canvases.map((canvas) => {
                const issue = typeof canvas.of === 'object' && 'issue' in canvas.of ? canvas.of.issue : undefined
                return <Row key={canvas.id} canvas={canvas} notes={openNotes.get(canvas.id) ?? 0} href={href(canvas.id)} from={issue && [issue, titleOf(issue)].filter(Boolean).join(' ')} />
              })}
            </ul>
          </>
        )}
    </div>
  )
}

/** What the page of an issue shows of them: one line for each, and a button. */
export function CanvasesOfIssue({ canvases = [], problem, openNotes, href, onAdd, off }: CanvasesProps) {
  return (
    <section className="canvas-of-issue" aria-label="Canvases">
      <div className="canvas-of-issue-head">
        <h2>Canvases</h2>
        <NewCanvas onAdd={onAdd} off={off} button={(open) => <Button look="quiet" size="small" icon="plus" off={off} onPress={open}>New canvas</Button>} />
      </div>
      <Problem>{problem}</Problem>
      {canvases.length > 0 && (
        <ul className="canvas-rows">
          {canvases.map((canvas) => <Row key={canvas.id} canvas={canvas} notes={openNotes.get(canvas.id) ?? 0} href={href(canvas.id)} />)}
        </ul>
      )}
    </section>
  )
}
