import { useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button } from '../../parts/button.tsx'
import { LongList } from '../../parts/long-list.tsx'
import { inNumbers } from '../../parts/number.ts'
import type { TurnChanged } from '../../wire/TurnChanged.ts'
import { AsNamed } from '../said/folder-name.tsx'

/** More tabs than this at once would only hide each other. */
const AT_ONCE = 12
const did = { new: 'New', gone: 'Deleted', changed: '', renamed: 'Renamed', unfinished: 'Merge conflict' }

function Lines({ added, removed, atLeast = false, about = false }: { added: number; removed: number; atLeast?: boolean; about?: boolean }) {
  return (
    <span className="turn-lines">
      {about ? <small>about </small> : atLeast && <small>at least </small>}
      <span className="unseen">{`Line changes, ${inNumbers(added)} added, ${inNumbers(removed)} removed`}</span>
      <b aria-hidden="true">+{inNumbers(added)}</b> <i aria-hidden="true">−{inNumbers(removed)}</i>
    </span>
  )
}

/** Under a reply: the files that it changed. Each opens beside the chat as it was then. */
export function TurnFiles({ changed, onOpen }: { changed: TurnChanged; onOpen: ((path: string) => void) | undefined }) {
  const [isOpen, setOpen] = useState(false)
  const { count, files } = changed
  return (
    <div className="turn-files">
      <Button look="quiet" icon="file" aria-expanded={isOpen} onPress={() => { setOpen(!isOpen) }}>
        <span>{count === 1 ? '1 file changed' : `${inNumbers(count)} files changed`}</span>
        <Lines added={changed.added} removed={changed.removed} atLeast={changed.at_least} about={changed.about ?? false} />
        <Icon name="chevron" size={14} color="mut" />
      </Button>
      {isOpen && (
        <>
          <LongList label="Changed files" rows={files} keyOf={({ path }) => path} first={12}>
            {(shown) => <ul aria-label="Changed files">
            {shown.map(({ path, how, lines, about }) => {
              const at = path.lastIndexOf('/')
              const line = (
                <>
                  <span className="turn-name"><strong><AsNamed>{path.slice(at + 1)}</AsNamed></strong> {at > 0 && <small><AsNamed>{path.slice(0, at)}</AsNamed></small>}</span>
                  {did[how] !== '' && <small>{did[how]}</small>}
                  {lines && <Lines added={lines[0]} removed={lines[1]} about={about ?? false} />}
                </>
              )
              return <li key={path} data-key={path}>{onOpen ? <Button look="quiet" onPress={() => { onOpen(path) }}>{line}</Button> : line}</li>
            })}
            </ul>}
          </LongList>
          {files.length < count && <p>{count - files.length === 1 ? 'One more file isn’t listed here.' : `${inNumbers(count - files.length)} more files aren’t listed here.`}</p>}
          {changed.at_least && <p>The lines of some files weren’t counted.</p>}
          {changed.by_command && <p>Some files changed while a command was running. The count may include changes others made in the same folder.</p>}
          {onOpen && count > 1 && count <= AT_ONCE && (
            <Button look="text" size="small" onPress={() => { for (const { path } of files) onOpen(path) }}>Open all</Button>
          )}
        </>
      )}
    </div>
  )
}
