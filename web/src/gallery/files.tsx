import { use, useEffect, useState, type ReactNode } from 'react'
import { MenuItem } from '../parts/menu.tsx'
import { DropFiles } from '../screens/files/drop.tsx'
import { FilePage, type FilePageProps } from '../screens/files/file-page.tsx'
import { Files, staysWithNext } from '../screens/files/files.tsx'
import { MOST } from '../screens/files/kinds.ts'
import { ProofInTrash } from '../screens/files/trashed.tsx'
import type { FileContent, Going } from '../screens/usage-and-files.ts'
import type { FileView } from '../wire/FileView.ts'
import { called, ServerAway } from './called.ts'
import film from './film.mp4?inline'

// The files of an issue, with made-up ones. The picture, the sound and the film are real, so
// that the web view has something to do.

const KB = 1024
const MB = 1024 * KB
const MINUTE = 60_000
const HOUR = 60 * MINUTE
const now = Date.now()
const faces: Record<string, string> = { 'agent-b': 'sheep-white', 'agent-c': 'sheep-brown', 'agent-e': 'skein-yellow' }

let next = 1
/** The newest version first: who, how long ago, how big. */
const file = (name: string, ...versions: [author: string, ago: number, size: number][]): FileView => ({
  id: next++, name, outside: false,
  versions: versions.map(([author, ago, size], i) => ({ author_is_person: false, version: versions.length - i, sha: '', size, author, at: now - ago })),
})
const csv = file('claim-test.csv', ['agent-b', 9 * MINUTE, 12 * KB], ['agent-b', 11 * MINUTE, 9 * KB])
const picture = file('who-has-it.png', ['owner', HOUR, 84 * KB], ['owner', 24 * HOUR, 79 * KB])
const movie = file('app-closes-mid-claim.mp4', ['agent-b', 6 * MINUTE, 2.4 * MB])

const goingNow: Going[] = [
  { key: '1', name: 'claims-at-once.csv', size: 38 * KB, state: 'attached' },
  { key: '2', name: 'two-agents.mov', size: 120 * MB, state: 'going', sent: 31 * MB },
  { key: '3', name: 'who-has-it.png', size: 90 * KB, state: 'next', version: 3 },
  { key: '4', name: 'whole-afternoon.mov', size: 620 * MB, state: 'too_big' },
  { key: '5', name: 'notes.txt', size: 2 * KB, state: 'refused', why: 'Nonlinear stopped answering, so this file wasn’t sent.' },
]

