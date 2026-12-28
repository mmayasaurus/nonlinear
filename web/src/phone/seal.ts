// One new HPKE context per frame. Judge the mark only after opening.
import { CipherSuite, DhkemP256HkdfSha256, HkdfSha256, Aes256Gcm } from '@hpke/core'
import { judge } from './order.ts'
import type { Head } from '../wire/Head.ts'
import type { Kind } from '../wire/Kind.ts'
import type { Way } from '../wire/Way.ts'

type Bytes = Uint8Array<ArrayBuffer>
export interface Pair {
  mine: CryptoKeyPair
  theirs: CryptoKey
  mySign: CryptoKeyPair
  theirSign: CryptoKey
  secret: Bytes
  mailbox: string
}

export const suite = new CipherSuite({
  kem: new DhkemP256HkdfSha256(), kdf: new HkdfSha256(), aead: new Aes256Gcm(),
})
const encode = (s: string) => new TextEncoder().encode(s)
const info = encode('nonlinear phone 1')
const block = 4096
const kinds: Kind[] = ['hello', 'place', 'whole', 'step', 'mail', 'file', 'cancelled', 'check']
const signature = { name: 'ECDSA', hash: 'SHA-256' }
const signing = { name: 'ECDSA', namedCurve: 'P-256' }
const refused = () => Error('This message could not be opened. Ask for it again.')
const failed = () => Error('This message could not be sealed. Try again.')

export class OtherVersion extends Error {
  readonly version: number
  constructor(version: number) {
    super('Update the app on both devices and try again.')
    this.name = 'OtherVersion'
    this.version = version
  }
}

// The library generates extractable keys. Give it both halves so it never
// needs to export the private half to find the public one.
export async function keys() {
  try {
    const mine = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits'])
    const mySign = await crypto.subtle.generateKey(signing, false, ['sign', 'verify'])
    return { mine, mySign }
  } catch {
    throw Error('This phone could not make its keys. Try again.')
  }
}

function valid(h: Omit<Head, 'piece'> & { piece: number[] }) {
  return Number.isInteger(h.v) && h.v >= 0 && h.v <= 255 && typeof h.mailbox === 'string' && /^[0-9a-f]{64}$/.test(h.mailbox) &&
    ['to_mac', 'to_phone', 'to_all'].includes(h.way) && typeof h.fresh === 'boolean' &&
    Number.isSafeInteger(h.series) && h.series >= 0 && Number.isSafeInteger(h.n) && h.n >= 1 &&
    Array.isArray(h.piece) && h.piece.length === 2 && h.piece.every(Number.isInteger) &&
    h.piece[0] !== undefined && h.piece[1] !== undefined &&
    h.piece[0] >= 1 && h.piece[0] <= h.piece[1] && h.piece[1] <= 65535 && h.piece[0] <= h.n
}

