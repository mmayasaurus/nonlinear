import type { KeyboardEvent, ReactNode } from 'react'
import { AnyWords } from '../../parts/any-words.tsx'
import { Button } from '../../parts/button.tsx'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { toOpen, useTurnsOff } from './places.ts'

interface FileFrameProps {
  name: string
  edited?: ReactNode
  editing?: ReactNode
  /** Something is written that the file doesn't have. */
  isUnsaved: boolean
  isSaving: boolean
  onUndo: () => void
  canUndo: boolean
  onOpenIn: () => void
  onSave: () => void
  off?: string | undefined
  actions?: ReactNode
  children: ReactNode
  /** Below, in small words: at the left and at the right. */
  foot: ReactNode
  footRight?: ReactNode
  /** Where somebody writes: that has the focus once "Save" or "Undo" has turned itself off. */
  toField: ReturnTo
}

/** A file that waits for ⌘S: its name and whether it is saved, the file itself, and what to know. */
export function FileFrame({ name, edited, editing, isUnsaved, isSaving, onUndo, canUndo, onOpenIn, onSave, off, children, actions, foot, footRight, toField }: FileFrameProps) {
  const box = useGoesAway<HTMLElement>(toOpen)
  const acts = useTurnsOff<HTMLDivElement>(toField)
  const save = () => {
    if (isUnsaved && !isSaving && off === undefined) onSave()
  }
  return (
    <section
      ref={box}
      className="file-frame"
      aria-label={name}
      onKeyDown={(event: KeyboardEvent) => {
        if (event.key.toLowerCase() !== 's' || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return
        // Also when there is nothing to save, or the web view would save the page itself.
        event.preventDefault()
        if (!event.repeat) save()
      }}
    >
      <div ref={acts} className="file-frame-head">
        {edited ? <div className="file-note-name"><h2><Words>{name}</Words></h2>{edited}</div> : <h2><Words>{name}</Words></h2>}
        <span className="file-frame-state" role="status">
          {!editing && isUnsaved && <><span className="file-unsaved" aria-hidden="true" />Not saved yet</>}
        </span>
        {actions}
        <Button compactIcon look="quiet" size="snug" icon="undo" again isDisabled={!canUndo} off={off} onPress={onUndo}>Undo</Button>
        <Button compactIcon="window" size="snug" onPress={onOpenIn}>Open in…</Button>
        <Button look="primary" size="snug" compactIcon="check" keys="⌘S" off={off} isPending={isSaving} isDisabled={!isUnsaved && !isSaving} onPress={save}>Save</Button>
      </div>
      {children}
      {editing ?? <SaveBar right={footRight}>{foot}</SaveBar>}
    </section>
  )
}

/** What to know about how a file is saved, at the bottom. */
export function SaveBar({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="save-bar">
      <span><AnyWords inRow>{children}</AnyWords></span>
      {right !== undefined && <span className="save-bar-right"><AnyWords inRow>{right}</AnyWords></span>}
    </div>
  )
}
