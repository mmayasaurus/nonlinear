import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import {
  AnnotationMode, AnnotationType, getDocument, GlobalWorkerOptions, InvalidPDFException, OutputScale, PasswordException, TextLayer, VerbosityLevel,
  type PageViewport, type PDFDocumentLoadingTask, type PDFDocumentProxy, type PDFPageProxy, type RenderTask,
} from 'pdfjs-dist/legacy/build/pdf.mjs'
import worker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { Tooltip, TooltipTrigger } from 'react-aria-components/Tooltip'
import { Button } from '../../parts/button.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { Leads, webAddress } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { MOST } from './kinds.ts'
import { CANVAS_AREA, CANVAS_SIDE, GAP, pagePlaces, pageRatio, pagesNear } from './pdf-pages.ts'
import './pdf.css'

GlobalWorkerOptions.workerSrc = worker
const assets = import.meta.env.DEV ? '/node_modules/pdfjs-dist/' : '/assets/pdf/'

interface PdfProps {
  firstPage?: number | undefined
  name: string
  blob: Blob
  onFailure: (why: 'empty' | 'locked' | 'damaged' | 'odd') => void
}

interface Paper {
  pdf: PDFDocumentProxy
  ratio: number
}

export default function Pdf({ name, blob, firstPage, onFailure }: PdfProps) {
  const [paper, setPaper] = useState<Paper & { source: Blob }>()
  const failed = useEffectEvent(onFailure)
  useEffect(() => {
    const until = new AbortController()
    let task: PDFDocumentLoadingTask | undefined
    let reader: FileReader | undefined = new FileReader()
    reader.onerror = () => {
      reader = undefined
      if (!until.signal.aborted) failed('odd')
    }
    const open = async (result: FileReader['result'] | undefined) => {
      until.signal.throwIfAborted()
      if (!(result instanceof ArrayBuffer) || !result.byteLength) {
        failed('empty')
        return
      }
      // Only the bytes go in. No document address, viewer, scripts or interactive forms.
      task = getDocument({
        data: new Uint8Array(result), enableXfa: false, useSystemFonts: true, useWorkerFetch: true,
        cMapUrl: assets + 'cmaps/', iccUrl: assets + 'iccs/', wasmUrl: assets + 'wasm/', standardFontDataUrl: assets + 'standard_fonts/',
        // Some pictures are unpacked before resizing. Don't ask for a single
        // RGBA buffer bigger than the largest attachment the server accepts.
        maxImageSize: MOST / 4,
        canvasMaxAreaInBytes: 4 * CANVAS_AREA,
        verbosity: VerbosityLevel.ERRORS,
      })
      const pdf = await task.promise
      until.signal.throwIfAborted()
      if (!pdf.numPages) {
        failed('empty')
        return
      }
      if (!Number.isSafeInteger(pdf.numPages) || pdf.numPages < 0) {
        failed('damaged')
        return
      }
      const first = await pdf.getPage(1)
      until.signal.throwIfAborted()
      const ratio = pageRatio(first.getViewport({ scale: 1 }))
      if (ratio === undefined) failed('odd')
      else setPaper({ pdf, ratio, source: blob })
    }
    reader.onload = () => {
      const result = reader?.result
      reader = undefined
      open(result).catch((why: unknown) => {
        if (!until.signal.aborted) failed(why instanceof PasswordException ? 'locked' : why instanceof InvalidPDFException ? 'damaged' : 'odd')
      })
    }
    reader.readAsArrayBuffer(blob)
    return () => {
      until.abort()
      reader?.abort()
      setPaper(undefined)
      // This also stops the worker if it was still opening a large file.
      task?.destroy().catch(() => undefined)
    }
  }, [blob])
  return paper?.source === blob
    ? <Pages key={`${paper.pdf.loadingTask.docId}.${String(firstPage)}`} firstPage={firstPage} pdf={paper.pdf} ratio={paper.ratio} name={name} onFailure={onFailure} />
    : <p role="status">Opening the PDF…</p>
}

