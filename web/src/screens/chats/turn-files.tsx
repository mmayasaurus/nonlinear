import { useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button } from '../../parts/button.tsx'
import { LongList } from '../../parts/long-list.tsx'
import { inNumbers } from '../../parts/number.ts'
import type { TurnChanged } from '../../wire/TurnChanged.ts'
import type { TurnFile } from '../../wire/TurnFile.ts'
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
export function TurnFiles({ changed, onOpen, onMore }: {
  changed: TurnChanged
  onOpen: ((...paths: readonly string[]) => void) | undefined
  onMore: ((from: number) => Promise<TurnFile[]>) | undefined
}) {
  const [isOpen, setOpen] = useState(false)
  const { count } = changed
  const [later, setLater] = useState<TurnFile[]>([])
  const [asks, setAsks] = useState<{ isLoading: boolean; problem?: string; ended?: boolean }>({ isLoading: false })
  const files = later.length ? [...changed.files, ...later] : changed.files
  const more = () => {
    if (asks.isLoading || !onMore) return
    setAsks({ isLoading: true })
    onMore(files.length).then((next) => {
      if (next.length === 0) {
        setAsks({ isLoading: false, ended: true, problem: 'No more file names were saved for this reply.' })
        return
      }
      setLater([...later, ...next])
      setAsks({ isLoading: false })
    }, (why: unknown) => { setAsks({ isLoading: false, problem: why instanceof Error ? why.message : String(why) }) })
  }
  return (
    <div className="turn-files">
      <Button look="quiet" icon="file" aria-expanded={isOpen} onPress={() => { setOpen(!isOpen) }}>
        <span>{count === 1 ? '1 file changed' : `${inNumbers(count)} files changed`}</span>
        <Lines added={changed.added} removed={changed.removed} atLeast={changed.at_least} about={changed.about ?? false} />
        <Icon name="chevron" size={14} color="mut" />
      </Button>
      {isOpen && (
        <>
          <LongList label="Changed files" rows={files} keyOf={({ path }) => path} first={12}
            {...(onMore && !asks.ended && files.length < count && { total: count, onMore: more })} isLoading={asks.isLoading} problem={asks.problem}>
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
          {changed.at_least && <p>The lines of some files weren’t counted.</p>}
          {changed.by_command && <p>Some files changed while a command was running. The count may include changes others made in the same folder.</p>}
          {onOpen && count > 1 && count <= AT_ONCE && (
            <Button look="text" size="small" onPress={() => { onOpen(...files.map(({ path }) => path)) }}>Open all</Button>
          )}
        </>
      )}
    </div>
  )
}
