import { once } from 'node:events'
import { createServer, type RequestListener, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, expect, test } from 'vitest'
import { Lost, Refused, thisWindow, toTheServer } from './carrier.ts'

// Over real connections. Each answer is what the server would send, or what goes wrong with it.
// `send` for files is in web/tests/store.spec.ts, because only a browser has what it needs.

const servers: Server[] = []
afterEach(() => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections()
    server.close()
  }
})

async function at(answer: RequestListener) {
  const server = createServer(answer)
  servers.push(server)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return toTheServer('nlw_key', `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`)
}

const call = { request_id: 'x', is_read: false, place: { program: 'window', folder: '/', worktree: null, session: null }, op: 'whoami' } as const
const never = new AbortController().signal
const MB = 1024 * 1024

/** Sends a file of zeros as the server does it, piece by piece, for as long as somebody takes it. */
function sends(size: number, seen: { sent: number; closed: boolean }): RequestListener {
  return (_request, response) => {
    response.writeHead(200, { 'Content-Length': size })
    response.on('close', () => {
      seen.closed = true
    })
    const more = () => {
      while (seen.sent < size && !response.destroyed) {
        const piece = Buffer.alloc(Math.min(64 * 1024, size - seen.sent))
        seen.sent += piece.length
        if (!response.write(piece)) {
          response.once('drain', more)
          return
        }
      }
      if (seen.sent === size) response.end()
    }
    more()
  }
}

test('a file comes whole, and says how much of it is there', async () => {
  const seen = { sent: 0, closed: false }
  const carrier = await at(sends(3 * MB, seen))
  const parts: number[] = []
  const { blob, isWhole, size } = await carrier.file.fetch('abc', { onProgress: (part) => parts.push(part) })
  expect([blob.size, size, isWhole]).toEqual([3 * MB, 3 * MB, true])
  expect(parts.length).toBeGreaterThan(1)
  expect(parts).toEqual([...parts].sort((a, b) => a - b))
  expect(parts.at(-1)).toBe(1)
})

test('of a big file only the beginning comes, and nothing goes on loading', async () => {
  const seen = { sent: 0, closed: false }
  const carrier = await at(sends(200 * MB, seen))
  const parts: number[] = []
  const { blob, isWhole, size } = await carrier.file.fetch('abc', { first: MB, onProgress: (part) => parts.push(part) })
  expect([blob.size, size, isWhole]).toEqual([MB, 200 * MB, false])
  expect(parts.at(-1)).toBe(1)
  await expect.poll(() => seen.closed).toBe(true)
  // Some was on its way. By far not all of it.
  expect(seen.sent).toBeLessThan(50 * MB)
})

test('a beginning that is longer than the file is all of it', async () => {
  const seen = { sent: 0, closed: false }
  const carrier = await at(sends(1000, seen))
  const { blob, isWhole } = await carrier.file.fetch('abc', { first: MB })
  expect([blob.size, isWhole]).toEqual([1000, true])
  const empty = await at(sends(0, { sent: 0, closed: false }))
  expect(await empty.file.fetch('abc')).toMatchObject({ isWhole: true, size: 0 })
})

test('no is no, with the server’s own words, and everything else is lost', async () => {
  const body = { stand_down: null, message: 'No.', detail: { field: 'title' }, notice: null, life: 'one' }
  const refused = await at((_request, response) => response.writeHead(409).end(JSON.stringify(body)))
  const why = await refused.call(call, never).catch((error: unknown) => error)
  expect(why).toBeInstanceOf(Refused)
  expect(why).toMatchObject({ message: 'No.', status: 409, detail: { field: 'title' }, life: 'one' })
  const cut: RequestListener = (_request, response) => {
    response.writeHead(200, { 'Content-Length': 100 })
    response.write('{"ok":')
    setImmediate(() => response.destroy())
  }
  const odd: RequestListener = (_request, response) => response.writeHead(502).end('<html>Bad gateway</html>')
  for (const answer of [cut, odd]) {
    const carrier = await at(answer)
    await expect(carrier.call(call, never)).rejects.toBeInstanceOf(Lost)
    await expect(carrier.file.fetch('abc')).rejects.toBeInstanceOf(Lost)
  }
})

