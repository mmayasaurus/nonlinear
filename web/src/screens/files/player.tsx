import { lazy, Suspense, useEffect, useRef, useState } from 'react'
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
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const at = box.current
    if (!at) return
    let visible = false
    let time = 0
    const check = () => {
      const media = at.querySelector<HTMLMediaElement>('video, audio')
      if (!visible && media) {
        if (!media.paused && !media.ended && !media.error) return
        if (media.readyState > 0) time = media.ended ? 0 : media.currentTime
        // Taking away a film above the reader shouldn't move the discussion.
        at.style.minHeight = String(at.offsetHeight) + 'px'
      }
      setNear(visible)
    }
    const resume = ({ target }: Event) => {
      if (!(target instanceof HTMLMediaElement)) return
      at.style.removeProperty('min-height')
      if (time > 0 && time < target.duration) target.currentTime = time
    }
    const seen = new IntersectionObserver((entries) => {
      visible = entries.at(-1)?.isIntersecting ?? false
      check()
    })
    seen.observe(at)
    const until = new AbortController()
    const options = { capture: true, signal: until.signal }
    at.addEventListener('loadedmetadata', resume, options)
    at.addEventListener('pause', check, options)
    at.addEventListener('ended', check, options)
    at.addEventListener('error', check, options)
    return () => {
      until.abort()
      seen.disconnect()
    }
  }, [])
  return <div ref={box} className="file-player">{near && <Playing {...props} />}</div>
}

function Playing({ name, kind, version }: PlayerProps) {
  const content = useContent(name, version)
  const [odd, setOdd] = useState(false)
  if (content.state === 'fetching') return <span role="status">Fetching it…</span>
  // The same place says how it ended, so VoiceOver reads that too.
  if (content.state === 'refused') return <span role="status">{content.why}</span>
  if (content.state !== 'here' || odd) return <span role="status">This {kind} {odd ? 'can’t be played here' : 'is too big to play here'}. Choose the file name for other ways to open it.</span>
  return (
    <Suspense fallback={<span role="status">Opening it…</span>}>
      <PlayView name={name} kind={kind} blob={content.blob} onKnown={() => undefined} onOdd={() => { setOdd(true) }} />
    </Suspense>
  )
}
