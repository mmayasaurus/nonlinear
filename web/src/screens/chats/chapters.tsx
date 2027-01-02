import { Actions } from '../../parts/actions/actions.tsx'
import { MenuItem } from '../../parts/actions/offer.tsx'
import { Button } from '../../parts/button.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { LongList } from '../../parts/long-list.tsx'
import { Words } from '../../parts/long-words.tsx'
import type { ChatChapter } from '../../wire/ChatChapter.ts'

interface ChaptersProps {
  chapters: readonly ChatChapter[]
  off: string | undefined
  onOpen: (said: number) => void
  onRename: (said: number) => void
  onRemove: (said: number) => void
}

/** The chapters of a chat, in the panel beside it. A press jumps there. */
export function Chapters({ chapters, off, onOpen, onRename, onRemove }: ChaptersProps) {
  const list = useNextLine()
  return (
    <div className="chat-chapters">
      {chapters.length === 0 && <p>No chapters yet. Open the menu beside a message and choose “Mark as chapter…” to name a place in this chat.</p>}
      <LongList label="Chapters" rows={chapters} keyOf={({ said }) => said} first={12}>{(shown) => <ul ref={list} aria-label="Chapters" tabIndex={-1}>
        {shown.map(({ said, name }) => (
          <li key={said} data-key={said} data-actions>
            <Button look="quiet" icon="flag" onPress={() => { onOpen(said) }}><Words>{name}</Words></Button>
            <Actions name={name}>
              <MenuItem icon="write" off={off} onAction={() => { onRename(said) }}>Rename…</MenuItem>
              <MenuItem icon="close" off={off} onAction={() => { onRemove(said) }}>Remove</MenuItem>
            </Actions>
          </li>
        ))}
      </ul>}</LongList>
    </div>
  )
}
