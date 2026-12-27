// A short run of random courses, with seeds that stay the same. The long run is by hand:
// `node scripts/random/run.ts`, and its first lines say how.
import './clock.ts'
import { expect, test } from 'vitest'
import { run, tapeOf, usual, type How } from './course.ts'

/** Each kind of run, with seeds that once found something and some that never did. */
const kinds: [name: string, how: Partial<How>, steps: number, seeds: number[]][] = [
  ['as usual', {}, 150, [1, 37, 47, 131, 993, 1300]],
  ['as in the app, where each start has a new key', { alwaysNewKey: true }, 150, [1, 2, 37, 47, 1001]],
  ['no window closes', { closes: false }, 200, [1, 2, 3, 525, 635, 3156]],
  ['a draft is put away as AGENTS.md says', { plainThen: true, closes: false, backups: false, newKeys: false }, 120, [5000, 5012, 5022, 5033]],
  ['with cards that are dragged', { places: true }, 150, [10004, 10005, 10010, 10028, 10263]],
]

/** What isn't mended yet, by the names of the rules: the two ways in which something can go by
    itself to a server that came back with other data, when the window's key stays. In the app
    each start has a new key. */
const known = new Set(['other data'])

for (const [name, how, steps, seeds] of kinds) {
  test(`random courses, ${name}: nothing is lost, nothing is there twice, nothing waits for ever`, { timeout: 120_000 }, async () => {
    for (const seed of seeds) {
      const broken = await run(tapeOf(seed, steps), { ...usual, ...how })
      expect(broken.filter(({ rule }) => !known.has(rule)), `seed ${String(seed)}`).toEqual([])
    }
  })
}
