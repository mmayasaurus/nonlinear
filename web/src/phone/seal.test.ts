import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import type { Head } from '../wire/Head.ts'
import type { Kind } from '../wire/Kind.ts'
import type { Way } from '../wire/Way.ts'
import { keys, open, openHello, seal, sealHello, suite, type Pair } from './seal.ts'

const encode = (s: string) => new TextEncoder().encode(s)
const hex = (s: string) => new Uint8Array(Buffer.from(s, 'hex'))
const random = () => crypto.getRandomValues(new Uint8Array(32))
const start = (f: Uint8Array) => 2 + new DataView(f.buffer, f.byteOffset).getUint16(0)

async function pairs(): Promise<[Pair, Pair]> {
  const a = await keys()
  const b = await keys()
  const secret = random()
  const mailbox = Buffer.from(random()).toString('hex')
  return [
    { ...a, theirs: b.mine.publicKey, theirSign: b.mySign.publicKey, mailbox, secret },
    { ...b, theirs: a.mine.publicKey, theirSign: a.mySign.publicKey, mailbox, secret },
  ]
}

function head({ mailbox }: Pair, way: Way): Head {
  return { v: 1, mailbox, way, series: way === 'to_mac' ? 0 : 7, n: 3, piece: [1, 1], fresh: false }
}

async function refused(pair: Pair, frame: Uint8Array<ArrayBuffer>, way: Way) {
  const reason = await open(pair, frame, way).then(() => '', (e: unknown) => e instanceof Error ? e.message : '')
  expect(reason).toBe('This message could not be opened. Ask for it again.')
}

function fixture(name: string): unknown {
  return JSON.parse(readFileSync(new URL('../../../crates/wire/fixtures/' + name + '.json', import.meta.url), 'utf8'))
}

interface Vector {
  kem_id: number
  kdf_id: number
  aead_id: number
  mode: number
  info: string
  ikmR: string
  pkSm?: string
  enc: string
  psk: string
  psk_id: string
  pt: string
  ct: string[]
  exports: { exporter_context: string; exported_value: string; L: number }[]
}

// Appendix A refers to the full list at 5f503c5. The plaintext stays the
// same throughout and each additional data value is Count- and the index.
test('the_standards_own_examples_come_out_right', async () => {
  const vectors = fixture('rfc9180') as Vector[]
  expect(vectors.map(v => v.mode)).toEqual([1, 3])
  for (const v of vectors) {
    expect([v.kem_id, v.kdf_id, v.aead_id]).toEqual([16, 1, 2])
    const ctx = await suite.createRecipientContext({
      recipientKey: await suite.kem.deriveKeyPair(hex(v.ikmR)),
      senderPublicKey: v.pkSm ? await suite.kem.deserializePublicKey(hex(v.pkSm)) : undefined,
      enc: hex(v.enc), info: hex(v.info), psk: { key: hex(v.psk), id: hex(v.psk_id) },
    })
    expect(v.ct.length).toBe(257)
    for (const [i, ct] of v.ct.entries()) {
      const text = await ctx.open(hex(ct), encode('Count-' + String(i)))
      expect(Buffer.from(text).toString('hex') === v.pt).toBe(true)
    }
    expect(v.exports.length).toBe(3)
    for (const e of v.exports) {
      const got = await ctx.export(hex(e.exporter_context), e.L)
      expect(Buffer.from(got).toString('hex') === e.exported_value).toBe(true)
    }
  }
})

interface Example { from: string; kind: Kind; way: Way; size: number; frame: string; check?: string }

test('rust_opens_what_the_web_sealed_and_back', async () => {
  const rows = fixture('sealed') as Example[]
  expect(rows.length).toBe(40)
  expect(rows.filter(r => r.from === 'rust').length).toBe(20)
  const v = (fixture('rfc9180') as Vector[])[1]
  if (!v?.pkSm) throw Error('The second example is missing.')
  // Only in this fixture, the separate signature uses the published
  // AuthPSK example's ephemeral key. Each seal still has its own new enc.
  const receiver = {
    ...await keys(),
    mine: await suite.kem.deriveKeyPair(hex(v.ikmR)),
    theirs: await suite.kem.deserializePublicKey(hex(v.pkSm)),
    theirSign: await crypto.subtle.importKey('raw', hex(v.enc), { name: 'ECDSA', namedCurve: 'P-256' }, true, ['verify']),
    secret: hex(v.psk), mailbox: 'a'.repeat(64),
  }
  for (const [i, row] of rows.entries()) {
    const frame = new Uint8Array(Buffer.from(row.frame, 'base64'))
    const h = { ...head(receiver, row.way), n: i+1 }
    if (row.kind === 'place') { h.series = 0; h.n = 1 }
    if (row.kind === 'hello') {
      const got = await openHello(receiver.mine, receiver.secret, receiver.mailbox, frame)
      expect(got.head).toEqual(h)
      expect(got.digits === row.check).toBe(true)
      expect(Buffer.from(await crypto.subtle.exportKey('raw', got.theirs)).toString('hex') === v.pkSm).toBe(true)
      expect(Buffer.from(await crypto.subtle.exportKey('raw', got.theirSign)).toString('hex') === v.enc).toBe(true)
    } else {
      const got = await open(receiver, frame, row.way)
      expect(got.head).toEqual(h)
      expect(got.kind).toBe(row.kind)
      expect(got.text.length).toBe(row.size)
      expect(got.text.every((b, j) => b === ((i + j) & 255))).toBe(true)
    }
  }
})

