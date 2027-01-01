import { useCallback, useMemo, type ReactNode, type KeyboardEvent } from 'react'
import { ProgressBar } from 'react-aria-components/ProgressBar'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import type { FindPlace } from '../../wire/FindPlace.ts'
import { passageOf, useMarkResult } from '../find/passage.ts'
import { WhileHere } from '../../parts/while-here.tsx'
import type { IconName } from '../../icons/icons.ts'
import { isArchive, opensOnMac, pieces, playsFor, textParts, typed } from './kinds.ts'

/** Puts a file into what shows it, from memory. When that goes, the memory is given back: a
    film can have 200 MB. */
function useSource(blob: Blob, name: string) {
  return useCallback((at: HTMLImageElement | HTMLMediaElement | null) => {
    if (!at) return
    const address = URL.createObjectURL(typed(blob, name))
    at.src = address
    return () => {
      at.removeAttribute('src')
      // Without this WebKit keeps what it has already read of a film.
      if (at instanceof HTMLMediaElement) at.load()
      URL.revokeObjectURL(address)
    }
  }, [blob, name])
}

interface ShownProps {
  blob: Blob
  name: string
  /** What is known about it now: "1120 × 700", "14 seconds, 1280 × 800". */
  onKnown: (about: string) => void
  /** The web view can't do it. */
  onOdd: () => void
}

const measures = (width: number, height: number) => `${String(width)} × ${String(height)}`

/** A picture, as large as there is room, or in its real size. */
export function PictureView({ blob, name, isReal, onKnown, onOdd }: ShownProps & { isReal: boolean }) {
  const source = useSource(blob, name)
  return (
    <div className="picture" data-real={isReal || undefined} {...(isReal && { tabIndex: 0, role: 'group', 'aria-label': name })}>
      <img
        ref={source}
        alt={name}
        onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => { onKnown(measures(naturalWidth, naturalHeight)) }}
        onError={onOdd}
      />
    </div>
  )
}

