import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import {
  AnnotationMode, AnnotationType, getDocument, GlobalWorkerOptions, InvalidPDFException, OutputScale, PasswordException, TextLayer, VerbosityLevel,
  type PageViewport, type PDFDocumentLoadingTask, type PDFDocumentProxy, type PDFPageProxy, type RenderTask,
} from 'pdfjs-dist/legacy/build/pdf.mjs'
import worker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { Button } from '../../parts/button.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { Leads, webAddress } from '../../parts/link.tsx'
import { GAP, pagePlaces, pagesNear } from './pdf-pages.ts'
import './pdf.css'

GlobalWorkerOptions.workerSrc = worker
const assets = import.meta.env.DEV ? '/node_modules/pdfjs-dist/' : '/assets/pdf/'

interface PdfProps {
  name: string
  blob: Blob
  onFailure: (why: 'empty' | 'locked' | 'damaged' | 'odd') => void
}

interface Paper {
  pdf: PDFDocumentProxy
  ratio: number
}

export default function Pdf({ name, blob, onFailure }: PdfProps) {
  const [paper, setPaper] = useState<Paper>()
  useEffect(() => {
    const until = new AbortController()
    let task: PDFDocumentLoadingTask | undefined
    const reader = new FileReader()
    reader.onerror = () => { onFailure('odd') }
    const open = async () => {
      if (!(reader.result instanceof ArrayBuffer) || !reader.result.byteLength) {
        onFailure('empty')
        return
      }
      // Only the bytes go in. No document address, viewer, scripts or interactive forms.
      task = getDocument({
        data: new Uint8Array(reader.result), enableXfa: false, useSystemFonts: true, useWorkerFetch: true,
        cMapUrl: assets + 'cmaps/', iccUrl: assets + 'iccs/', wasmUrl: assets + 'wasm/', standardFontDataUrl: assets + 'standard_fonts/',
        verbosity: VerbosityLevel.ERRORS,
      })
      const pdf = await task.promise
      until.signal.throwIfAborted()
      if (!pdf.numPages) {
        onFailure('empty')
        return
      }
      const first = await pdf.getPage(1)
      const { width, height } = first.getViewport({ scale: 1 })
      if (!until.signal.aborted) setPaper({ pdf, ratio: height / width })
    }
    reader.onload = () => {
      open().catch((why: unknown) => {
        if (!until.signal.aborted) onFailure(why instanceof PasswordException ? 'locked' : why instanceof InvalidPDFException ? 'damaged' : 'odd')
      })
    }
    reader.readAsArrayBuffer(blob)
    return () => {
      until.abort()
      reader.abort()
      // This also stops the worker if it was still opening a large file.
      task?.destroy().catch(() => undefined)
    }
  }, [blob, onFailure])
  return paper ? <Pages {...paper} name={name} onFailure={onFailure} /> : <p role="status">Opening the PDF…</p>
}