function OnAnIssue({ files, going: first, trashed = false, removed = false, off: given }: { files: FileView[]; going: Going[]; trashed?: boolean; removed?: boolean; off?: string }) {
  const off = use(ServerAway) ?? given
  const [going, setGoing] = useState(first)
  const [isBack, setBack] = useState(false)
  const attach = (chosen: File[]) => {
    called('onAttach', chosen.map(({ name }) => name).join(', '))
    const isSlow = new URLSearchParams(window.location.search).has('hold')
    const come = chosen.map(({ name, size }): Going => {
      const one = { key: `new ${String(next++)}`, name, size }
      return size > MOST ? { ...one, state: 'too_big' } : isSlow ? { ...one, state: 'next', version: null } : { ...one, state: 'attached' }
    })
    setGoing([...going.filter(staysWithNext), ...come])
  }
  // What waits begins to go, and after that all of it is there. The tests say when.
  useEffect(() => {
    const go = () => {
      setGoing((had) => {
        const waits = had.some(({ state }) => state === 'next')
        return had.map((one): Going => {
          const { key, name, size, state } = one
          if (waits) return state === 'next' ? { key, name, size, state: 'going', sent: 0 } : one
          return state === 'going' ? { key, name, size, state: 'attached' } : one
        })
      })
    }
    window.addEventListener('gallery-next', go)
    return () => { window.removeEventListener('gallery-next', go) }
  }, [])
  // As the store does it: a file that is stopped keeps its line, so that no other one comes to
  // lie under the pointer. It goes when the next files come.
  const become = (state: 'stopped' | 'next', which: (one: Going) => boolean) => {
    setGoing(going.map((one) => (which(one) ? { key: one.key, name: one.name, size: one.size, ...(state === 'next' ? { state, version: null } : { state }) } : one)))
  }
  const isOnItsWay = ({ state }: Going) => state === 'going' || state === 'next'
  return (
    <DropFiles issue="TST-14" onAttach={attach} off={off}>
      <div className="gallery-issue">
        <h1>Two agents can’t claim the same issue</h1>
        {trashed && (
          <ul>
            {isBack ? <li>A claim is saved even if the app closes mid-way, with its file</li> : (
              <ProofInTrash
                line={{ id: 2, text: 'A claim is saved even if the app closes mid-way', met_at: now - 6 * MINUTE, proof: null, by: 'agent-b', attachment: null, gone_file: { id: 3, removed } }}
                onPutBack={(...given: unknown[]) => { called('onPutBack', given.length); setBack(true) }}
                off={off}
              />
            )}
          </ul>
        )}
        <Files files={files} going={going} fileHref={({ name }) => `#${name}`} onAttach={attach}
          onStop={(key) => { called('onStop', key); become('stopped', (one) => one.key === key) }}
          onStopAll={(...given: unknown[]) => { called('onStopAll', given.length); become('stopped', isOnItsWay) }}
          onTakeAway={(key) => { called('onTakeAway', key); setGoing(going.filter((one) => one.key !== key)) }}
          onAgain={(key) => { called('onAgain', key); become('next', (one) => one.key === key) }}
          off={off}
        />
      </div>
    </DropFiles>
  )
}

function OneFile({ of, ...more }: { of: FileView; content: FileContent } & Partial<FilePageProps>) {
  const off = use(ServerAway)
  const [version, setVersion] = useState(more.version ?? of.versions[0]?.version ?? 1)
  useEffect(() => {
    const go = () => { setVersion(Number(/version-(\d+)/.exec(window.location.hash)?.[1] ?? version)) }
    window.addEventListener('hashchange', go)
    return () => { window.removeEventListener('hashchange', go) }
  }, [version])
  return (
    <FilePage
      issue={{ id: 'TST-14', href: '#TST-14' }}
      project={{ name: 'Project A', href: '#project' }}
      file={of}
      versionHref={(one) => `#version-${String(one)}`}
      proves={[]}
      owner="Owner"
      faceOf={(name) => faces[name]}
      onSave={() => { called('onSave') }}
      onOpen={() => { called('onOpen') }}
      onShowInFinder={() => { called('onShowInFinder') }}
      onAddVersion={({ name }) => { called('onAddVersion', name) }}
      more={<MenuItem icon="trash" onAction={() => { called('In the trash') }}>Put it in the trash</MenuItem>}
      off={off}
      {...more}
      version={version}
    />
  )
}

/** Shows a file once it is there, as the window does after it was fetched. */
function Made({ of, make, ...more }: { of: FileView; make: () => Promise<Blob> } & Partial<FilePageProps>) {
  const [content, setContent] = useState<FileContent>({ state: 'fetching', got: null })
  useEffect(() => {
    let isOver = false
    const come = async () => {
      try {
        const blob = await make()
        if (!isOver) setContent({ state: 'here', blob })
      } catch (error) {
        if (!isOver) setContent({ state: 'refused', why: String(error) })
      }
    }
    come().catch(() => undefined)
    return () => { isOver = true }
  }, [make])
  return <OneFile of={of} content={content} {...more} />
}

