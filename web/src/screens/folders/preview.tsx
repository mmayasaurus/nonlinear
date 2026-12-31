import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { useClock } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { dayAt } from '../../parts/days.ts'
import { Words } from '../../parts/long-words.tsx'
import { Markdown } from '../../parts/markdown.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { useNotNow } from '../../store/hooks.tsx'
import type { DocsRead } from '../../wire/DocsRead.ts'
import { Source } from '../code/changes.tsx'
import '../code/code.css'
import { fileKind, plainSize } from '../files/kinds.ts'
import { PictureView, PlayView, TextView } from '../files/views.tsx'
import '../files/files.css'
import { useSending } from '../panes/sending.tsx'
import { Refused } from '../said/refused.tsx'
import { Grid } from './grid.tsx'
import { Answers } from '../docs/panel.tsx'
import { AskToShow } from './keys-file.tsx'
import { propertiesOf } from './words.ts'

const Pdf = lazy(() => import('../files/pdf.tsx'))
interface Props {
  name: string
  answer: DocsRead | undefined
  hrefOf: (path: string) => string
  reveal: () => Promise<DocsRead>
  onClose: () => void
}

export function Preview({ answer, name, hrefOf, reveal, onClose }: Props) {
  if (answer === 'protected') return <Protected {...{ name, reveal, onClose }} />
  if (typeof answer !== 'object' || !('file' in answer)) return <p className="docs-waits" aria-busy="true">Opening file…</p>
  const { kind, text, media, links, size, stamp } = answer.file
  if (kind === 'note' && text !== null) return <Note name={name.replace(/\.(md|markdown)$/i, '') || name} {...{ text, links, hrefOf }} />
  return (
    <section className="file-frame" aria-label={name}>
      <div className="file-frame-head"><h2><Words>{name}</Words></h2><span className="file-frame-state">Read only</span></div>
      {media !== null ? <Media key={stamp} {...{ name, media }} /> : text === null ? <NoPreview size={size} /> : kind === 'table' ? <Table name={name} text={text} /> : (
        <div className="file-view"><TextView name={name} text={text} render={(piece) => <span className="code-cell"><Source text={piece} color /></span>} /></div>
      )}
    </section>
  )
}

function Note({ name, text, links, hrefOf }: Pick<Props, 'name' | 'hrefOf'> & { text: string; links: [string, string][] }) {
  const day = useClock(dayAt)
  const { above, properties } = useMemo(() => propertiesOf(text, day), [text, day])
  const targets = new Map(links)
  return (
    <article className="docs-page" aria-label={name}>
      <Scroller label={name} className="docs-page-scroll">
        <div className="docs-page-inside">
          <h2 className="docs-name"><Words>{name}</Words></h2>
          {properties.length > 0 && (
            <dl className="docs-properties" aria-label="Properties">
              {properties.map((one, i) => <div key={i}><dt><Words>{one.name}</Words></dt><dd><Words>{one.value}</Words></dd></div>)}
            </dl>
          )}
          <Markdown text={text.split('\n').slice(above).join('\n')} pages={(title) => {
            const path = targets.get(title)
            return path && hrefOf(path)
          }} />
        </div>
      </Scroller>
    </article>
  )
}

function Protected({ name, reveal, onClose }: Pick<Props, 'name' | 'reveal' | 'onClose'>) {
  const off = useNotNow()
  // This component unmounts on navigation. The words never go to a field, a draft or a cache.
  const [text, show] = useState<string>()
  const { send, stateOf } = useSending()
  const { problem, isSending } = stateOf('show')
  const close = useRef<HTMLButtonElement>(null)
  const onShow = () => {
    send('show', () => reveal().then((result) => {
      if (typeof result !== 'object' || !('file' in result) || result.file.text === null) throw new Error('The file changed. Open it again.')
      show(result.file.text)
    }))
  }
  // "Show file anyway" had the focus and is gone. Only once the page is drawn is there a next button.
  useEffect(() => {
    if (text !== undefined && (!document.activeElement || document.activeElement === document.body)) close.current?.focus()
  }, [text])
  return (
    <div className="keys-file">
      <Scroller label={name} className="folder-scroll">
        <section className="folder-column" aria-label={name}>
          <h2 className="keys-title"><Icon name="key" size={22} /><Words>{name}</Words></h2>
          {text === undefined ? (
            <AskToShow name={name}>
              <Answers sending={isSending ? 'show' : undefined} answers={[
                { id: 'show', name: 'Show file anyway', off, onPress: onShow },
                { id: 'closed', name: 'Keep closed', onPress: onClose },
              ]} />
            </AskToShow>
          ) : (
            <>
              <div className="keys-acts"><Button ref={close} onPress={onClose}>Close file</Button></div>
              <div className="keys-text"><TextView {...{ text, name }} /></div>
            </>
          )}
          {problem && <Refused what="Couldn’t show the file.">{problem}</Refused>}
        </section>
      </Scroller>
    </div>
  )
}

function NoPreview({ size }: { size: number }) {
  return (
    <div className="file-instead">
      <Empty icon="file" title="No preview available">
        {plainSize(size)}. Open this file in another app or show it in Finder.
      </Empty>
    </div>
  )
}

function Media({ name, media }: { name: string; media: string }) {
  const blob = useMemo(() => new Blob([Uint8Array.from(atob(media), (c) => c.charCodeAt(0))]), [media])
  const [odd, failed] = useState(false)
  const onOdd = () => { failed(true) }
  const kind = fileKind(name)
  if (odd) return <NoPreview size={blob.size} />
  if (kind === 'pdf') return <Suspense fallback={<p className="docs-waits">Opening PDF…</p>}><Pdf {...{ blob, name }} onFailure={onOdd} /></Suspense>
  const props = { name, blob, onKnown: () => undefined, onOdd }
  return <div className="file-view">{kind === 'film' || kind === 'sound' ? <PlayView {...props} kind={kind} /> : <PictureView {...props} isReal={false} />}</div>
}

// Quoted fields can include a separator, a line break or a doubled quote. If the rows don't
// agree, show the original text so that no column quietly disappears.
function tableOf(text: string, separator: string) {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  const source = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n')
  for (let i = 0; i < source.length; i++) {
    const char = source.charAt(i)
    if (char === '"' && quoted && source[i + 1] === '"') {
      field += '"'
      i++
    } else if (char === '"' && (quoted || field === '')) quoted = !quoted
    else if (!quoted && (char === separator || char === '\n')) {
      row.push(field)
      if (row.length > 200 || rows.length > 50_000) return
      field = ''
      if (char === '\n') {
        rows.push(row)
        row = []
      }
    } else field += char
  }
  if (quoted) return
  if (row.length || field || !source.endsWith('\n')) rows.push([...row, field])
  const heading = rows.shift()
  if (!heading || rows.some((cells) => cells.length !== heading.length)) return
  return { heading, rows }
}

function Table({ name, text }: { name: string; text: string }) {
  const table = useMemo(() => tableOf(text, /\.tsv$/i.test(name) ? '\t' : ','), [text, name])
  if (!table) return <div className="file-view"><TextView {...{ name, text }} /></div>
  return <Grid name={name} {...table} off="Read only" changes={[]} onChanges={() => undefined} />
}
