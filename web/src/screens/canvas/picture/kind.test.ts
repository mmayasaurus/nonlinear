import { expect, test } from 'vitest'
import { asPicture } from './kind.ts'

test('a picture is known by its first bytes, whatever somebody calls it', async () => {
  const kind = async (bytes: (string | Uint8Array<ArrayBuffer>)[], type = '') => (await asPicture(new Blob(bytes, { type }))).type
  expect(await kind([new Uint8Array([0x89]), 'PNG\r\n\x1a\n'])).toBe('image/png')
  expect(await kind([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'image/png')).toBe('image/jpeg')
  expect(await kind(['GIF89a'])).toBe('image/gif')
  expect(await kind(['RIFF1234WEBPVP8 '])).toBe('image/webp')
  expect(await kind(['\uFEFF<?xml version="1.0"?>\n<!-- made up -->\n<svg xmlns="http://www.w3.org/2000/svg"/>'])).toBe('image/svg+xml')
  expect(await kind(['<!doctype html><svg></svg>'], 'image/svg+xml')).toBe('')
  expect(await kind(['No picture'], 'image/png')).toBe('')
})
