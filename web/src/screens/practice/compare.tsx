import { useLayoutEffect, useRef } from 'react'
import { FromOutside, priorityName, StatusMark } from '../../icons/marks.tsx'
import { Day, When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Markdown } from '../../parts/markdown.tsx'
import { PageHead } from '../../parts/page-head.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Title } from '../../parts/title.tsx'
import type { IssueView } from '../../wire/IssueView.ts'
import { AsNamed } from '../said/folder-name.tsx'
import { sizeInWords } from '../said/said.ts'
import type { WebLink } from '../../wire/WebLink.ts'
import { general } from './parts.tsx'

export type Mark = { answer: 'Right' | 'Wrong' | null; note: string }

interface CompareProps {
  ids: string[]
  index: number
  go: (to: number) => void
  marks: Record<string, Mark>
  mark: (one: Mark) => void
  issue: IssueView | undefined
  url?: string | null | undefined
  links?: WebLink[] | undefined
  problem?: string | undefined
  off?: string | undefined
}

export function Compare({ ids, index, go, marks, mark, issue, url, links = [], problem, off }: CompareProps) {
  const id = ids[index] ?? ''
  const one = marks[id] ?? { answer: null, note: '' }
  const right = ids.filter((key) => marks[key]?.answer === 'Right').length
  const wrong = ids.filter((key) => marks[key]?.answer === 'Wrong').length
  const heading = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => { heading.current?.focus() }, [id])
  return <div className="prefs practice">
    <PageHead title="Compare 20" behind={{ name: 'General', href: general }} />
    <div className="practice-line practice-nav">
      <h2 tabIndex={-1} ref={heading}>{index + 1} of {ids.length}</h2>
      <span role="status">{right} right · {wrong} wrong · {ids.length - right - wrong} to go</span>
      <Button again isDisabled={index === 0} onPress={() => { go(index - 1) }}>Previous</Button>
      <Button again isDisabled={index + 1 === ids.length} onPress={() => { go(index + 1) }}>Next</Button>
    </div>
    <Scroller key={id} className="practice-scroll" label="Issue and comparison" place={'compare-' + String(index)}>
      <div className="practice-compare">
        <article className="practice-stack">
          <strong><Words>{id}</Words> · Practice</strong>
          {problem && <p role="alert"><Words>{problem}</Words></p>}
          {issue ? <Details issue={issue} links={links} /> : !problem && <p role="status">Looking up the issue…</p>}
        </article>
        <section className="practice-stack">
          <h2>Does <Words>{id}</Words> match Linear?</h2>
          {url ? <>
            <p>Open the issue in Linear and compare the two windows side by side.</p>
            <Button href={url} icon="link">Open in Linear</Button>
          </> : <p>Find this issue in Linear and compare it with this window side by side.</p>}
          <div className="practice-line">
            {(['Right', 'Wrong'] as const).map((answer) => (
              <Button key={answer} aria-pressed={one.answer === answer} look={one.answer === answer ? 'primary' : 'secondary'}
                off={off} onPress={() => { mark({ ...one, answer }) }}>{answer}</Button>
            ))}
          </div>
          <Field label="What looks different?" lines={4} off={off} value={one.note} onChange={(note) => { mark({ ...one, note }) }} />
          <p>Marks and notes belong to this copy. Replacing the practice copy replaces them too.</p>
          {index + 1 < ids.length && <Button look="primary" onPress={() => { go(index + 1) }}>Go to {index + 2} of {ids.length}</Button>}
          <div className="practice-dots" aria-hidden="true">
            {ids.map((key) => <span key={key} data-mark={marks[key]?.answer} data-here={key === id || undefined} />)}
          </div>
          <p>Randomly selected</p>
        </section>
      </div>
    </Scroller>
  </div>
}

function Details({ issue, links }: { issue: IssueView; links: WebLink[] }) {
  return <>
    <h2><Title lines={6}>{issue.title}</Title></h2>
    {issue.outside && <FromOutside />}
    <div className="practice-line">
      <StatusMark kind={issue.status_kind} silent size={16} />
      <AsNamed>{issue.status}</AsNamed>
      {issue.status_outside && <FromOutside />}
      <span>{priorityName(issue.priority)}</span>
      {issue.owners.map((owner) => <AsNamed key={owner}>{owner}</AsNamed>)}
      {issue.labels.map((label, i) => <span key={i}><AsNamed>{label}</AsNamed>{issue.labels_outside[i] && <FromOutside />}</span>)}
      {issue.due_on && <span>Due <Day on={issue.due_on} /></span>}
    </div>
    <Markdown text={issue.description} outside={issue.outside} />
    {links.length > 0 && <h3>Links</h3>}
    {links.map((link) => <div key={link.id}>
      <strong><Title>{link.title}</Title></strong> {link.outside && <FromOutside />}
      <p><AsNamed>{link.url}</AsNamed></p>
    </div>)}
    {issue.attachments.length > 0 && <h3>Files</h3>}
    {issue.attachments.map((file) => <p key={file.id}>
      <AsNamed>{file.name}</AsNamed> {file.versions[0] && sizeInWords(file.versions[0].size)} {file.outside && <FromOutside />}
    </p>)}
    <h3>Comments · {issue.comments.length}</h3>
    {issue.comments.map((comment) => <div key={comment.id}>
      <strong><AsNamed>{comment.author}</AsNamed></strong> <When at={comment.at} /> {comment.outside && <FromOutside />}
      <Markdown text={comment.body} outside={comment.outside} />
    </div>)}
  </>
}
