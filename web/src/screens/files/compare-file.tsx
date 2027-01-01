import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Refused } from '../said/refused.tsx'
import '../docs/docs.css'

interface Props {
  restore?: string
  draft: string
  current: string
  label: string
  off: string | undefined
  isSaving: boolean
  problem: string | undefined
  onClose: () => void
  onSave: () => void
}

/** Both texts in full, including lines that a file preview would shorten.
    The action compares against this exact version again on the server. */
export function CompareFile({ restore, draft, current, label, off, isSaving, problem, onClose, onSave }: Props) {
  return (
    <Dialog isOpen title="Compare versions" width={850} onClose={onClose}
      note="The earlier version stays in the history."
      actions={<>
        <Button look="quiet" onPress={onClose}>{restore ? 'Cancel' : 'Keep editing'}</Button>
        <Button off={off} isPending={isSaving} onPress={onSave}>{restore ? 'Restore this version' : 'Save my draft instead'}</Button>
      </>}>
      <div className="docs-both file-compare">
        <section><h3>{restore ?? 'Your draft'}</h3><pre tabIndex={0}><Words>{draft}</Words></pre></section>
        <section><h3>{label}</h3><pre tabIndex={0}><Words>{current}</Words></pre></section>
      </div>
      {problem && <Refused>{problem}</Refused>}
    </Dialog>
  )
}
