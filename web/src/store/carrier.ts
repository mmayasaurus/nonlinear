import type { Call } from '../wire/Call.ts'
import type { ErrorBody } from '../wire/ErrorBody.ts'
import type { Reply } from '../wire/Reply.ts'
import type { Saved } from '../wire/Saved.ts'
import type { JsonValue } from '../wire/serde_json/JsonValue.ts'
import { kindOf } from './calls.ts'
import { words } from './words.ts'

/** The one way to the server and back. Nothing else in the page may use the network, and
    `check` holds that. Whoever makes one keeps the key in it, where nobody can read it. */
export interface Carrier {
  /** Sends a call once. Breaks with `Refused` if the server says no, and with `Lost` if there
      is no answer: then nobody knows whether it was done. */
  call: (call: Call, until: AbortSignal) => Promise<Reply>
  /** Follows what changes after an event. `heard` gets each message, and `null` for a mere
      sign of life. It ends when the server ends it, and breaks as `call` does. */
  changes: (at: number, heard: (said: Reply | null) => void, until: AbortSignal) => Promise<void>
  /** Follows words and states for all open chats in one stream (`/v1/words?chats=1,2`). */
  words?: (chats: readonly number[], heard: (said: Reply | null) => void, until: AbortSignal) => Promise<void>
  folder?: (id: string, n: string, changed: () => void, until: AbortSignal) => Promise<void>
  file: {
    /** Fetches a file. With `first` only so many bytes of it, and then the connection ends: of
        a text of 50 MB the first one is enough to show. */
    fetch: (sha: string, how?: Fetching) => Promise<Fetched>
    /** Sends a file. What comes back names it for `attach`. */
    send: (file: Blob, how?: Sending) => Promise<Saved>
  }
}

export interface Fetching extends Sending {
  first?: number
}

export interface Fetched {
  blob: Blob
  /** Whether that is all of the file. */
  isWhole: boolean
  /** How big the file is, in bytes. If the server didn't say, as much as came. */
  size: number
}

export interface Sending {
  /** How much of it is there, from 0 to 1. */
  onProgress?: (part: number) => void
  until?: AbortSignal
}

/** The server said no. `message` is its own sentence, for whoever reads the screen. */
export class Refused extends Error {
  override name = 'Refused'
  readonly nothingDone: boolean
  readonly status: number
  readonly detail: JsonValue
  readonly life: string | undefined

  constructor(status: number, { message, detail, life, nothing_done }: Pick<ErrorBody, 'message' | 'detail' | 'life' | 'nothing_done'>) {
    super(message)
    this.nothingDone = nothing_done === true
    this.status = status
    this.detail = detail
    this.life = life ?? undefined
  }
}

/** The connection broke, or nobody was there. */
export class Lost extends Error {
  override name = 'Lost'
  readonly uncertain: boolean

  constructor(message: string, uncertain = false) {
    super(message)
    this.uncertain = uncertain
  }
}

/** Whoever asked has stopped waiting. */
const stopped = (until: AbortSignal | undefined) => until?.aborted === true

function readable(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    // Only a part of it came, or it isn't from Nonlinear.
    throw new Lost(words.cantBeRead, true)
  }
}

function refusal(status: number, text: string): Refused {
  const body = readable(text) as Partial<ErrorBody> | null
  if (typeof body?.message !== 'string') throw new Lost(words.cantBeRead, true)
  return new Refused(status, { message: body.message, detail: body.detail ?? null, life: body.life ?? null, nothing_done: body.nothing_done === true })
}

/** So many bytes may still be on their way when the page is gone, all such requests together.
    The standard says so, and one too many fails as if nobody was there. */
const OUTLIVES = 64 * 1024

/** What this window is called to the server, which knows by it what is over once the window is gone. */
export const thisWindow = crypto.randomUUID()

