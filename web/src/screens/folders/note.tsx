import { useEffect, useEffectEvent, useMemo, useState } from 'react'
import { useClock } from '../../parts/ago.tsx'
import { dayAt } from '../../parts/days.ts'
import type { ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import type { PageHref } from '../../parts/markdown.tsx'
import { Article } from '../docs/article.tsx'
import type { PageChanges, PageView } from '../docs/made-of.ts'
import type { State } from '../docs/words.ts'
import { SaveBar } from './file-frame.tsx'
import type { Folder, OpenNote } from './made-of.ts'
import { propertiesOf } from './words.ts'

/** So long after the last letter a note is saved, in milliseconds. */
export const STOPS = 2_000

interface NoteProps extends PageChanges {
  folder: Folder
  /** What the file is called, with its ending. */
  file: string
  page: PageView
  open: OpenNote
  isNew: boolean
  onSeen: () => void
  isAboutOpen: boolean
  onAbout: (isOpen: boolean) => void
  onVersions: () => void
  /** What the `useThrowAway` of whoever shows this gave. */
  drop: (name: string) => void
  pages: PageHref
  crew: readonly string[]
  ownerName: string
  faceOf: (name: string) => string | null
  returnTo: ReturnTo
  /** Why nothing can be changed at all. */
  off?: string | undefined
  /** Why nothing can be written into this file. Who looks after the note can still be said. */
  textOff?: string | undefined
}

/** A note: a page whose text is a file. It saves itself, because other programs show it, too. */
export function Note({ folder, file, open, page, textOff, off, ...rest }: NoteProps) {
  const { text } = open
  const today = useClock(dayAt)
  const { above, properties } = useMemo(() => propertiesOf(text.value, today), [text.value, today])
  /** The text that was last sent by itself, so a refusal doesn't send the same words in a loop. */
  const [tried, setTried] = useState<string | null>(null)
  const isOffline = textOff !== undefined || off !== undefined
  if (tried !== null && (!text.isWritten || isOffline || text.value !== tried)) setTried(null)
  const save = useEffectEvent(() => {
    setTried(text.value)
    text.saveTyped()
  })
  const isWaiting = text.isWritten && !open.isSaving && !isOffline && text.value !== tried
  useEffect(() => {
    if (!isWaiting) return
    const stops = setTimeout(save, STOPS)
    return () => {
      clearTimeout(stops)
    }
  }, [isWaiting, text.value])
  const state: State = folder.away
    ? { says: 'Last known version', color: 'mut' }
    : !folder.write
      ? { says: 'Read only', color: 'mut' }
      : open.isSaving
        ? { says: 'Saving…', color: 'mut' }
        : text.isWritten
          ? { says: 'Not saved yet', color: 'mut' }
          : { says: 'Saved in the file', icon: 'check', color: 'mut' }
  const isOutside = page.left_out?.by === 'outside'
  return (
    <div className="folder-note-page">
      <div className="docs-open">
        <Article {...rest} {...open} page={page} inside={0} note={{ state, above, properties, readOnly: folder.away !== null || !folder.write }} off={off} textOff={textOff ?? off} />
      </div>
      <SaveBar
        right={
          isOutside ? 'This can happen when two apps have the same note open.' : folder.write && !folder.away ? 'Obsidian and other apps see your changes, and Nonlinear sees theirs.' : undefined
        }
      >
        This is the file <strong><Words>{file}</Words></strong>.{folder.write && !folder.away && !isOutside && !isOffline && ' Changes save 2 seconds after you stop typing.'}
      </SaveBar>
    </div>
  )
}