test('one_changed_bit_anywhere_is_refused', async () => {
  const [a, b] = await pairs()
  for (const way of ['to_phone', 'to_mac'] as const) {
    const f = await seal(a, head(a, way), way === 'to_mac' ? 'mail' : 'step', encode('abc'))
    await open(b, f, way)
    const i = start(f)
    const n = Buffer.from(f).indexOf('"n":3') + 4
    expect(n).toBeGreaterThan(4)
    for (const j of [0, 1, 2, n, i-2, i, i+32, i+64, i+65, 2048, f.length-65, f.length-1]) {
      const bad = f.slice()
      bad[j] = (bad[j] ?? 0) ^ 1
      await refused(b, bad, way)
    }
  }
})

test('a_frame_for_another_phone_or_the_other_way_is_refused', async () => {
  const [a, b] = await pairs()
  const f = await seal(a, head(a, 'to_phone'), 'step', random())
  await open(b, f, 'to_phone')
  await refused(b, f, 'to_mac')
  await refused(b, f, 'to_all')
  await refused(a, f, 'to_phone')
  await refused({ ...b, mailbox: Buffer.from(random()).toString('hex') }, f, 'to_phone')
  await refused({ ...b, ...await keys() }, f, 'to_phone')
})

test('the_right_key_with_the_wrong_secret_is_refused', async () => {
  const [a, b] = await pairs()
  const f = await seal(a, head(a, 'to_phone'), 'step', random())
  await open(b, f, 'to_phone')
  for (const secret of [random(), random().slice(1)]) await refused({ ...b, secret }, f, 'to_phone')
})

test('sizes_come_in_steps_of_4_kb', async () => {
  const [a, b] = await pairs()
  for (const way of ['to_mac', 'to_phone'] as const) {
    const h = head(a, way)
    const overhead = 2 + JSON.stringify(h).length + 65 + 16 + 5 + (way === 'to_mac' ? 64 : 0)
    for (const n of [0, 1, 4096-overhead, 4097-overhead, 4096, 8192, 524288]) {
      const f = await seal(a, h, way === 'to_mac' ? 'mail' : 'file', new Uint8Array(n).fill(32))
      expect(f.length).toBe(Math.ceil((n + overhead) / 4096) * 4096)
      const { text } = await open(b, f, way)
      expect(text.length === n && text.every(x => x === 32)).toBe(true)
    }
  }
})

test('a_refusal_says_nothing_about_why', async () => {
  const [a, b] = await pairs()
  const f = await seal(a, head(a, 'to_mac'), 'mail', random())
  const bad = f.slice()
  bad[1024] = (bad[1024] ?? 0) ^ 1
  const badLength = f.slice()
  badLength[0] = (badLength[0] ?? 0) ^ 128
  const badPoint = f.slice()
  badPoint[start(f)] = (badPoint[start(f)] ?? 0) ^ 1
  const wrongKey = { ...b, ...await keys() }
  const wrongSecret = { ...b, secret: random() }
  const cases = [
    () => refused(wrongKey, f, 'to_mac'), () => refused(wrongSecret, f, 'to_mac'),
    () => refused(b, bad, 'to_mac'), () => refused(b, badLength, 'to_mac'),
    () => refused(b, badPoint, 'to_mac'),
  ]
  const times = cases.map((): number[] => [])
  for (let i = 0; i < 32; i++) {
    for (let j = 0; j < cases.length; j++) {
      const k = (i+j)%cases.length
      const run = cases[k]
      if (!run) throw Error('Missing case.')
      const start = performance.now()
      await run()
      if (i > 0) times[k]?.push(performance.now() - start)
    }
  }
  // Compare adjacent readings so a change in load affects both.
  for (const [i, j] of [[0, 1], [1, 2], [2, 0], [2, 3], [2, 4]] as const) {
    const ratios = times[i]?.map((t, k) => t / (times[j]?.[k] ?? 0)).sort((x, y) => x-y)
    // Flag a difference over 10% in the same direction in 25 of 31 pairs.
    expect(ratios?.[6]).toBeLessThanOrEqual(1.1)
    expect(ratios?.[24]).toBeGreaterThanOrEqual(1 / 1.1)
  }
})