/** The carrier of the window: the server that the page came from. */
export function toTheServer(key: string, here = ''): Carrier {
  const authorization = `Bearer ${key}`
  /** Those that are on their way, each with its size. */
  const outliving = new Map<string, { size: number }>()

  /** Whatever breaks on the way is `Lost`, whichever words the browser has for it. */
  const send = async (path: string, more: RequestInit): Promise<Response> => {
    const headers = { ...(more.headers as Record<string, string> | undefined), Authorization: authorization }
    try {
      return await fetch(here + path, { ...more, headers, cache: 'no-store', redirect: 'error' })
    } catch {
      throw new Lost(words.noAnswer)
    }
  }
  const whole = async <T>(what: () => Promise<T>): Promise<T> => {
    try {
      return await what()
    } catch {
      throw new Lost(words.brokeOff, true)
    }
  }
  const fine = async (response: Response) => {
    if (response.ok) return response
    throw refusal(response.status, await whole(() => response.text()))
  }
  const stream = async (path: string, heard: (value: unknown) => void, until: AbortSignal) => {
    const response = await fine(await send(path, { signal: until }))
    if (!response.body) throw new Lost(words.nothingToRead)
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
    let rest = ''
    for (;;) {
      const { done, value } = await whole(() => reader.read())
      if (done || stopped(until)) return
      const messages = (rest + value).split('\n\n')
      rest = messages.pop() ?? ''
      heard(null)
      for (const message of messages) {
        const data = message
          .split('\n')
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).trimStart())
        if (data.length > 0) heard(readable(data.join('\n')))
      }
    }
  }

  return {
    async call(call, until) {
      const body = new TextEncoder().encode(JSON.stringify(call))
      // A change gets there even if the window goes at this moment. If it is sent once more, the
      // one before has come to nothing, so it takes no room any more.
      const others = [...outliving].reduce((all, [id, { size }]) => (id === call.request_id ? all : all + size), 0)
      // Reload can interrupt both the tab save and the list of recent pages opened with it.
      const page = typeof call.op === 'object' && 'window' in call.op ? call.op.window : undefined
      const keep = kindOf(call.op) === 'changes' || page === 'lately' || (typeof page === 'object' && 'keep_tabs' in page)
      const keepalive = keep && others + body.length <= OUTLIVES
      const mine = { size: body.length }
      if (keepalive) outliving.set(call.request_id, mine)
      try {
        const headers = { 'Content-Type': 'application/json' }
        const response = await fine(await send('/v1/call', { method: 'POST', headers, body, signal: until, keepalive }))
        return readable(await whole(() => response.text())) as Reply
      } finally {
        if (outliving.get(call.request_id) === mine) outliving.delete(call.request_id)
      }
    },

    changes: (at, heard, until) => stream(`/v1/changes?at=${String(at)}&window=${thisWindow}`, (value) => { heard(value as Reply | null) }, until),

    words: (chats, heard, until) => stream(`/v1/words?chats=${chats.join(',')}`, (value) => { heard(value as Reply | null) }, until),

    folder: (id, n, changed, until) => stream(
      `/v1/folders/${encodeURIComponent(n)}/live?issue=${encodeURIComponent(id)}`,
      (value) => { if (typeof value === 'number') changed() },
      until,
    ),

    file: {
      async fetch(sha, { until, onProgress, first = Infinity } = {}) {
        const enough = new AbortController()
        const stop = () => {
          enough.abort()
        }
        if (stopped(until)) stop()
        until?.addEventListener('abort', stop)
        try {
          const response = await fine(await send(`/v1/blobs/${encodeURIComponent(sha)}`, { signal: enough.signal }))
          // The server always says how big it is. If nobody does, the end of it says so.
          const said = response.headers.get('Content-Length')
          const size = said === null ? undefined : Number(said)
          const wanted = Math.min(first, size ?? Infinity)
          const reader = response.body?.getReader()
          const pieces: Uint8Array<ArrayBuffer>[] = []
          let here = 0
          let isOver = reader === undefined
          while (reader && here < wanted) {
            const { done, value } = await whole(() => reader.read())
            if (done) {
              isOver = true
              break
            }
            pieces.push(value.subarray(0, wanted - here))
            here = Math.min(here + value.length, wanted)
            if (size !== undefined) onProgress?.(here / wanted)
          }
          if (size === undefined && isOver) onProgress?.(1)
          const isWhole = size === undefined ? isOver : here === size
          // This ends the connection, or the rest would still come and be thrown away. WebKit has
          // read far ahead by then: on the same Mac that can be 100 MB.
          if (!isWhole) stop()
          return { blob: new Blob(pieces), isWhole, size: size ?? here }
        } finally {
          until?.removeEventListener('abort', stop)
        }
      },
      // Only this one says how far a file is.
      send: (file, { onProgress, until } = {}) =>
        new Promise((resolve, reject) => {
          const request = new XMLHttpRequest()
          const lost = () => {
            reject(new Lost(words.fileBrokeOff))
          }
          const stop = () => {
            request.abort()
          }
          request.open('PUT', `${here}/v1/blobs`)
          request.setRequestHeader('Authorization', authorization)
          request.setRequestHeader('Content-Type', 'application/octet-stream')
          request.upload.onprogress = ({ loaded, total }) => onProgress?.(total === 0 ? 1 : loaded / total)
          request.onerror = lost
          request.onabort = lost
          request.onloadend = () => {
            until?.removeEventListener('abort', stop)
          }
          request.onload = () => {
            try {
              if (request.status !== 200) throw refusal(request.status, request.responseText)
              resolve((readable(request.responseText) as { ok: Saved }).ok)
            } catch (why) {
              reject(why instanceof Error ? why : new Lost(words.cantBeRead, true))
            }
          }
          if (stopped(until)) {
            lost()
            return
          }
          until?.addEventListener('abort', stop)
          request.send(file)
        }),
    },
  }
}