const color = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`)

function sketch(): Promise<Blob> {
  const canvas = Object.assign(document.createElement('canvas'), { width: 1120, height: 700 })
  const pen = canvas.getContext('2d')
  if (!pen) return Promise.reject(new Error('There is nothing to draw with.'))
  pen.fillStyle = color('card')
  pen.fillRect(0, 0, 1120, 700)
  pen.lineWidth = 5
  pen.strokeStyle = color('ink')
  pen.strokeRect(124, 124, 870, 276)
  pen.fillStyle = color('ink')
  pen.font = '600 46px sans-serif'
  pen.fillText('TST-14 is taken', 300, 224)
  pen.font = '38px sans-serif'
  pen.fillText('agent-b has it. Pick something else.', 300, 292)
  return new Promise((take, fail) => { canvas.toBlob((blob) => { if (blob) take(blob); else fail(new Error('No picture came.')) }) })
}

/** Half a second of one tone, as a .wav. */
function tone(): Promise<Blob> {
  const rate = 8_000
  const long = rate / 2
  const data = new DataView(new ArrayBuffer(44 + long))
  const word = (at: number, text: string) => { for (let i = 0; i < 4; i++) data.setUint8(at + i, text.charCodeAt(i)) }
  word(0, 'RIFF'); data.setUint32(4, 36 + long, true); word(8, 'WAVE'); word(12, 'fmt ')
  data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, 1, true)
  data.setUint32(24, rate, true); data.setUint32(28, rate, true); data.setUint16(32, 1, true); data.setUint16(34, 8, true)
  word(36, 'data'); data.setUint32(40, long, true)
  for (let i = 0; i < long; i++) data.setUint8(44 + i, 128 + Math.round(40 * Math.sin((i / rate) * 440 * 2 * Math.PI)))
  return Promise.resolve(new Blob([data.buffer]))
}

/** The film comes along with the page, as base64. Only the store asks for anything. */
const fetched = () => {
  const bytes = Uint8Array.from(atob(film.slice(film.indexOf(',') + 1)), (one) => one.charCodeAt(0))
  return Promise.resolve(new Blob([bytes], { type: 'video/mp4' }))
}
const broken = () => Promise.resolve(new Blob(['This is no film.']))

/** One file, and then another one in the same place, as when a link leads from file to file.
    Both are version 1. The tests say when. */
function AfterAnother() {
  const [first] = useState(() => file('stops-after-page-1.mov', ['agent-e', 30 * MINUTE, 46 * MB]))
  const [second] = useState(() => file('who-has-it.png', ['owner', HOUR, 84 * KB]))
  const [isNext, setNext] = useState(false)
  const [drawn, setDrawn] = useState<Blob | null>(null)
  useEffect(() => {
    const go = () => { setNext(true) }
    window.addEventListener('gallery-next', go)
    sketch().then(setDrawn).catch(() => undefined)
    return () => { window.removeEventListener('gallery-next', go) }
  }, [])
  const content: FileContent = !isNext ? { state: 'here', blob: new Blob(['This is no film.']) } : drawn ? { state: 'here', blob: drawn } : { state: 'fetching', got: null }
  return <OneFile of={isNext ? second : first} content={content} />
}

const tries = ['agent,try,issue,answer,who_has_it,ms', ...Array.from({ length: 400 }, (_, i) => `agent-${i % 2 ? 'b' : 'a'},${String(Math.floor(i / 2) + 1)},TST-14,${i % 2 ? 'refused,agent-a,' : 'has it,,'}${String(((i + 1) * 7) % 5 + 3)}`)].join('\n')
// Short lines: axe can't tell about a text that goes on beyond the right edge.
const page = `<!doctype html>
<html lang="en">
<head>
  <title>200 claims at once</title>
  <script>
    document.title = 'It ran'
    window.itRan = true
  </script>
</head>
<body>
  <h1>200 claims at once</h1>
  <p>One agent got it. 199 were told who.</p>
  <img src="nothing" onerror="window.itRan = true">
