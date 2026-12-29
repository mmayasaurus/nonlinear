import { readFileSync, writeFileSync } from 'node:fs'
import { expect, test, vi } from 'vitest'
import type { Head } from '../wire/Head.ts'
import type { Kind } from '../wire/Kind.ts'
import type { Way } from '../wire/Way.ts'
import { checkDigits, digits, keys, open, openHello, seal, sealHello, suite, type Pair } from './seal.ts'

// Hundreds of messages are sealed and opened. On a busy Mac that takes more than the usual limit.
vi.setConfig({ testTimeout: 60_000 })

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
  ikmS?: string
  skEm?: string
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

function exampleHead(pair: Pair, row: Example, i: number) {
  const h = { ...head(pair, row.way), n: Math.max(i+1, 2) } // The first one is a hello, so it can't be 1.
  if (row.kind === 'place' || row.kind === 'check') {
    h.series = 0
    h.n = row.kind === 'place' && row.way === 'to_phone' ? 2 : 1
  }
  return h
}

// Keep the case descriptions in sealed.json. Each writer replaces only its own frames.
test.runIf(process.env['WRITE_SEALED'] === '1')('write_sealed_examples', async () => {
  const rows = fixture('sealed') as Example[]
  const v = (fixture('rfc9180') as Vector[])[1]
  if (!v?.ikmS || !v.skEm) throw Error('The second example is missing.')
  const point = hex(v.enc)
  const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64url')
  const signing = { name: 'ECDSA', namedCurve: 'P-256' }
  const key = { kty: 'EC', crv: 'P-256', d: b64(hex(v.skEm)), x: b64(point.slice(1,33)), y: b64(point.slice(33)) }
  const a = {
    mine: await suite.kem.deriveKeyPair(hex(v.ikmS)),
    theirs: (await suite.kem.deriveKeyPair(hex(v.ikmR))).publicKey,
    mySign: {
      publicKey: await crypto.subtle.importKey('raw', point, signing, true, ['verify']),
      privateKey: await crypto.subtle.importKey('jwk', key, signing, false, ['sign']),
    },
    theirSign: (await keys()).mySign.publicKey,
    secret: hex(v.psk), mailbox: 'a'.repeat(64),
  }
  let hello
  for (const [i,row] of rows.entries()) {
    if (row.from !== 'web') continue
    const h = exampleHead(a, row, i)
    delete row.check
    const body = Uint8Array.from({ length: row.size }, (_, j) => (i + j) & 255)
    const frame = row.kind === 'hello' ? await sealHello(a, h) : await seal(a, h, row.kind, body)
    if (row.kind === 'hello') hello = frame
    if (row.kind === 'check') {
      if (!hello) throw Error('The hello is missing.')
      row.check = await digits(hello, body)
    }
    row.frame = Buffer.from(frame).toString('base64')
  }
  writeFileSync(new URL('../../../crates/wire/fixtures/sealed.json', import.meta.url), JSON.stringify(rows, null, 2)+'\n')
})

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
  let hello
  for (const [i, row] of rows.entries()) {
    const frame = new Uint8Array(Buffer.from(row.frame, 'base64'))
    const h = exampleHead(receiver, row, i)
    if (row.kind === 'hello') {
      const got = await openHello(receiver.mine, receiver.secret, receiver.mailbox, frame)
      expect(got.head).toEqual(h)
      expect(row.check === undefined).toBe(true)
      hello = frame
      expect(Buffer.from(await crypto.subtle.exportKey('raw', got.theirs)).toString('hex') === v.pkSm).toBe(true)
      expect(Buffer.from(await crypto.subtle.exportKey('raw', got.theirSign)).toString('hex') === v.enc).toBe(true)
    } else {
      const got = await open(receiver, frame, row.way)
      expect(got.head).toEqual(h)
      expect(got.kind).toBe(row.kind)
      expect(got.text.length).toBe(row.size)
      expect(got.text.every((b, j) => b === ((i + j) & 255))).toBe(true)
      if (row.kind === 'check') {
        if (!hello) throw Error('The hello is missing.')
        expect(await checkDigits(receiver, hello, frame) === row.check).toBe(true)
      }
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
  for (const kind of ['hello', 'check', 'place', 'whole', 'step', 'mail', 'file', 'cancelled'] as const) {
    const h = head(a, ['hello', 'place', 'mail'].includes(kind) ? 'to_mac' : 'to_phone')
    if (kind === 'place' || kind === 'check') { h.n = 1; h.series = 0 }
    const f = kind === 'hello' ? await sealHello(a, h) : await seal(a, h, kind, kind === 'check' ? random() : encode('marker'))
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
  const frame = await sealHello(phone, h)
  await openHello(mac.mine, mac.secret, mac.mailbox, frame)
  await refused(mac, frame, h.way)
  await expect(seal(phone, h, 'hello', random())).rejects.toThrow()
  h.n = 1
  const next = random()
  const grant = await seal(mac, { ...h, way: 'to_phone', n: 2 }, 'place', next)
  const { text } = await open(phone, grant, 'to_phone')
  const answer = await seal({ ...phone, secret: text }, h, 'place', new Uint8Array())
  await refused(mac, answer, h.way)
  await open({ ...mac, secret: next }, answer, h.way)
  await expect(openHello(mac.mine, next, mac.mailbox, frame)).rejects.toThrow()
})

async function unusual(a: Pair, json: string | Uint8Array<ArrayBuffer>, tag: number,
  body = new Uint8Array(), size = 4096, fill = 32) {
  const aad = typeof json === 'string' ? encode(json) : json
  const ctx = await suite.createSenderContext({
    senderKey: tag === 0 ? undefined : a.mine, recipientPublicKey: a.theirs, info: encode('nonlinear phone 1'),
    psk: { id: encode(a.mailbox), key: a.secret },
  })
  const frame = new Uint8Array(size)
  new DataView(frame.buffer).setUint16(0, aad.length)
  frame.set(aad, 2)
  frame.set(new Uint8Array(ctx.enc), start(frame))
  const plain = new Uint8Array(size-start(frame)-65-16).fill(fill)
  plain[0] = tag
  new DataView(plain.buffer).setUint32(1, body.length)
  plain.set(body, 5)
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

test('a_good_seal_cannot_hide_a_bad_frame', async () => {
  const [a, b] = await pairs()
  const h = head(a, 'to_phone')
  const json = JSON.stringify(h)
  for (const [size, fill] of [[4096, 0], [8192, 32], [4095, 32]] as const) {
    await refused(b, await unusual(a, json, 3, undefined, size, fill), h.way)
  }
  const long = await unusual(a, json.padEnd(1000), 3)
  await open(b, long, h.way)
  new DataView(long.buffer).setUint16(0, 1001)
  await refused(b, long, h.way)
  const other = { ...h, mailbox: Buffer.from(random()).toString('hex') }
  for (const bad of [other, { ...h, series: -1 }, { ...h, series: 2**53 }, { ...h, piece: [3, 2] }]) {
    await refused(b, await unusual(a, JSON.stringify(bad), 3), h.way)
  }
  await expect(seal(a, other, 'step', random())).rejects.toThrow()
  const bytes = encode(json.replace('{', '{"x":"!",'))
  bytes[6] = 255
  await refused(b, await unusual(a, bytes, 3), h.way)
})

test('a_change_while_opening_cannot_change_the_frame', async () => {
  const [a,b] = await pairs()
  const f = await seal(a, head(a, 'to_phone'), 'step', random())
  const pending = open(b, f, 'to_phone')
  f.fill(0)
  expect((await pending).kind).toBe('step')
})

async function helloKeys(a: Pair) {
  const body = new Uint8Array(130)
  body.set(new Uint8Array(await crypto.subtle.exportKey('raw', a.mine.publicKey)))
  body.set(new Uint8Array(await crypto.subtle.exportKey('raw', a.mySign.publicKey)), 65)
  return body
}

test('an_empty_or_misplaced_hello_is_refused', async () => {
  const [a, b] = await pairs()
  const h = head(a, 'to_mac')
  const body = await helloKeys(a)
  const read = async (h: Head, keys: Uint8Array<ArrayBuffer>) => {
    const f = await unusual(a, JSON.stringify(h), 0, keys)
    return openHello(b.mine, b.secret, b.mailbox, f).then(() => true, () => false)
  }
  expect(await read(h, body)).toBe(true)
  expect(await read(h, new Uint8Array())).toBe(false)
  for (const bad of [{ ...h, n: 1 }, { ...h, series: 1 }, { ...h, fresh: true }, { ...h, piece: [1, 2] as [number, number] },
    { ...h, mailbox: Buffer.from(random()).toString('hex') }]) {
    expect(await read(bad, body)).toBe(false)
    await expect(sealHello(a, bad)).rejects.toThrow()
  }
})

test('both_public_keys_in_a_hello_start_with_04', async () => {
  const [a,b] = await pairs()
  const h = head(a, 'to_mac')
  const body = await helloKeys(a)
  for (const index of [0, 65]) {
    const bad = body.slice()
    bad[index] = 6 + ((body[index+64] ?? 0) & 1)
    const f = await unusual(a, JSON.stringify(h), 0, bad)
    expect(await openHello(b.mine, b.secret, b.mailbox, f).then(() => true, () => false)).toBe(false)
  }
})

test('only_the_seven_fields_are_counted_once', async () => {
  const [a,b] = await pairs()
  const h = head(a, 'to_phone')
  const json = JSON.stringify(h)
  await open(b, await unusual(a, json.replace('{', '{"x":1.0,"x":{"n":7},'), 3), h.way)
  for (const extra of ['"\\ud800":1', '"\\u006e":3']) {
    await refused(b, await unusual(a, json.replace('{', '{'+extra+','), 3), h.way)
  }
})

test('the_numbers_in_a_head_are_digits_alone', async () => {
  const [a,b] = await pairs()
  const json = JSON.stringify(head(a,'to_phone'))
  for (const n of ['7.0', '7e0', '-0', '1e-400', '9007199254740990.9']) {
    await refused(b, await unusual(a, json.replace(':7', ':'+n), 3), 'to_phone')
  }
  await refused(b, await unusual(a, json.replace('[1,1]', '[1,1.0]'), 3), 'to_phone')
})

test('another_version_is_reported_only_after_opening', async () => {
  const [a, b] = await pairs()
  const h = { ...head(a, 'to_phone'), v: 2 }
  const f = await unusual(a, JSON.stringify(h), 3)
  const result = await open(b, f, h.way).catch((e: unknown) => e)
  expect(result).toMatchObject({ name: 'OtherVersion', version: 2 })
  const hello = await unusual(a, JSON.stringify({ ...head(a, 'to_mac'), v: 2 }), 0, await helloKeys(a))
  await expect(openHello(b.mine, b.secret, b.mailbox, hello)).rejects.toMatchObject({ name: 'OtherVersion', version: 2 })
  f[1024] = (f[1024] ?? 0) ^ 1
  await refused(b, f, h.way)
})

test('the_digits_keep_their_leading_zeros', async () => {
  expect(await digits(encode('hello'), new Uint8Array(32).fill(46))).toBe('004878')
})

test('the_phone_waits_for_the_check_for_its_own_hello', async () => {
  const [phone, mac] = await pairs()
  const hello = await sealHello(phone, head(phone, 'to_mac'))
  expect(hello instanceof Uint8Array).toBe(true)
  const got = await openHello(mac.mine, mac.secret, mac.mailbox, hello)
  expect('digits' in got).toBe(false)
  const h = { ...head(mac, 'to_phone'), series: 0, n: 1 }
  const bytes = random()
  const check = await seal(mac, h, 'check', bytes)
  const sent = hello.slice()
  const pending = checkDigits(phone, sent, check)
  sent.fill(0)
  expect(await pending === await digits(hello, bytes)).toBe(true)
  const other = { ...phone, ...await keys() }
  await expect(checkDigits(other, await sealHello(other, head(other, 'to_mac')), check)).rejects.toThrow()
  for (const kind of ['step', 'cancelled'] as const) {
    await expect(checkDigits(phone, hello, await seal(mac, h, kind, bytes))).rejects.toThrow()
  }
  await expect(checkDigits(phone, hello, await seal(mac, { ...h, n: 2 }, 'check', bytes))).rejects.toThrow()
})

test('a_check_has_exactly_32_bytes', async () => {
  const [a,b] = await pairs()
  const h = { ...head(a, 'to_phone'), series: 0, n: 1 }
  const valid = await unusual(a, JSON.stringify(h), 7, random())
  expect((await open(b, valid, h.way)).kind).toBe('check')
  for (const size of [0, 31, 33]) {
    const body = new Uint8Array(size)
    await refused(b, await unusual(a, JSON.stringify(h), 7, body), h.way)
    await expect(seal(a, h, 'check', body)).rejects.toThrow()
  }
})
