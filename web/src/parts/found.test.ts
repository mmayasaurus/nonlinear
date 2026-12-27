import { expect, test } from 'vitest'
import { pieces } from './found.tsx'

test('what was searched for is found in a text, wherever it is', () => {
  expect(pieces('Say why a claim ended', 'claim')).toEqual(['Say why a ', 'claim', ' ended'])
  expect(pieces('Claims expire', 'claim')).toEqual(['', 'Claim', 's expire'])
  expect(pieces('Match Linear’s labels in linear', ' linear ')).toEqual(['Match ', 'Linear', '’s labels in ', 'linear', ''])
  // Each word by itself, and the longest first.
  expect(pieces('A claim, and claims', 'claim claims a')).toEqual(['', 'A', ' ', 'claim', ', ', 'a', 'nd ', 'claims', ''])
  expect(pieces('Show it', '')).toEqual(['Show it'])
  expect(pieces('Show it', '  ')).toEqual(['Show it'])
  expect(pieces('Show it', 'other')).toEqual(['Show it'])
})

test('signs are only signs', () => {
  for (const typed of ['.*', '(', '[a-z]', '\\', '$', 'a|b', '-', '/', '?', '^']) {
    expect(pieces(`x ${typed} y`, typed), typed).toEqual(['x ', typed, ' y'])
    expect(pieces('xyz', typed), typed).toEqual(['xyz'])
  }
})
