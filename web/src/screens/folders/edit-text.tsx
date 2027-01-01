import { useMemo, useRef, useState } from 'react'
import { useClock } from '../../parts/ago.tsx'
import { dayAt } from '../../parts/days.ts'
import type { PageHref } from '../../parts/markdown.tsx'
import { Properties } from '../docs/properties.tsx'
import { propertiesOf } from './words.ts'
import { canWriteHere, PageText } from '../../parts/page/page-text.tsx'
import { useGo } from '../shell/router.tsx'
import { CodeField } from './code-field.tsx'
import { tableOf } from './delimited.ts'
import { Grid } from './grid.tsx'
import type { CellChange } from './made-of.ts'
import './folders.css'

interface Props {
  name: string
  file: string
  text: string
  onText: (text: string, held?: string) => void
  plain: boolean
  pages?: PageHref | undefined
}

const nothing = () => undefined

/** A change of file or base version gets a fresh editor. A draft may already be there. */
export function EditText({ name, file, text, onText, plain, pages }: Props) {
  const field = useRef<HTMLTextAreaElement>(null)
  const table = useMemo(() => tableOf(name, file), [name, file])
  const [last, remember] = useState<{ text: string; changes: readonly CellChange[] }>()
  const [page] = useState(() => /\.(md|markdown)$/i.test(name) && canWriteHere(text))
  if (!plain && page) return <NoteBody {...{ text, name, onText, pages }} />
  if (!plain && table) {
    const changes = last?.text === text ? last.changes : table.recover(text)
    if (changes) return (
      <Grid name={name} heading={table.heading} rows={table.rows} changes={changes} onChanges={(changes) => {
        const written = table.write(changes)
        remember({ text: written, changes })
        onText(written)
      }} />
    )
  }
  return <CodeField name={name} file={file} text={text} onText={onText} fieldRef={field} />
}

function NoteBody({ text, name, onText, pages }: Pick<Props, 'text' | 'name' | 'onText' | 'pages'>) {
  const go = useGo()
  const held = useRef<string | undefined>(undefined)
  const day = useClock(dayAt)
  const { properties, above } = useMemo(() => propertiesOf(text, day), [text, day])
  const body = above === 0 ? text : text.split('\n').slice(above).join('\n')
  const prefix = text.slice(0, text.length - body.length)
  return (
    <div className="file-markdown">
      <Properties properties={properties} />
      <PageText name={name} text={body} pages={pages}
        onText={(next) => { onText(prefix + (prefix && !prefix.endsWith('\n') && next ? '\n' : '') + next, held.current) }}
        writes={{ onCome: nothing, onLeave: nothing, onHold: (shown) => {
          // A disk refresh waits at the cursor. Merge the next letters
          // against what the writer actually saw there.
          held.current = shown === undefined ? undefined : prefix + shown
        }, onGo: go.to }} />
    </div>
  )
}
