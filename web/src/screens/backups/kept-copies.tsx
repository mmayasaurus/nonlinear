import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { listed } from '../../parts/listed.ts'
import { Words } from '../../parts/long-words.tsx'
import { counted } from '../said/said.ts'
import './backups.css'

export interface KeptCopiesProps {
  isOpen: boolean
  /** Where the folder `copies` of this window is. */
  folder: string
  /** How many files in it the owner has unpacked or changed. */
  files: number
  /** How many other things the owner has put beside that folder. They stay too, with the folder
      that they are in. */
  others?: number
  /** Only where the Finder can show it. */
  onShow?: () => void
  /** Closes the window. The folder stays. */
  onCloseWindow: () => void
  /** Goes on looking. Esc does the same. */
  onStay: () => void
}

/** Before the window of a backup closes, if there is work of the owner's in its `copies`. The
    rest of what was opened goes with the window. This doesn't. */
export function KeptCopies({ isOpen, folder, files, others = 0, onShow, onCloseWindow, onStay }: KeptCopiesProps) {
  const did = [
    files > 0 && `unpacked or changed ${counted(files, 'file')}`,
    others > 0 && `put ${counted(others, 'thing')} beside its folder “copies”`,
  ].filter((one) => one !== false)
  return (
    <Dialog
      title="What you changed here is kept"
      width={520}
      isOpen={isOpen}
      onClose={onStay}
      actions={
        <>
          {onShow && <Button onPress={onShow}>Show in Finder</Button>}
          <Button look="primary" onPress={onCloseWindow}>
            Close the window
          </Button>
        </>
      }
    >
      <p>
        You {listed(did)} while you looked inside this backup. When the window closes, Nonlinear takes its copy of the backup away,
        but not this folder:
      </p>
      <p className="kept-folder">
        <code>
          <Words>{others > 0 ? folder.replace(/\/copies$/, '') : folder}</Words>
        </code>
      </p>
      <p>The backup itself stays as it was. Nonlinear never touches this folder again, so it is yours to keep.</p>
    </Dialog>
  )
}
