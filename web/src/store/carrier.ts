import type { Call } from '../wire/Call.ts'
import type { ErrorBody } from '../wire/ErrorBody.ts'
import type { Reply } from '../wire/Reply.ts'
import type { Saved } from '../wire/Saved.ts'
import type { JsonValue } from '../wire/serde_json/JsonValue.ts'
import { kindOf } from './calls.ts'

/** The one way to the server and back. Nothing else in the page may use the network, and
    `check` holds that. Whoever makes one keeps the key in it, where nobody can read it. */
export interface Carrier {
  /** Sends a call once. Breaks with `Refused` if the server says no, and with `Lost` if there
      is no answer: then nobody knows whether it was done. */
  call: (call: Call, until: AbortSignal) => Promise<Reply>
  /** Follows what changes after an event. `heard` gets each message, and `null` for a mere
      sign of life. It ends when the server ends it, and breaks as `call` does. */
  changes: (at: number, heard: (said: Reply | null) => void, until: AbortSignal) => Promise<void>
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
  /** How big the file is, in bytes. */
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
  readonly status: number
  readonly detail: JsonValue
  readonly life: string | undefined

  constructor(status: number, { message, detail, life }: Pick<ErrorBody, 'message' | 'detail' | 'life'>) {
    super(message)
    this.status = status
    this.detail = detail
    this.life = life ?? undefined
  }
}

/** The connection broke, or nobody was there. */
export class Lost extends Error {
  override name = 'Lost'
}

/** Whoever asked has stopped waiting. */
const stopped = (until: AbortSignal | undefined) => until?.aborted === true

function readable(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    // Only a part of it came, or it isn't from Nonlinear.
    throw new Lost('The answer can’t be read.')
  }
}

function refusal(status: number, text: string): Refused {
  const body = readable(text) as Partial<ErrorBody> | null
  if (typeof body?.message !== 'string') throw new Lost('The answer can’t be read.')
  return new Refused(status, { message: body.message, detail: body.detail ?? null, life: body.life ?? null })
}

/** So many bytes may still be on their way when the page is gone, all such requests together.
    The standard says so, and one too many fails as if nobody was there. */
const OUTLIVES = 64 * 1024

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
      throw new Lost('Nonlinear doesn’t answer.')
    }
  }
  const whole = async <T>(what: () => Promise<T>): Promise<T> => {
    try {
      return await what()
    } catch {
      throw new Lost('The connection broke before all of the answer was here.')
    }
  }
  const fine = async (response: Response) => {
    if (response.ok) return response
    throw refusal(response.status, await whole(() => response.text()))
  }

  return {
    async call(call, until) {
      const body = new TextEncoder().encode(JSON.stringify(call))
      // A change gets there even if the window goes at this moment. If it is sent once more, the
      // one before has come to nothing, so it takes no room any more.
      const others = [...outliving].reduce((all, [id, { size }]) => (id === call.request_id ? all : all + size), 0)
      const keepalive = kindOf(call.op) === 'changes' && others + body.length <= OUTLIVES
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

    async changes(at, heard, until) {
      const response = await fine(await send(`/v1/changes?at=${String(at)}`, { signal: until }))
      if (!response.body) throw new Lost('Nothing can be read from here.')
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
          if (data.length > 0) heard(readable(data.join('\n')) as Reply)
        }
      }
    },

    file: {
      async fetch(sha, { until, onProgress, first = Infinity } = {}) {
        const enough = new AbortController()
        const stop = () => {
          enough.abort()
        }
        if (stopped(until)) stop()
        until?.addEventListener('abort', stop)
        const response = await fine(await send(`/v1/blobs/${encodeURIComponent(sha)}`, { signal: enough.signal }))
        const size = Number(response.headers.get('Content-Length'))
        const wanted = Math.min(first, size)
        const reader = response.body?.getReader()
        const pieces: Uint8Array<ArrayBuffer>[] = []
        let here = 0
        while (reader && here < wanted) {
          const { done, value } = await whole(() => reader.read())
          if (done) break
          pieces.push(value.subarray(0, wanted - here))
          here = Math.min(here + value.length, wanted)
          onProgress?.(here / wanted)
        }
        until?.removeEventListener('abort', stop)
        // This ends the connection, or the rest would still come and be thrown away. WebKit has
        // read far ahead by then: on the same Mac that can be 100 MB.
        if (wanted < size) stop()
        return { blob: new Blob(pieces), isWhole: here === size, size }
      },
      // Only this one says how far a file is.
      send: (file, { onProgress, until } = {}) =>
        new Promise((resolve, reject) => {
          const request = new XMLHttpRequest()
          const lost = () => {
            reject(new Lost('The connection broke before all of the file was there. Send it again.'))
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
              reject(why instanceof Error ? why : new Lost('The answer can’t be read.'))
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