function readHead(aad: Bytes) {
  const json = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(aad)
  const h = JSON.parse(json) as Head
  if (!valid(h)) throw refused()
  // JSON.parse keeps only the last occurrence. Count names in the outer
  // object, including escaped spellings, without looking inside extensions.
  const names = new Set<string>()
  let depth = 0
  let field = ''
  for (const [token, name] of json.matchAll(/("(?:[^"\\]|\\.)*")\s*:|"(?:[^"\\]|\\.)*"|[{}[\]]|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g)) {
    if (token === '{' || token === '[') depth++
    else if (token === '}' || token === ']') depth--
    else if (depth === 1 && name) {
      field = JSON.parse(name) as string
      if (/[\uD800-\uDFFF]/u.test(field)) throw refused()
      if (!['v', 'mailbox', 'way', 'series', 'n', 'piece', 'fresh'].includes(field)) continue
      if (names.has(field)) throw refused()
      names.add(field)
    } else if ((depth === 1 && ['v', 'series', 'n'].includes(field)) || (depth === 2 && field === 'piece')) {
      // JSON.parse can round a fraction to a safe integer.
      if (!/^\d+$/.test(token)) throw refused()
    }
  }
  return h
}

// The phone's answer to Place has the number 1 in the same box. A hello at 1 would hide it.
function helloHead(h: Head) {
  return h.way === 'to_mac' && h.series === 0 && h.n > 1 && h.piece[1] === 1 && !h.fresh
}

export async function digits(hello: Bytes, bytes: Bytes) {
  try {
    if (bytes.length !== 32) throw refused()
    const name = encode('nonlinear check 1')
    const input = new Uint8Array(name.length + 64)
    input.set(name)
    input.set(bytes, name.length + 32)
    input.set(new Uint8Array(await crypto.subtle.digest('SHA-256', hello)), name.length)
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', input))
    // Keep the last six decimal digits of the full big-endian number.
    const n = hash.reduce((n, b) => (n * 256 + b) % 1_000_000, 0)
    return String(n).padStart(6, '0')
  } catch {
    throw refused()
  }
}

// Use the saved hello and only the first answer in this picture's box.
export async function checkDigits(pair: Pair, hello: Bytes, frame: Bytes) {
  const saved = new Uint8Array(hello)
  const { head, kind, text } = await open(pair, frame, 'to_phone')
  if (kind !== 'check' || judge({ series: 0, n: 0 }, head, kind) !== 'take') throw refused()
  return digits(saved, text)
}

export async function seal(pair: Pair, head: Head, kind: Kind, text: Bytes) {
  if (kind === 'hello' || (kind === 'check' && text.length !== 32)) throw failed()
  return write(pair, head, kind, text)
}

export async function sealHello(pair: Pair, head: Head) {
  try {
    if (!helloHead(head)) throw failed()
    const text = new Uint8Array(130)
    text.set(new Uint8Array(await crypto.subtle.exportKey('raw', pair.mine.publicKey)))
    text.set(new Uint8Array(await crypto.subtle.exportKey('raw', pair.mySign.publicKey)), 65)
    return await write(pair, head, 'hello', text)
  } catch {
    throw failed()
  }
}

async function write(pair: Pair, head: Head, kind: Kind, text: Bytes) {
  try {
    if (head.v !== 1 || !valid(head) || head.mailbox !== pair.mailbox || pair.secret.length !== 32 ||
        !kinds.includes(kind) || text.length > 0xffffffff) throw failed()
    // Keep other properties of the caller's object out of the open head.
    const { v, mailbox, way, series, n, piece, fresh } = head
    const aad = encode(JSON.stringify({ v, mailbox, way, series, n, piece: [piece[0], piece[1]], fresh }))
    const hello = kind === 'hello'
    const sign = !hello && way === 'to_mac'
    const outside = 2 + aad.length + 65 + 16 + (sign ? 64 : 0)
    const size = Math.ceil((outside + 5 + text.length) / block) * block
    const plain = new Uint8Array(size - outside).fill(32)
    plain[0] = kinds.indexOf(kind)
    new DataView(plain.buffer).setUint32(1, text.length)
    plain.set(text, 5)
    const ctx = await suite.createSenderContext({
      info, psk: { key: pair.secret, id: encode(mailbox) }, recipientPublicKey: pair.theirs,
      senderKey: hello ? undefined : pair.mine,
    })
    const frame = new Uint8Array(size)
    new DataView(frame.buffer).setUint16(0, aad.length)
    frame.set(aad, 2)
    frame.set(new Uint8Array(ctx.enc), 2 + aad.length)
    frame.set(new Uint8Array(await ctx.seal(plain, aad)), 2 + aad.length + 65)
    if (sign) {
      const proof = await crypto.subtle.sign(signature, pair.mySign.privateKey, frame.subarray(0, -64))
      frame.set(new Uint8Array(proof), size - 64)
    }
    return frame
  } catch {
    throw failed()
  }
}

// A signature has two valid forms. Identify repeated mail by the authenticated
// mark. Its frame bytes can change without changing the message.
export async function open(pair: Pair, frame: Bytes, way: Way) {
  const { head, kind, text } = await read(pair.mine, pair.secret, pair.mailbox, frame, way, pair)
  if (kind === 'hello' || (kind === 'check' && text.length !== 32)) throw refused()
  return { head, kind, text }
}

// Only while pairing. Never try this as a fallback for an ordinary message.
export async function openHello(mine: CryptoKeyPair, secret: Bytes, mailbox: string, frame: Bytes) {
  try {
    const { head, kind, text } = await read(mine, secret, mailbox, frame, 'to_mac')
    if (!helloHead(head) || kind !== 'hello' || text.length !== 130 || text[0] !== 4 || text[65] !== 4) throw refused()
    const theirs = await suite.kem.deserializePublicKey(text.subarray(0, 65))
    const theirSign = await crypto.subtle.importKey('raw', text.subarray(65), signing, true, ['verify'])
    return { head, theirs, theirSign }
  } catch (error) {
    if (error instanceof OtherVersion) throw error
    throw refused()
  }
}

async function read(mine: CryptoKeyPair, secret: Bytes, mailbox: string, bytes: Bytes, way: Way, pair?: Pair) {
  try {
    if (bytes.length === 0 || bytes.length % block !== 0 || secret.length !== 32 || mailbox.length !== 64) throw refused()
    // No change to a buffer during an await can change what was checked.
    const frame = new Uint8Array(bytes)
    // A flipped length bit must not skip authentication. Use a bounded
    // slice for the checks and never accept the frame if it was too long.
    const claimed = new DataView(frame.buffer).getUint16(0)
    const length = Math.min(claimed, 1000)
    const aad = frame.subarray(2, 2 + length)
    const enc = frame.subarray(2 + length, 2 + length + 65)
    const sign = pair && way === 'to_mac'
    const data = sign ? frame.subarray(0, -64) : frame
    // Do both checks even when the signature is wrong. If a point is
    // invalid, spend the same work on a public point and discard the result.
    const signed = !sign || await crypto.subtle.verify(signature, pair.theirSign, frame.subarray(-64), data)
    const point = await suite.kem.deserializePublicKey(enc).catch(() => undefined)
    const ctx = await suite.createRecipientContext({
      info, psk: { key: secret, id: encode(mailbox) }, recipientKey: mine, senderPublicKey: pair?.theirs,
      enc: point ? enc : await suite.kem.serializePublicKey(mine.publicKey),
    })
    const plain = new Uint8Array(await ctx.open(data.subarray(2 + length + 65), aad))
    if (!point || !signed || claimed !== length) throw refused()
    const head = readHead(aad)
    if (head.mailbox !== mailbox || head.way !== way) throw refused()
    if (head.v !== 1) throw new OtherVersion(head.v)
    const kind = kinds[plain[0] ?? -1]
    if (!kind) throw refused()
    const end = 5 + new DataView(plain.buffer).getUint32(1)
    if (end > plain.length || plain.length - end >= block || plain.subarray(end).some(b => b !== 32)) throw refused()
    return { head, kind, text: plain.slice(5, end) }
  } catch (error) {
    if (error instanceof OtherVersion) throw error
    throw refused()
  }
}
