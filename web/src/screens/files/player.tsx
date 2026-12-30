import { lazy, Suspense, useEffect, useState } from 'react'
import { useGoesAway } from '../../parts/hanging.ts'
import type { AttachmentView } from '../../wire/AttachmentView.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import type { VersionView } from '../../wire/VersionView.ts'
import { useContent } from './content.ts'
import { fileKind, proofVersion } from './kinds.ts'

const PlayView = lazy(() => import('./views.tsx').then(({ PlayView }) => ({ default: PlayView })))

/** A comment and a check name a particular version, even when there is a newer one. */
export function playerFor(file: AttachmentView, issue: IssueView) {
  const kind = fileKind(file.name)
  if (kind !== 'film' && kind !== 'sound') return
  const version = proofVersion(issue.attachments, file)
  return version && <Player key={version.sha} name={file.name} kind={kind} version={version} />
}

interface PlayerProps {
  name: string
  kind: 'film' | 'sound'
  version: VersionView
}

function Player(props: PlayerProps) {
  // A long discussion can have many films. Don't fetch one until it comes into view.
  const [near, setNear] = useState(false)
  const box = useGoesAway<HTMLDivElement>()
  useEffect(() => {
    const at = box.current
    if (!at) return
    const seen = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) {
        seen.disconnect()
        setNear(true)
      }
    })
    seen.observe(at)
    return () => { seen.disconnect() }
  }, [box])
  return <div ref={box} className="file-player">{near && <Playing {...props} />}</div>
}

function Playing({ name, kind, version }: PlayerProps) {
  const content = useContent(name, version)
  const [odd, setOdd] = useState(false)
  if (content.state === 'fetching') return <span role="status">Fetching it…</span>
  if (content.state === 'refused') return <span>{content.why}</span>
  if (content.state !== 'here' || odd) return <span>This {kind} {odd ? 'can’t be played here' : 'is too big to play here'}. Choose the file name for other ways to open it.</span>
  return (
    <Suspense fallback={<span role="status">Opening it…</span>}>
      <PlayView name={name} kind={kind} blob={content.blob} onKnown={() => undefined} onOdd={() => { setOdd(true) }} />
    </Suspense>
  )
}
