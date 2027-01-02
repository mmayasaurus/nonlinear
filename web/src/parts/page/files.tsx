import { createContext, use, useEffect, useState, type ReactNode } from 'react'
import type { IconName } from '../../icons/icons.ts'
import { Button } from '../button.tsx'
import { webAddress } from '../link.tsx'
import { Words } from '../long-words.tsx'

// Pictures and files in the text of a page. Both are ordinary Markdown: `![A cup](/file/12)` and
// `[brief.pdf](/file/13)`. A size stands behind a #, which everybody else passes over:
// `/file/12#width=50` is half as wide as the text.

export interface PageFile {
  name: string
  /** Of its newest version. */
  sha: string
  /** "120 KB". */
  size: string
  icon: IconName
  isPicture: boolean
}

/** A file that has just come to the page. */
export interface Landed {
  id: number
  name: string
  isPicture: boolean
}

/** What the window knows of the files of a page, and what it can do with some. */
export interface FilesHere {
  one: (id: number) => PageFile | undefined
  /** Gets a picture and gives back an address that only this window has. */
  load: (id: number) => Promise<string>
  /** The same for one on the internet, because somebody asked to see it. */
  loadFar: (url: string) => Promise<string>
  /** With these, files can be put in. They begin to go to the server at once, and get a key each.
      `data`: from a paste or a drop. Nothing, if there is none in it. */
  attach?: (from: DataTransfer | readonly File[], isPasted?: boolean) => readonly string[] | undefined
  /** Says why none can be put in now, before somebody has chosen one. Without it one can. */
  refuse?: () => void
  /** The keys of those that aren't there yet, and what shows for one. */
  going?: readonly string[]
  show?: (key: string) => ReactNode
  /** Says when one is there. Whoever listens puts it into the text and says so with `true`. */
  onLanded?: (tell: (key: string, file: Landed) => boolean) => () => void
}

export const FilesAround = createContext<FilesHere | undefined>(undefined)

/** The sizes of the menu, in hundredths of the width of the text. */
export const widths = [
  { width: 25, words: 'Small' },
  { width: 50, words: 'Medium' },
  { width: 75, words: 'Large' },
  { width: 100, words: 'Full width' },
] as const

/** The file of a page that an address names. */
export function fileIn(to: string): { id: number; width: number } | undefined {
  const [, id, width] = /^\/file\/([1-9]\d{0,15})(?:#width=(\d{1,3}))?$/.exec(to) ?? []
  if (id === undefined) return undefined
  return { id: Number(id), width: width === undefined ? 100 : Math.min(100, Math.max(10, Number(width))) }
}
export const addressOfFile = (id: number, width = 100) => `/file/${String(id)}${width === 100 ? '' : `#width=${String(width)}`}`

/** A picture that stands on another computer. */
export const farPicture = (to: string) => {
  const url = webAddress(to)
  return url?.protocol === 'https:' ? url.href : undefined
}

export const FAR_HINT = 'The image host can see when you load this picture.'

/** A picture in a text that is read. `children`: what stands there as long as there is none to see. */
export function PagePicture({ to, caption, children }: { to: string; caption: string; children: ReactNode }) {
  const files = use(FilesAround)
  const [far, setFar] = useState<string>()
  const [src, setSrc] = useState<{ sha: string; address: string }>()
  const [problem, setProblem] = useState<string>()
  const [isLoading, setLoading] = useState(false)
  const at = fileIn(to)
  const file = at && files?.one(at.id)
  const id = file?.isPicture ? at?.id : undefined
  const sha = file?.sha
  const load = files?.load
  useEffect(() => {
    if (id === undefined || sha === undefined || !load) return
    let isGone = false
    load(id).then(
      (address) => { if (!isGone) setSrc({ sha, address }) },
      () => { if (!isGone) setProblem('This picture couldn’t be loaded.') },
    )
    return () => { isGone = true }
  }, [id, sha, load])
  const shown = id === undefined ? far : src && src.sha === sha ? src.address : undefined
  if (shown !== undefined) {
    return (
      <span className="page-shot" style={{ width: `${String(at?.width ?? 100)}%` }}>
        <img src={shown} alt={caption || file?.name || 'Picture'} />
        {caption !== '' && <span className="page-caption"><Words>{caption}</Words></span>}
      </span>
    )
  }
  const address = at ? undefined : farPicture(to)
  return (
    <>
      {children}
      {address !== undefined && files && (
        <>
          <Button
            size="small"
            look="quiet"
            isPending={isLoading}
            onPress={() => {
              setLoading(true)
              setProblem(undefined)
              files.loadFar(address).then(setFar, (why: unknown) => {
                setLoading(false)
                setProblem(why instanceof Error ? why.message : String(why))
              })
            }}
          >
            Show it
          </Button>
          <span className="page-shot-says">{FAR_HINT}</span>
        </>
      )}
      {problem !== undefined && <span role="status" className="page-shot-says">{problem}</span>}
    </>
  )
}