</body>
</html>
`
const log = Array.from({ length: 2_000 }, (_, i) => `2:${String(41 + Math.floor(i / 120)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')} PM  page 1, row ${String(i * 25 + 1).padStart(6)}  ok`).join('\n')
const proof = { version: 2, line: 1, text: 'The second agent is refused, with the owner’s name' }

/** Texts that WebKit takes long for, with as many letters as are ever fetched. The tests measure it. */
const slow = (piece: string, long: number) => {
  const line = piece.repeat(Math.ceil(long / piece.length)).slice(0, long)
  return `${line}\n`.repeat(Math.ceil(1_000_000 / (long + 1)))
}
const slowText = (text: string) => <OneFile of={file('slow.log', ['agent-b', MINUTE, MB])} content={{ state: 'text', text, whole: true, lines: null }} />

/** By the names of the drawings. Those with others have no drawing. */
export const fileStates: Record<string, ReactNode> = {
  Files: <OnAnIssue files={[csv, movie, picture]} going={[]} />,
  FilesNone: <OnAnIssue files={[]} going={[]} />,
  FilesOff: <OnAnIssue files={[csv, { ...file('old-board.zip', ['agent-c', 4 * 24 * HOUR, 3 * MB]), outside: true }]} going={[]} trashed off="Not while Nonlinear doesn’t answer" />,
  FilesSending: <OnAnIssue files={[csv, movie]} going={goingNow} />,
  FileTrashed: <OnAnIssue files={[csv, picture]} going={[]} trashed />,
  FileRemoved: <OnAnIssue files={[csv, picture]} going={[]} trashed removed />,
  FilePicture: <Made of={picture} make={sketch} />,
  FileText: <OneFile of={csv} version={1} content={{ state: 'text', text: tries, whole: true, lines: 401 }} proves={[proof]} />,
  FileHtml: <OneFile of={file('claims-report.html', ['agent-b', 4 * MINUTE, 6 * KB])} content={{ state: 'text', text: page, whole: true, lines: page.split('\n').length - 1 }} />,
  FileLong: <OneFile of={file('import-log.txt', ['agent-e', 4 * MINUTE, 50 * MB])} content={{ state: 'text', text: log, whole: false, lines: null }} />,
  FileSound: <Made of={file('idea-for-the-inbox.wav', ['owner', 24 * HOUR, 0.4 * MB])} make={tone} />,
  FileFilm: <Made of={movie} make={fetched} proves={[{ version: 1, line: 2, text: 'A claim is saved even if the app closes mid-way' }]} />,
  FilmOdd: <Made of={file('stops-after-page-1.mov', ['agent-e', 30 * MINUTE, 46 * MB])} make={broken} />,
  FilmOddWebm: <Made of={file('stops-after-page-1.webm', ['agent-e', 30 * MINUTE, 46 * MB])} make={broken} />,
  FilmBig: <OneFile of={file('whole-morning.mov', ['agent-c', HOUR, 340 * MB])} content={{ state: 'left' }} />,
  FileOther: <OneFile of={{ ...file('old-board.zip', ...Array.from({ length: 8 }, (_, i): [string, number, number] => ['agent-c', (4 + i) * 24 * HOUR, 3 * MB])), outside: true }} content={{ state: 'left' }} />,
  FileAfterFile: <AfterAnother />,
  FilePdf: <OneFile of={file('How claims work.pdf', ['owner', 5 * 24 * HOUR, 310 * KB])} content={{ state: 'left' }} />,
  FileSlowLines: slowText(slow('aअбم1', 2_000)),
  FileSlowOne: slowText('aअбم1'.repeat(200_000)),
  FileSlowShort: slowText('a\n'.repeat(500_000)),
  FileGaps: slowText('\n\na\n\n\nअ\n'.repeat(400) + '\n\n' + 'b'.repeat(999) + '\n\nc\n\n'),
  FileFetching: <OneFile of={file('two-agents.mov', ['agent-b', MINUTE, 120 * MB])} content={{ state: 'fetching', got: 31 * MB }} />,
  FileRefused: <OneFile of={picture} content={{ state: 'refused', why: 'Nonlinear isn’t running. Try again later.' }} />,
}
