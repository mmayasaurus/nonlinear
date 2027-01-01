import { usePaneActive } from '../../parts/panes/active.ts'
import { useEffect, useEffectEvent, useState, type DragEvent, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { toast } from '../../parts/toast.tsx'
import { pasteNamer } from './kinds.ts'
import './files.css'

interface DropFilesProps {
  /** The ID of the issue. */
  issue: string
  /** The whole page of the issue. Files can be let go anywhere on it. */
  children: ReactNode
  onAttach: (files: File[]) => void
  /** Why nothing can be attached now. */
  off?: string | undefined
}

/** A small window has files of its own, and so has the ground around one. What is let go or
    pasted there isn't for the issue behind it. */
export const inSmallWindow = (at: EventTarget | null) => at instanceof Element && at.closest('[role=dialog], [role=alertdialog], .veil') !== null

/** A text copied together with its picture, as from a spreadsheet, belongs in the field. */
export function isTextPaste(at: EventTarget | null, data: DataTransfer) {
  return at instanceof Element && at.closest('input, textarea, [contenteditable]') !== null && data.types.includes('text/plain')
}

/** The files in what was dropped or pasted, and how many folders were among them. */
export function taken(data: DataTransfer): { files: File[]; folders: number } {
  const items = [...data.items].filter(({ kind }) => kind === 'file')
  const isFolder = (item: DataTransferItem) => item.webkitGetAsEntry()?.isDirectory === true
  const folders = items.filter(isFolder).length
  const files = folders === 0 ? [...data.files] : items.filter((item) => !isFolder(item)).flatMap((item) => item.getAsFile() ?? [])
  return { files, folders }
}

function sayNoFolder() {
  toast({ text: 'Can’t attach a folder', note: 'Attach the individual files or a .zip of the folder.', wrong: true })
}

/** An issue, a line of Done means and a chat say the same when a file can't be added. */
export function mayAttach(files: File[], folders: number, off: string | undefined) {
  if (off !== undefined) {
    toast({ text: files.length + folders === 1 ? 'The file wasn’t added' : 'The files weren’t added', note: off, wrong: true })
    return false
  }
  if (folders > 0) sayNoFolder()
  return files.length > 0
}

/** One for the whole window: two pastes in the same second can be on two pages. */
const nameIt = pasteNamer()

export function pastedFiles(files: File[]): File[] {
  const now = Date.now()
  return files.map((file) => {
    const name = nameIt(file.name, now)
    return name === file.name ? file : new File([file], name, { type: file.type })
  })
}

/** Takes files that are dropped on the page of an issue, or pasted there. */
export function DropFiles({ issue, children, onAttach, off }: DropFilesProps) {
  /** How many are held over the page. 0 if the web view doesn't say. */
  const [over, setOver] = useState<number | null>(null)

  /** The same for a drop and a paste: nothing while the server is away, never a folder. */
  const attach = ({ files, folders }: ReturnType<typeof taken>, pasted = false) => {
    if (mayAttach(files, folders, off)) onAttach(pasted ? pastedFiles(files) : files)
  }

  const paneActive = usePaneActive()
  const paste = useEffectEvent((event: ClipboardEvent) => {
    if (!paneActive) return
    const data = event.clipboardData
    if (!data || event.defaultPrevented) return
    if (inSmallWindow(event.target) || isTextPaste(event.target, data)) return
    const pasted = taken(data)
    if (pasted.files.length === 0 && pasted.folders === 0) return
    event.preventDefault()
    attach(pasted, true)
  })
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => { paste(event) }
    document.addEventListener('paste', onPaste)
    return () => { document.removeEventListener('paste', onPaste) }
  }, [])

  // If the files leave before the ground lies under them, nobody hears it, and the ground would
  // cover the page for good. Esc takes it away, and so does a pointer that moves: while files
  // are held, none does.
  const isOver = over !== null
  useEffect(() => {
    if (!isOver) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      // It is used up: by itself it would also leave the page.
      event.preventDefault()
      setOver(null)
    }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey) }
  }, [isOver])

  // A card or a piece of text that is dragged isn't meant for this.
  const hasFiles = ({ dataTransfer }: DragEvent) => dataTransfer.types.includes('Files')
  const drop = (event: DragEvent) => {
    if (!hasFiles(event)) return
    // Or the web view would leave the page and open the file.
    event.preventDefault()
    setOver(null)
    if (inSmallWindow(event.target)) return
    attach(taken(event.dataTransfer))
  }

  return (
    <div
      className="drop-files"
      onDragEnter={(event) => {
        if (!hasFiles(event)) return
        event.preventDefault()
        setOver(inSmallWindow(event.target) ? null : [...event.dataTransfer.items].filter(({ kind }) => kind === 'file').length)
      }}
      onDragOver={(event) => {
        if (!hasFiles(event)) return
        // A small window that takes files has said so before this hears of it.
        const isTaken = event.defaultPrevented
        event.preventDefault()
        if (inSmallWindow(event.target)) {
          if (!isTaken) event.dataTransfer.dropEffect = 'none'
        } else event.dataTransfer.dropEffect = off === undefined ? 'copy' : 'none'
      }}
      onDrop={drop}
    >
      {children}
      {over !== null && (
        // It lies over everything, and nothing in it is in the way of the pointer. So once the
        // files leave it, they have left the page.
        <div className="drop-over" role="status" onDragLeave={() => { setOver(null) }} onPointerMove={() => { setOver(null) }}>
          <div>
            <Icon name="clip" size={36} color="acc" />
            {off === undefined ? (
              <>
                <h2>{over === 0 ? `Drop to attach files to ${issue}` : `Let go, and ${over === 1 ? '1 file goes' : `${String(over)} files go`} on ${issue}`}</h2>
                <p>Files with matching names are added as new versions.<br />Each file can be up to 500 MB.</p>
              </>
            ) : (
              <>
                <h2>Nothing can go on {issue} now</h2>
                <p>{off}.</p>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