function Pages({ pdf, ratio, name, onFailure }: Paper & Omit<PdfProps, 'blob'>) {
  const box = useGoesAway<HTMLDivElement>()
  const [room, setRoom] = useState({ width: 0, height: 0 })
  const [zoom, setZoom] = useState(100)
  const [top, setTop] = useState(0)
  const [ratios, setRatios] = useState(() => Array.from({ length: pdf.numPages }, () => ratio))
  const measured = useCallback((number: number, actual: number) => {
    setRatios((before) => before[number - 1] === actual ? before : before.with(number - 1, actual))
  }, [])
  useLayoutEffect(() => {
    const at = box.current
    if (!at) return
    const sizes = new ResizeObserver(() => { setRoom({ width: at.clientWidth, height: at.clientHeight }) })
    sizes.observe(at)
    return () => { sizes.disconnect() }
  }, [box])

  const width = Math.max(1, Math.round((room.width - 2 * GAP) * zoom / 100))
  const places = useMemo(() => pagePlaces(ratios, width), [ratios, width])
  const { first, current, near } = pagesNear(places, top, room.height)
  // Keep the same line at the top when the window changes width, or a page above
  // turns out to have another shape.
  const anchor = useRef({ index: 0, fraction: 0 })
  useLayoutEffect(() => {
    const at = box.current
    const { index, fraction } = anchor.current
    const page = places.pages[index]
    if (!at || !page) return
    at.scrollTo({ top: page.top - GAP + fraction * (page.height + GAP), behavior: 'instant' })
    setTop(at.scrollTop)
  }, [box, places, room.height])

  return (
    <>
      <div className="file-about">
        <span role="status">Page {current} of {pdf.numPages}</span>
        <div className="pdf-zoom">
          <Button size="small" again label="Smaller" off={zoom === 25 ? 'At the smallest size' : undefined} onPress={() => { setZoom(zoom - 25) }}>−</Button>
          <span>{zoom}%</span>
          <Button size="small" again label="Bigger" off={zoom === 400 ? 'At the biggest size' : undefined} onPress={() => { setZoom(zoom + 25) }}>+</Button>
        </div>
      </div>
      <div className="file-view">
        <div className="pdf-pages" role="group" aria-label={name} tabIndex={0} ref={box} data-place="file-pdf"
          onScroll={({ currentTarget: { scrollTop } }) => {
            const next = pagesNear(places, scrollTop, room.height)
            const index = next.first
            const page = places.pages[index]
            if (page) anchor.current = { index, fraction: (scrollTop + GAP - page.top) / (page.height + GAP) }
            // While the same pages stay in view the browser can do all the scrolling.
            if (index !== first || next.current !== current || next.near.length !== near.length) setTop(scrollTop)
          }}
        >
          {room.width > 0 && (
            <div style={{ width: width + 2 * GAP, height: places.height }}>
              {near.map((page) => (
                <Sheet key={`${String(page.number)}-${String(width)}`} {...page} box={box} pdf={pdf} width={width} measured={measured} onFailure={onFailure} />
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  )
}

interface SheetProps extends Pick<PdfProps, 'onFailure'> {
  pdf: PDFDocumentProxy
  number: number
  top: number
  height: number
  box: RefObject<HTMLDivElement | null>
  width: number
  measured: (number: number, ratio: number) => void
}

function Sheet({ pdf, number, top, height, box, width, measured, onFailure }: SheetProps) {
  const goes = useGoesAway<HTMLDivElement>(() => box.current)
  const canvas = useRef<HTMLCanvasElement>(null)
  const text = useRef<HTMLDivElement>(null)
  const [links, setLinks] = useState<ReturnType<typeof linksOf>>([])
  useEffect(() => {
    const surface = canvas.current
    const container = text.current
    if (!surface || !container) return
    const until = new AbortController()
    let page: PDFPageProxy | undefined
    let paint: RenderTask | undefined
    let words: TextLayer | undefined
    pdf.getPage(number).then(async (one) => {
      until.signal.throwIfAborted()
      page = one
      const size = one.getViewport({ scale: 1 })
      measured(number, size.height / size.width)
      const viewport = one.getViewport({ scale: width / size.width })
      const pixels = new OutputScale()
      // A large zoom on a Retina screen can exceed WebKit's canvas area.
      pixels.limitCanvas(width, viewport.height, 16_777_216, 16_384)
      surface.width = Math.floor(width * pixels.sx)
      surface.height = Math.floor(viewport.height * pixels.sy)
      paint = one.render({ canvas: surface, viewport, transform: [pixels.sx, 0, 0, pixels.sy, 0, 0], annotationMode: AnnotationMode.ENABLE })
      container.style.setProperty('--total-scale-factor', String(viewport.scale * viewport.userUnit))
      words = new TextLayer({ container, viewport, textContentSource: one.streamTextContent() })
      const [annotations] = await Promise.all([one.getAnnotations() as Promise<Mark[]>, paint.promise, words.render()])
      if (!until.signal.aborted) setLinks(linksOf(annotations, viewport))
    }).catch((why: unknown) => {
      if (!until.signal.aborted) onFailure(why instanceof InvalidPDFException ? 'damaged' : 'odd')
    })
    return () => {
      until.abort()
      paint?.cancel()
      words?.cancel()
      container.replaceChildren()
      surface.width = surface.height = 0
      page?.cleanup()
    }
  }, [pdf, number, width, measured, onFailure])

  return (
    <div ref={goes} className="pdf-page" role="group" aria-label={`Page ${String(number)}`} style={{ left: GAP, top, width, height }}>
      <canvas ref={canvas} aria-hidden="true" />
      <div className="pdf-text" ref={text} />
      {links.map(({ href, style }, i) => (
        <div className="pdf-link" key={i} style={style} title={href}>
          <Leads href={href} label={href} className="pdf-target">{null}</Leads>
        </div>
      ))}
    </div>
  )
}

// Only a web link gets something to press. Nothing supplied by the PDF becomes an href.
interface Mark {
  annotationType: number
  rect: number[]
  url?: string
}

function linksOf(annotations: Mark[], viewport: PageViewport) {
  return annotations.flatMap(({ annotationType, rect, url }) => {
    if (annotationType !== AnnotationType.LINK || !url) return []
    const address = webAddress(url)
    if (!address) return []
    const [a, b, c, d] = rect
    if (a === undefined || b === undefined || c === undefined || d === undefined) return []
    const [x, y] = viewport.convertToViewportPoint(a, b) as [number, number]
    const [endX, endY] = viewport.convertToViewportPoint(c, d) as [number, number]
    return [{ href: address.href, style: { left: Math.min(x, endX), top: Math.min(y, endY), width: Math.abs(endX - x), height: Math.abs(endY - y) } }]
  })
}