function Pages({ pdf, ratio, name, firstPage = 1, onFailure }: Paper & Omit<PdfProps, 'blob'>) {
  const box = useGoesAway<HTMLDivElement>()
  const [room, setRoom] = useState({ width: 0, height: 0 })
  const [zoom, setZoom] = useState(100)
  const [top, setTop] = useState(0)
  const [offset, setOffset] = useState(0)
  const [ratios, setRatios] = useState(() => new Map<number, number>())
  const measured = useCallback((number: number, actual: number) => {
    if (actual !== ratio) setRatios((before) => before.get(number - 1) === actual ? before : new Map(before).set(number - 1, actual))
  }, [ratio])
  useLayoutEffect(() => {
    const at = box.current
    if (!at) return
    const sizes = new ResizeObserver(() => { setRoom({ width: at.clientWidth, height: at.clientHeight }) })
    sizes.observe(at)
    return () => { sizes.disconnect() }
  }, [box])

  const width = Math.max(1, Math.round((room.width - 2 * GAP) * zoom / 100))
  const places = useMemo(() => pagePlaces(pdf.numPages, ratio, width, room.height, ratios), [pdf, ratio, width, room.height, ratios])
  const { first, current, near } = pagesNear(places, top, room.height)
  // Keep the same line at the top when the window changes width, or a page above
  // turns out to have another shape.
  const anchor = useRef({ index: Math.max(0, Math.min(firstPage, pdf.numPages) - 1), fraction: 0 })
  const last = useRef(0)
  useLayoutEffect(() => {
    const at = box.current
    const { index, fraction } = anchor.current
    if (!at || !room.height) return
    const page = places.page(index)
    const y = Math.min(page.top - GAP + fraction * page.step, Math.max(0, places.height - room.height))
    const start = places.offsetFor(y)
    at.scrollTo({ top: y - start, behavior: 'instant' })
    last.current = at.scrollTop
    setOffset(start)
    setTop(at.scrollTop + start)
  }, [box, places, room.height])

  return (
    <>
      <div className="file-about">
        <span role="status">Page {current} of {pdf.numPages}</span>
        <div className="pdf-zoom">
          <Button size="small" again label="Zoom out" off={zoom === 25 ? 'Minimum zoom' : undefined} onPress={() => { setZoom(zoom - 25) }}>−</Button>
          <span role="status">{zoom}%</span>
          <Button size="small" again label="Zoom in" off={zoom === 400 ? 'Maximum zoom' : undefined} onPress={() => { setZoom(zoom + 25) }}>+</Button>
        </div>
      </div>
      <div className="file-view">
        <div className="pdf-pages" role="group" aria-label={name} tabIndex={0} ref={box} data-place="file-pdf"
          onScroll={({ currentTarget: at }) => {
            // A jump with the thumb crosses the whole document. A key or wheel
            // still moves by the same number of pixels as in a short document.
            const end = Math.max(0, places.track - room.height)
            const scrollTop = Math.max(0, Math.min(at.scrollTop, end))
            const jump = Math.abs(scrollTop - last.current) > room.height || scrollTop === 0 || scrollTop === end
            let start = jump && end > 0 ? Math.round((places.height - places.track) * scrollTop / end) : offset
            const y = scrollTop + start
            if (places.height > places.track && (scrollTop < room.height || end - scrollTop < room.height)) {
              start = places.offsetFor(y)
              if (y - start !== scrollTop) at.scrollTop = y - start
            }
            last.current = at.scrollTop
            if (start !== offset) setOffset(start)
            const next = pagesNear(places, y, room.height)
            const index = next.first
            const page = places.page(index)
            anchor.current = { index, fraction: (y + GAP - page.top) / page.step }
            // While the same pages stay in view the browser can do all the scrolling.
            if (start !== offset || index !== first || next.current !== current || next.near.length !== near.length) setTop(y)
          }}
        >
          {room.width > 0 && (
            <div style={{ width: width + 2 * GAP, height: places.track }}>
              {near.map((page) => (
                <Sheet key={`${String(page.number)}-${String(width)}`} {...page} top={page.top - offset} box={box} pdf={pdf} width={width} measured={measured} onFailure={onFailure} />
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
      const ratio = pageRatio(size, width)
      if (ratio === undefined) {
        onFailure('odd')
        return
      }
      measured(number, ratio)
      const viewport = one.getViewport({ scale: width / size.width })
      const pixels = new OutputScale()
      // A large zoom on a Retina screen can exceed WebKit's canvas area.
      pixels.limitCanvas(width, viewport.height, CANVAS_AREA, CANVAS_SIDE)
      surface.width = Math.max(1, Math.floor(width * pixels.sx))
      surface.height = Math.max(1, Math.floor(viewport.height * pixels.sy))
      const transform = [surface.width / viewport.width, 0, 0, surface.height / viewport.height, 0, 0]
      paint = one.render({ canvas: surface, viewport, transform, annotationMode: AnnotationMode.ENABLE })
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
        <div className="pdf-link" key={i} style={style}>
          <TooltipTrigger delay={250} closeDelay={0}>
            <Leads href={href} label={href} className="pdf-target">{null}</Leads>
            <Tooltip className="off-why pdf-address" placement="top" offset={7}><Words>{href}</Words></Tooltip>
          </TooltipTrigger>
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
  const links = []
  for (const { annotationType, rect, url } of annotations) {
    if (annotationType !== AnnotationType.LINK || !url) continue
    const address = webAddress(url)
    if (!address) continue
    // PDF.js gives a missing rectangle four zeroes. Do not leave an invisible Tab stop.
    const [a, b, c, d] = rect
    if (a === undefined || b === undefined || c === undefined || d === undefined) continue
    const [x, y] = viewport.convertToViewportPoint(a, b) as [number, number]
    const [endX, endY] = viewport.convertToViewportPoint(c, d) as [number, number]
    if (![x, y, endX, endY].every(Number.isFinite)) continue
    const left = Math.max(0, Math.min(x, endX))
    const top = Math.max(0, Math.min(y, endY))
    const width = Math.min(viewport.width, Math.max(x, endX)) - left
    const height = Math.min(viewport.height, Math.max(y, endY)) - top
    if (width <= 0 || height <= 0) continue
    links.push({ href: address.href, style: { left, top, width, height } })
    // A page can repeat the same annotation thousands of times.
    if (links.length === 256) break
  }
  return links
}