test('the_open_head_says_only_what_it_must', async () => {
  const [a, b] = await pairs()
  for (const kind of ['hello', 'place', 'whole', 'step', 'mail', 'file', 'cancelled'] as const) {
    const h = head(a, ['hello', 'place', 'mail'].includes(kind) ? 'to_mac' : 'to_phone')
    if (kind === 'place') h.n = 1
    const f = kind === 'hello' ? (await sealHello(a, h)).frame : await seal(a, h, kind, encode('marker'))
    expect(new TextDecoder().decode(f.subarray(2, start(f)))).toBe(JSON.stringify(h))
    expect(f.length).toBe(4096)
    if (kind !== 'hello') expect((await open(b, f, h.way)).kind).toBe(kind)
  }
})

test('the_phones_key_cant_be_copied_out', async () => {
  const [a, b] = await pairs()
  const restored = structuredClone(a)
  for (const k of [restored.mine, restored.mySign]) {
    expect(k.privateKey.extractable).toBe(false)
    expect(await crypto.subtle.exportKey('jwk', k.privateKey).then(() => false, () => true)).toBe(true)
  }
  const f = await seal(restored, head(a, 'to_mac'), 'mail', random())
  expect((await open(b, f, 'to_mac')).kind).toBe('mail')
})

test('mail_without_the_phones_signature_is_refused', async () => {
  const [a, b] = await pairs()
  for (const kind of ['mail', 'place'] as const) {
    const h = head(a, 'to_mac')
    if (kind === 'place') h.n = 1
    const f = await seal(a, h, kind, random())
    await open(b, f, h.way)
    await refused(b, f.slice(0,-64), h.way)
    const wrong = { ...a, mySign: (await keys()).mySign }
    await refused(b, await seal(wrong, h, kind, random()), h.way)
  }
})

test('the_same_text_sealed_twice_has_another_key', async () => {
  const [a] = await pairs()
  const first = await seal(a, head(a, 'to_phone'), 'step', encode('same'))
  const again = await seal(structuredClone(a), head(a, 'to_phone'), 'step', encode('same'))
  const i = start(first)
  expect(first.slice(i,i+65).some((x,j) => x !== again[i+j])).toBe(true)
  expect(first.slice(i+65).some((x,j) => x !== again[i+65+j])).toBe(true)
})

test('a_hello_for_a_paired_box_is_refused', async () => {
  const [phone, mac] = await pairs()
  const h = head(phone, 'to_mac')
  const { frame, digits } = await sealHello(phone, h)
  const got = await openHello(mac.mine, mac.secret, mac.mailbox, frame)
  expect(/^\d{6}$/.test(digits) && got.digits === digits).toBe(true)
  await refused(mac, frame, h.way)
  await expect(seal(phone, h, 'hello', random())).rejects.toThrow()
  h.n = 1
  const next = random()
  const grant = await seal(mac, { ...h, way: 'to_phone' }, 'place', next)
  const { text } = await open(phone, grant, 'to_phone')
  const answer = await seal({ ...phone, secret: text }, h, 'place', new Uint8Array())
  await refused(mac, answer, h.way)
  await open({ ...mac, secret: next }, answer, h.way)
  await expect(openHello(mac.mine, next, mac.mailbox, frame)).rejects.toThrow()
})

async function unusual(a: Pair, json: string, tag: number) {
  const aad = encode(json)
  const ctx = await suite.createSenderContext({
    senderKey: a.mine, recipientPublicKey: a.theirs, info: encode('nonlinear phone 1'),
    psk: { id: encode(a.mailbox), key: a.secret },
  })
  const frame = new Uint8Array(4096)
  new DataView(frame.buffer).setUint16(0, aad.length)
  frame.set(aad, 2)
  frame.set(new Uint8Array(ctx.enc), start(frame))
  const plain = new Uint8Array(4096-start(frame)-65-16).fill(32)
  plain.set([tag,0,0,0,0])
  frame.set(new Uint8Array(await ctx.seal(plain,aad)), start(frame)+65)
  return frame
}

test('the_head_is_used_as_it_came', async () => {
  const [a,b] = await pairs()
  const h = head(a, 'to_phone')
  const f = await unusual(a, JSON.stringify({ extra: true, ...h }, null, 2), 3)
  const got = await open(b, f, h.way)
  expect(got.kind).toBe('step')
  expect(got.head).toMatchObject(h)
})

test('a_broken_frame_is_refused_and_never_crashes', async () => {
  const [a,b] = await pairs()
  const h = head(a, 'to_phone')
  const json = JSON.stringify(h)
  for (const f of [new Uint8Array(10), new Uint8Array(65537).fill(255),
    await unusual(a, json.replace('{', '{"n":3,'), 3),
    await unusual(a, json.replace('{', '{"\\u006e":3,'), 3),
    await unusual(a, json, 255)]) await refused(b, f, h.way)
  for (let i = 0; i < 32; i++) {
    await refused(b, crypto.getRandomValues(new Uint8Array(i*257)), h.way)
  }
})

test('the_head_must_be_an_object', async () => {
  const [a, b] = await pairs()
  const fields = [1, a.mailbox, 'to_phone', 7, 3, [1, 1], false]
  await refused(b, await unusual(a, JSON.stringify(fields), 3), 'to_phone')
})