/** A film or a sound, with the controls that the web view brings. It never begins by itself. */
export function PlayView({ blob, name, kind, onKnown, onOdd }: ShownProps & { kind: 'film' | 'sound' }) {
  const source = useSource(blob, name)
  const known = (at: HTMLMediaElement) => {
    const size = at instanceof HTMLVideoElement && at.videoWidth > 0 ? measures(at.videoWidth, at.videoHeight) : undefined
    // Sound in the coat of a film, or a film of which only the sound is known here.
    if (kind === 'film' && size === undefined) onOdd()
    else onKnown([playsFor(at.duration), size].filter(Boolean).join(', '))
  }
  const all = {
    ref: source,
    controls: true,
    // It is in memory already, and without this WebKit shows no first picture of a film.
    preload: 'auto',
    'aria-label': name,
    onLoadedMetadata: ({ currentTarget }: { currentTarget: HTMLMediaElement }) => { known(currentTarget) },
    onError: onOdd,
    // Tab gets to the player, and then WebKit's own controls take no key. So Space plays and
    // stops, as it does in every player on a Mac.
    onKeyDown: (event: KeyboardEvent<HTMLMediaElement>) => {
      if (event.key !== ' ' || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return
      event.preventDefault()
      const player = event.currentTarget
      if (player.paused) player.play().catch((error: unknown) => {
        // It was stopped before it was ready. That says nothing about the file.
        if (!(error instanceof DOMException && error.name === 'AbortError')) onOdd()
      })
      else player.pause()
    },
  } as const
  return <div ref={useGoesAway<HTMLDivElement>()} className="play" data-kind={kind}>{kind === 'film' ? <video {...all} playsInline /> : <audio {...all} />}</div>
}

/** A text as it is, with the number of each line. Nothing in it is ever run or followed. */
export function TextView({ text, name, render, found }: { text: string; name: string; render?: (text: string) => ReactNode; found?: FindPlace | undefined }) {
  const { parts, isCut } = useMemo(() => textParts(text), [text])
  const line = useMemo(() => found && passageOf(text, found)?.line, [text, found])
  useMarkResult(line === undefined ? undefined : `.text-view [data-line="${String(line)}"]`)
  return (
    <div className="text-view" data-place="file-text" role="group" aria-label={name} tabIndex={0}>
      {isCut && <p className="text-cut">Lines longer than 1,000 characters are truncated here. Open the original file to see them in full.</p>}
      <code>
        {parts.map(({ from, lines }) => (
          // No element for each line: a file can have half a million of them. The new line at the
          // end of a piece is for an empty line before it, which would have no height without.
          <span
            key={from}
            className="text-part"
            data-numbers={lines.map((_, i) => from + i).join('\n')}
            style={{ containIntrinsicBlockSize: `${String(lines.length * 21)}px` }}
          >
            <span>{line !== undefined && line >= from - 1 && line < from - 1 + lines.length
              ? lines.map((one, i) => <span key={i} data-line={from + i - 1}>{one}{'\n'}</span>)
              : pieces(lines).map((piece, i) => <span key={i}>{render ? render(piece) : piece}{'\n'}</span>)}</span>
          </span>
        ))}
      </code>
    </div>
  )
}

/** While it is fetched. */
export function FetchingView({ got, size }: { got: number | null; size: number }) {
  const part = got === null || size === 0 ? undefined : Math.min(100, (got / size) * 100)
  return (
    <div className="file-instead">
      <div className="fetching">
        <p>Fetching it…</p>
        <ProgressBar className="going-bar" aria-label="Fetching it" {...(part === undefined ? { isIndeterminate: true } : { value: part })}>
          {({ percentage }) => <span style={{ width: `${String(percentage ?? 0)}%` }} />}
        </ProgressBar>
      </div>
    </div>
  )
}

export type Why = 'kind' | 'big' | 'odd' | 'refused' | 'locked' | 'empty' | 'damaged' | 'mismatch'

interface InsteadViewProps {
  why: Why
  name: string
  kind: 'picture' | 'film' | 'sound' | 'pdf' | 'other'
  /** How big it is, in words. */
  size: string
  /** What the server said. */
  said?: string | undefined
  onSave: () => void
  onOpen: () => void
  onShowInFinder: () => void
  off: string | undefined
}

export const fileAction = (parent: HTMLElement) => parent.closest('.file-page')?.querySelector<HTMLElement>('.file-instead button')

/** What stands there if the file itself can't. It always says what can be done. */
export function InsteadView({ why, name, kind, size, said, onSave, onOpen, onShowInFinder, off }: InsteadViewProps) {
  const canOpen = opensOnMac(name)
  const thing = { picture: 'picture', film: 'film', sound: 'sound', pdf: 'PDF', other: 'file' }[kind]
  const does = kind === 'film' || kind === 'sound' ? 'played' : 'shown'
  const icon: IconName = kind === 'film' ? 'film' : kind === 'picture' ? 'proof' : 'file'
  const mac = kind === 'film' || kind === 'sound' ? 'The Mac’s own player' : 'The Mac'
  const [title, words] = {
    big: [`This ${thing} is too big to play here`, `This file is ${size}. The playback limit here is 200 MB. ${canOpen ? `${mac} can show it.` : 'Save the file and open it in an app that supports this format.'}`],
    odd: [`This ${thing} can’t be ${does} here`, `This window doesn’t support the file format. ${canOpen ? `${mac} may show it.` : 'Save the file and open it in an app that supports this format.'}`],
    kind: ['No preview for this file type', `Nonlinear previews images, videos, PDFs, text, and audio. ${isArchive(name) ? 'You can’t see inside this archive here.' : 'This file can’t be previewed here.'} Save it or view it in Finder.`],
    locked: ['This PDF needs a password', 'Open a copy and enter the password there.'],
    empty: ['This PDF has no pages', 'Ask for another copy and add it as a new version.'],
    damaged: ['This PDF looks damaged', 'Try opening a copy on your Mac, or ask for another one.'],
    mismatch: [`${name} is damaged`, 'The contents no longer match the original. A copy may be incomplete or unsafe to open. The next backup will look for a good copy.'],
    refused: ['Couldn’t load this file', said ?? ''],
  }[why]
  return (
    <WhileHere key={why} className="file-instead" returnTo={fileAction}>
      <Empty
        icon={icon}
        title={title ?? ''}
        actions={canOpen && why !== 'refused' && why !== 'mismatch' ? <Button look="primary" off={off} onPress={onOpen}>Open it</Button> : (
          <>
            <Button off={off} onPress={onSave}>{why === 'mismatch' ? 'Save as it is…' : 'Save as…'}</Button>
            <Button off={off} onPress={onShowInFinder}>Show in Finder</Button>
          </>
        )}
      >
        {words}
      </Empty>
    </WhileHere>
  )
}