test('the key goes along in one header, and in no address', async () => {
  const seen: string[] = []
  const carrier = await at((request, response) => {
    seen.push(String(request.headers.authorization), request.url ?? '')
    response.end('{"ok":null,"notice":null}')
  })
  await carrier.call(call, never)
  expect(seen).toEqual(['Bearer nlw_key', '/v1/call'])
})

test('messages about changes are read, however they are cut into pieces', async () => {
  const message = (at: number) => `data: ${JSON.stringify({ ok: { at, words: 'Ünï' }, notice: null, life: 'one' })}\n\n`
  const all = Buffer.from(`${message(1)}:\n\n${message(2)}${message(3)}`)
  // Also in the middle of a letter that has two bytes.
  for (const size of [7, 50, 1000]) {
    const carrier = await at((request, response) => {
      // By this word the server knows which window is gone when this ends.
      expect(request.url).toBe(`/v1/changes?at=0&window=${thisWindow}`)
      response.writeHead(200, { 'Content-Type': 'text/event-stream' })
      const next = (from: number) => {
        if (from >= all.length) response.end()
        else {
          response.write(all.subarray(from, from + size))
          // Else several arrive as one.
          setTimeout(next, 2, from + size)
        }
      }
      next(0)
    })
    const heard: unknown[] = []
    let beats = 0
    await carrier.changes(0, (said) => {
      if (said) heard.push(said.ok)
      else beats += 1
    }, never)
    expect(heard).toEqual([1, 2, 3].map((at) => ({ at, words: 'Ünï' })))
    expect(beats).toBeGreaterThan(0)
  }
})

test('streamed chat words ask for those chats and read each piece', async () => {
  let asked = ''
  const news = [
    { chat: 2, said: 5, words: 'Hi', piece: 1, whole: true },
    { chat: 7, state: 'quiet' },
  ]
  const carrier = await at((request, response) => {
    asked = request.url ?? ''
    response.writeHead(200, { 'Content-Type': 'text/event-stream' })
    for (const one of news) response.write(`data: ${JSON.stringify({ ok: one, notice: null, life: 'one' })}\n\n`)
    response.end()
  })
  const heard: unknown[] = []
  await carrier.words?.([2, 7], (said) => {
    if (said) heard.push(said.ok)
  }, never)
  expect(asked).toBe('/v1/words?chats=2,7')
  expect(heard).toEqual(news)
})

test('a file whose size nobody said comes whole all the same, or as much of it as was asked for', async () => {
  const carrier = await at((_request, response) => {
    // Without a size, in pieces.
    response.writeHead(200, { 'Transfer-Encoding': 'chunked' })
    response.write(Buffer.alloc(MB))
    response.end(Buffer.alloc(MB))
  })
  const all = await carrier.file.fetch('abc')
  expect([all.blob.size, all.size, all.isWhole]).toEqual([2 * MB, 2 * MB, true])
  const some = await carrier.file.fetch('abc', { first: 1000 })
  expect([some.blob.size, some.isWhole]).toEqual([1000, false])
})

test('whoever stops waiting for a file is let go of, also when the file never came', async () => {
  const carrier = await at((_request, response) => {
    response.writeHead(404, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ message: 'There is no such file.', detail: null }))
  })
  const until = new AbortController().signal
  const listening: unknown[] = []
  const [add, remove] = [until.addEventListener.bind(until), until.removeEventListener.bind(until)]
  until.addEventListener = (...given: Parameters<typeof add>) => {
    listening.push(given[1])
    add(...given)
  }
  until.removeEventListener = (...given: Parameters<typeof remove>) => {
    listening.splice(listening.indexOf(given[1]), 1)
    remove(...given)
  }
  await expect(carrier.file.fetch('abc', { until })).rejects.toBeInstanceOf(Refused)
  expect(listening).toEqual([])
})
