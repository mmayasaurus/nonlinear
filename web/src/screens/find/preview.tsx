import { useMemo } from 'react'
import { ProgressBar } from 'react-aria-components/ProgressBar'
import { Icon } from '../../icons/icon.tsx'
import { FromOutside } from '../../icons/marks.tsx'
import { dayInWords, When } from '../../parts/ago.tsx'
import { Button, MayBeOff } from '../../parts/button.tsx'
import { plain } from '../../parts/plain.ts'
import { Found } from '../../parts/found.tsx'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Title } from '../../parts/title.tsx'
import type { FindHit } from '../../wire/FindHit.ts'
import type { Finds } from '../../wire/Finds.ts'
import { stateOf } from '../docs/words.ts'
import { counted } from '../said/said.ts'
import { LongList } from '../../parts/long-list.tsx'
import { progressOf, failures } from './progress.ts'
import { aboutFile, kindOf, nameOf, reasons, titleOf, withPlace, type SearchHit } from './hits.ts'
import { useLook } from './look.ts'
import { passageOf } from './passage.ts'

export function ByWords({ answer, settings }: { answer: Finds; settings: string | undefined }) {
  const progress = answer.progress
  const reading = progress !== null && progress.done < progress.total
  if (!answer.reading_pdfs && !answer.by_words_only && !progress?.remaining && !progress?.failed) return null
  return (
    <div className="search-by">
      <Icon name="away" color="mut" />
      <span role="status">
        {answer.by_words_only && <><strong>By words only.</strong> <Words>{answer.by_words_only}</Words> </>}
        {answer.reading_pdfs && 'Reading PDFs… '}
        {!!progress?.remaining && progressOf(progress)}
        {!!progress?.failed && ` ${failures(progress.failed)}`}
      </span>
      {reading && (
        <ProgressBar className="going-bar" aria-label="Pages read" value={progress.done} maxValue={progress.total}>
          {({ percentage }) => <span style={{ width: `${String(percentage ?? 0)}%` }} />}
        </ProgressBar>
      )}
      {settings && <TextLink href={settings}>Finding settings</TextLink>}
    </div>
  )
}

export function CheckedHere({ match, today }: { match: FindHit; today: string }) {
  const { checked } = match
  if (checked === null) return null
  const state = stateOf(checked, today)
  const words = typeof checked === 'object' && 'due' in checked ? `Due since ${dayInWords(checked.due, today, 'plain')}` : state.says
  return (
    <span className="search-checked" style={{ color: `var(--${state.color})` }}>
      {state.icon && <Icon name={state.icon} size={14} />}{words}
    </span>
  )
}

/** Only the item being read asks for the page or issue behind it. */
export function Preview({ hit, match, project, words, today, onOpen }: {
  hit: SearchHit
  match: FindHit
  project: string | undefined
  words: string
  today: string
  onOpen: () => void
}) {
  const { kind, id, by, outside, at, authors } = hit
  const name = kindOf(kind)
  const page = useLook(kind === 'page' ? { page: { page: Number(id), version: null, section: null } } : undefined, { parts: ['pages'] })
  const issue = useLook(kind === 'issue' || kind === 'comment' ? { view: { id } } : undefined, { issues: [id] })
  const source = page?.answer
  const same = source?.version === match.at.version
  const part = useMemo(() => source && same ? passageOf(source.text, match.at) : undefined, [source, same, match.at])
  const where = match.heading.at(-1)
  const context = part?.text || (kind === 'issue' && hit.place === 'description' ? issue?.answer?.description : undefined)
    || issue?.answer?.comments.find((one) => one.id === hit.comment)?.body
  const fileNameOnly = kind === 'file' && match.heading.length === 0
  const text = fileNameOnly ? '' : kind === 'issue' && ['title', 'id'].includes(hit.place) ? '' : context && context.length <= 3000 ? context : hit.snippet
  const after = source && part ? source.text.slice(part.end, part.end + 500).trimStart().split(/\n\s*\n/)[0] : undefined
  const who = authors.length || kind === 'page' ? authors : [by]
  const action = kind === 'comment' ? 'Open comment' : `Open ${name.toLowerCase()}`
  return (
    <section className="search-preview" aria-label="Preview">
      <div className="search-open">
        {kind === 'page' && <>Docs <Icon name="chevron" size={12} /></>}
        {project && <><Title lines={1}>{project}</Title><Icon name="chevron" size={12} /></>}
        <strong><Title lines={1}>{kind === 'issue' || kind === 'comment' ? id : titleOf(hit)}</Title></strong>
        <Button size="snug" onPress={onOpen}>{action}</Button>
      </div>
      <div className="search-preview-words">
        <h2><Words>{kind === 'file' ? titleOf(hit) : hit.title}</Words></h2>
        <div className="search-explains">
          {outside && <FromOutside />}
          <Words>{who.map(nameOf).join(', ')}</Words>
          {issue?.answer && <Words>{issue.answer.status}</Words>}
          <When at={at} />
          <CheckedHere {...{ match, today }} />
        </div>
        {source && !same && <p role="status">This page has changed since the search.</p>}
        {where && kind !== 'file' && <h3><Words>{where}</Words></h3>}
        {fileNameOnly && <p><Words>{aboutFile(hit)}</Words></p>}
        {text && (
          <blockquote className="search-quote">
            <strong>{reasons[match.why]}</strong>
            <Found words={words}>{text}</Found>
          </blockquote>
        )}
        {after && <p><Words>{after}</Words></p>}
        {hit.reported && <p>An agent relayed this answer. You haven’t confirmed it yet.</p>}
        {issue?.answer && issue.answer.done_means.length > 0 && (
          <>
            <h3>Done means</h3>
            <LongList label="Done means" rows={issue.answer.done_means} active={(line) => line.met_at === null}>
              {(shown) => shown.map((line) => <p key={line.id} data-key={line.id}><Words>{line.text}</Words></p>)}
            </LongList>
          </>
        )}
      </div>
    </section>
  )
}

/** A near miss is never counted or chosen by Enter in the search field. */
export function Closest({ match, words, today, onOpen }: {
  match: FindHit
  words: string
  today: string
  onOpen: (hit: SearchHit) => void
}) {
  const hit = withPlace(match)
  const name = titleOf(hit)
  const tokens = (text: string) => new Set(plain(text).match(/[\p{L}\p{N}]+/gu))
  const seen = tokens(`${name} ${hit.snippet}`)
  const count = [...tokens(words)].filter((word) => seen.has(word)).length
  return (
    <div className="search-closest">
      <h3>Closest by words</h3>
      <MayBeOff className="search-hit" onPress={() => { onOpen(hit) }}>
        <span className="search-words">
          <strong><Found words={words}>{name}</Found></strong>
          {hit.outside && <FromOutside />}
          {hit.kind === 'file' && !match.heading.length
            ? <span className="search-where"><Words>{aboutFile(hit)}</Words></span>
            : hit.snippet && <span className="search-where">“<Found words={words}>{hit.snippet}</Found>”</span>}
          <span className="search-explains">
            {count > 0 && `Only ${counted(count, 'word')} matched`}
            <CheckedHere {...{ match, today }} />
          </span>
        </span>
        <Icon name="chevron" size={14} />
      </MayBeOff>
    </div>
  )
}
