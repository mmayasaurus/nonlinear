import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Words } from '../../parts/long-words.tsx'
import { counted } from '../said/said.ts'
import './backups.css'

export interface KeptCopiesProps {
  isOpen: boolean
  /** Where the folder `copies` of this window is. */
  folder: string
  /** How many files in it the owner has unpacked or changed. */
  files: number
  onShow: () => void
  /** Closes the window. The folder stays. */
  onCloseWindow: () => void
  /** Goes on looking. Esc does the same. */
  onStay: () => void
}

/** Before the window of a backup closes, if there is work of the owner's in its `copies`. The
    rest of what was opened goes with the window. This doesn't. */
export function KeptCopies({ isOpen, folder, files, onShow, onCloseWindow, onStay }: KeptCopiesProps) {
  return (
    <Dialog
      title="What you changed here is kept"
      width={520}
      isOpen={isOpen}
      onClose={onStay}
      actions={
        <>
          <Button onPress={onShow}>Show in Finder</Button>
          <Button look="primary" onPress={onCloseWindow}>
            Close the window
          </Button>
        </>
      }
    >
      <p>
        You unpacked or changed {counted(files, 'file')} while you looked inside this backup. When the window closes,
        Nonlinear takes its copy of the backup away, but not this folder:
      </p>
      <p className="kept-folder">
        <code>
          <Words>{folder}</Words>
        </code>
      </p>
      <p>The backup itself stays as it was. Nonlinear never touches this folder again, so it is yours to keep.</p>
    </Dialog>
  )
}
