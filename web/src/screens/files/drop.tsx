import { useEffect, useEffectEvent, useState, type DragEvent, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { toast } from '../../parts/toast.tsx'
import { pastedName } from './kinds.ts'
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

/** Takes files that are dropped on the page of an issue, or pasted there. */
export function DropFiles({ issue, children, onAttach, off }: DropFilesProps) {
  /** How many are held over the page. 0 if the web view doesn't say. */
  const [over, setOver] = useState<number | null>(null)

  const paste = useEffectEvent((event: ClipboardEvent) => {
    const pasted = [...(event.clipboardData?.files ?? [])]
    if (pasted.length === 0 || event.defaultPrevented) return
    const at = event.target instanceof Element ? event.target : null
    // A small window has files of its own. And a text that was copied together with its picture,
    // as from a spreadsheet, belongs into the field.
    if (at?.closest('[role=dialog], [role=alertdialog]')) return
    if (at?.closest('input, textarea') && event.clipboardData?.types.includes('text/plain')) return
    event.preventDefault()
    if (off !== undefined) {
      toast({ text: 'Nothing was attached', note: off, wrong: true })
      return
    }
    const now = Date.now()
    onAttach(pasted.map((file, i) => {
      const name = pastedName(file.name, now, i)
      return name === file.name ? file : new File([file], name, { type: file.type })
    }))
  })
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => { paste(event) }
    document.addEventListener('paste', onPaste)
    return () => { document.removeEventListener('paste', onPaste) }
  }, [])

  // A card or a piece of text that is dragged isn't meant for this.
  const hasFiles = ({ dataTransfer }: DragEvent) => dataTransfer.types.includes('Files')
  const drop = (event: DragEvent) => {
    if (!hasFiles(event)) return
    // Or the web view would leave the page and open the file.
    event.preventDefault()
    setOver(null)
    if (off !== undefined) return
    const items = [...event.dataTransfer.items].filter(({ kind }) => kind === 'file')
    const isFolder = (item: DataTransferItem) => item.webkitGetAsEntry()?.isDirectory === true
    const folders = items.filter(isFolder).length
    const files = folders === 0 ? [...event.dataTransfer.files] : items.filter((item) => !isFolder(item)).flatMap((item) => item.getAsFile() ?? [])
    if (folders > 0) toast({ text: 'A folder can’t be attached', note: 'Attach the files in it, or a .zip of it.', wrong: true })
    if (files.length > 0) onAttach(files)
  }

  return (
    <div
      className="drop-files"
      onDragEnter={(event) => {
        if (!hasFiles(event)) return
        event.preventDefault()
        setOver([...event.dataTransfer.items].filter(({ kind }) => kind === 'file').length)
      }}
      onDragOver={(event) => {
        if (!hasFiles(event)) return
        event.preventDefault()
        event.dataTransfer.dropEffect = off === undefined ? 'copy' : 'none'
      }}
      onDrop={drop}
    >
      {children}
      {over !== null && (
        // It lies over everything, and nothing in it is in the way of the pointer. So once the
        // files leave it, they have left the page.
        <div className="drop-over" role="status" onDragLeave={() => { setOver(null) }}>
          <div>
            <Icon name="clip" size={36} color="acc" />
            {off === undefined ? (
              <>
                <h2>{over === 0 ? `Let go, and the files go on ${issue}` : `Let go, and ${over === 1 ? '1 file goes' : `${String(over)} files go`} on ${issue}`}</h2>
                <p>If a name is there already, the file becomes its new version.<br />A file can have 500 MB at most.</p>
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
