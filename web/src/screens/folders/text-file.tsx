import { useRef, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import { useThrowAway } from '../../parts/thrown-away.ts'
import { Refused } from '../said/refused.tsx'
import { CodeField } from './code-field.tsx'
import { FileFrame } from './file-frame.tsx'
import { Gone } from './gone.tsx'
import type { OpenText } from './made-of.ts'

interface TextFileProps {
  name: string
  open: OpenText
  /** Without it, what is written is saved as `writing` does it. */
  onSave?: () => void
  onOpenIn: () => void
  off?: string | undefined
  foot?: string
  footRight?: string
}

const plainLines = (text: string) => text.replace(/\r\n?/g, '\n')

/** A file that is plain text, such as code. It is saved with ⌘S, because a program may be waiting
    for it and half a line would break that. */
export function TextFile({ name, open: { text, writing, isSaving }, onSave, onOpenIn, off, foot, footRight }: TextFileProps) {
  const field = useRef<HTMLTextAreaElement>(null)
  /** Whether something was written here. What the web view can take back goes no further. */
  const [hasWritten, setWritten] = useState(false)
  const written: Pick<Drafting, 'drafts' | 'write' | 'throwAway'> = {
    drafts: writing.isWritten ? { text: { from: '', text: writing.value } } : {},
    write: (_where, words) => { writing.onChange(words) },
    throwAway: () => { writing.reset() },
  }
  const drop = useThrowAway(written)
  if (text === undefined) return <p className="docs-waits" aria-busy="true">Opening the file…</p>
  if (text === null) return <Gone what="file" writing={{ ...written, drop }} />
  const { state } = writing
  // A field knows only one kind of line end, and the core puts back those of the file. Else one
  // letter would be a change of every line.
  const [file, shown] = [plainLines(text), plainLines(writing.value)]
  // Whoever takes back all that they wrote has nothing to save.
  const isUnsaved = writing.isWritten && shown !== file
  return (
    <FileFrame
      name={name}
      isUnsaved={isUnsaved}
      isSaving={isSaving}
      canUndo={hasWritten && isUnsaved}
      onUndo={() => {
        field.current?.focus()
        // The web view keeps every step by itself, and this is its own ⌘Z. Nothing else gets there.
        // eslint-disable-next-line @typescript-eslint/no-deprecated
        document.execCommand('undo')
      }}
      onOpenIn={onOpenIn}
      onSave={onSave ?? writing.saveShown}
      toField={() => field.current}
      off={off}
      foot={<><Icon name="check" size={15} /> {foot ?? 'What you write is kept as a draft, even if the Mac loses power.'}</>}
      footRight={footRight ?? 'Notes save automatically. Press ⌘S to save other files.'}
    >
      {state && 'says' in state && !isSaving && <div className="file-refused"><Refused what="It isn’t saved.">{state.says}</Refused></div>}
      <CodeField
        name={name}
        file={file}
        text={shown}
        onText={(now) => {
          setWritten(true)
          writing.onChange(now)
        }}
        fieldRef={field}
        off={off}
      />
    </FileFrame>
  )
}
