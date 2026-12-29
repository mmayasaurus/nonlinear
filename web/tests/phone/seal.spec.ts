import { resolve } from 'node:path'
import { build } from 'vite'
import { expect, test } from '../nonlinear.ts'
import type { Pair } from '../../src/phone/seal.ts'

declare global {
  interface Window { phoneSeal: typeof import('../../src/phone/seal.ts') }
}

test('the_phones_key_cant_be_copied_out', async ({ page }) => {
  // There is no phone page yet. Give a local page the actual seal code.
  const result = await build({
    configFile: false, logLevel: 'silent',
    build: { write: false, lib: { entry: resolve('src/phone/seal.ts'), name: 'phoneSeal', formats: ['iife'] } },
  })
  const bundle = (Array.isArray(result) ? result[0] : result)
  if (!bundle || !('output' in bundle)) throw Error('No script for the test.')
  const script = bundle.output.find(file => file.type === 'chunk')
  if (!script) throw Error('No script for the test.')
  const url = 'http://127.0.0.1/phone-test'
  await page.route(url, route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Test</title>' }))
  await page.goto(url)
  await page.addScriptTag({ content: script.code })
  await page.evaluate(async () => {
    const a = await window.phoneSeal.keys()
    const b = await window.phoneSeal.keys()
    const secret = crypto.getRandomValues(new Uint8Array(32))
    const mailbox = 'a'.repeat(64)
    const phone = { ...a, theirs: b.mine.publicKey, theirSign: b.mySign.publicKey, secret, mailbox }
    const mac = { ...b, theirs: a.mine.publicKey, theirSign: a.mySign.publicKey, secret, mailbox }
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('pair')
      request.onupgradeneeded = () => request.result.createObjectStore('keys')
      request.onerror = () => { reject(Error('Could not open the test storage.')) }
      request.onsuccess = () => {
        const db = request.result
        const tx = db.transaction('keys', 'readwrite')
        tx.oncomplete = () => { db.close(); resolve() }
        tx.onabort = () => { reject(Error('Could not save the test keys.')) }
        tx.objectStore('keys').put({ phone, mac }, 1)
      }
    })
  })
  await page.reload()
  await page.addScriptTag({ content: script.code })
  const worked = await page.evaluate(async () => {
    const { phone, mac } = await new Promise<{phone: Pair; mac: Pair}>((resolve, reject) => {
      const request = indexedDB.open('pair')
      request.onerror = () => { reject(Error('Could not reopen the test storage.')) }
      request.onsuccess = () => {
        const db = request.result
        const read = db.transaction('keys').objectStore('keys').get(1)
        read.onerror = () => { reject(Error('Could not read the test keys.')) }
        read.onsuccess = () => { db.close(); resolve(read.result as {phone: Pair; mac: Pair}) }
      }
    })
    for (const key of [phone.mine.privateKey, phone.mySign.privateKey]) {
      if (key.extractable) return false
      for (const format of ['jwk', 'pkcs8'] as const) {
        try {
          await crypto.subtle.exportKey(format, key)
          return false
        } catch (e) {
          if (!(e instanceof DOMException && e.name === 'InvalidAccessError')) return false
        }
      }
    }
    const { open, seal } = window.phoneSeal
    const head = { v: 1, mailbox: phone.mailbox, fresh: false, n: 2, piece: [1, 1] as [number, number] }
    const mail = await seal(phone, { ...head, way: 'to_mac', series: 0 }, 'mail', new Uint8Array([7]))
    const sent = await open(mac, mail, 'to_mac')
    const reply = await seal(mac, { ...head, way: 'to_phone', series: 1 }, 'step', sent.text)
    return (await open(phone, reply, 'to_phone')).text[0] === 7
  })
  expect(worked).toBe(true)
})
