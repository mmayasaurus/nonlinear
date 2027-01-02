import { useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button } from '../../parts/button.tsx'
import { inNumbers } from '../../parts/number.ts'
import type { TurnChanged } from '../../wire/TurnChanged.ts'
import { AsNamed } from '../said/folder-name.tsx'

/** More tabs than this at once would only hide each other. */
const AT_ONCE = 12
const did = { new: 'New', gone: 'Deleted', changed: '', renamed: 'Renamed', unfinished: 'Merge conflict' }

function Lines({ added, removed }: { added: number; removed: number }) {
  return (
    <span className="turn-lines">
      <span className="unseen">{`${inNumbers(added)} lines added, ${inNumbers(removed)} removed`}</span>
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
        <Lines added={changed.added} removed={changed.removed} />
        <Icon name="chevron" size={14} color="mut" />
      </Button>
      {isOpen && (
        <>
          <ul aria-label="Changed files">
            {files.map(({ path, how, lines }) => {
              const at = path.lastIndexOf('/')
              const line = (
                <>
                  <span className="turn-name"><strong><AsNamed>{path.slice(at + 1)}</AsNamed></strong> {at > 0 && <small><AsNamed>{path.slice(0, at)}</AsNamed></small>}</span>
                  {did[how] !== '' && <small>{did[how]}</small>}
                  {lines && <Lines added={lines[0]} removed={lines[1]} />}
                </>
              )
              return <li key={path}>{onOpen ? <Button look="quiet" onPress={() => { onOpen(path) }}>{line}</Button> : line}</li>
            })}
          </ul>
          {count > files.length && <p>Only the first {inNumbers(files.length)} are listed.</p>}
          {changed.by_command && <p>Some of these changed while a command was running. If somebody else worked in the folder at that moment, their changes are counted too.</p>}
          {onOpen && files.length > 1 && files.length <= AT_ONCE && (
            <Button look="text" size="small" onPress={() => { for (const { path } of files) onOpen(path) }}>Open all</Button>
          )}
        </>
      )}
    </div>
  )
}
