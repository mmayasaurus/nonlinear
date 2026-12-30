import { cpuUsage } from 'node:process'
import { inspect } from 'node:util'
import { OKLCH, sRGB, to } from 'colorjs.io/fn'
import { describe, expect, test, vi } from 'vitest'
import { atMost } from '../../scripts/slower.ts'
import { blocksIn } from './blocks.ts'
import { contrast, partsOf } from './contrast.ts'
import { changed, chosen, derive, isDark, type Own } from './derive.ts'
import { fix, otherSide } from './fix.ts'
import { colors, type Color, type Colors } from './palettes.ts'
import { rules, under } from './rules.ts'
import sheet from './themes.css?raw'

// Thousands of fixes take a second or two, and on a busy Mac many times that.
vi.setConfig({ testTimeout: 60_000 })

const blocks = [...blocksIn(sheet)].map(([name, base]) => ({ name, base }))
const block = (name: string) => blocksIn(sheet).get(name) as Colors

const surfaces: readonly Color[] = ['side', 'panel', 'card', 'well', 'sel', 'soft']
const workedOut = colors.filter((color) => !chosen.includes(color))

/** Only these of what was changed. */
const only = (which: readonly Color[], own: Own): Own =>
  Object.fromEntries(which.flatMap((color) => (own[color] ? [[color, own[color]]] : [])))

/** Numbers from 0 to 1 that look like chance and are the same each time. */
function numbers(seed: number) {
  let at = seed
  return () => {
    at = (at + 0x6d2b79f5) | 0
    let one = Math.imul(at ^ (at >>> 15), 1 | at)
    one = (one + Math.imul(one ^ (one >>> 7), 61 | one)) ^ one
    return ((one ^ (one >>> 14)) >>> 0) / 2 ** 32
  }
}
const anyColor = (next: () => number) => `#${Math.floor(next() * 0x1000000).toString(16).padStart(6, '0')}`
const gray = (part: number) => `#${part.toString(16).padStart(2, '0').repeat(3)}`

interface Given {
  name: string
  base: Colors
  own: Own
}

/** Colors that nobody would choose: all nine, some of them, or all seventeen, as they could stand
    in a look that somebody else wrote. Each over another theme. */
function sets(count: number, seed: number): Given[] {
  const next = numbers(seed)
  return Array.from({ length: count }, (_, i) => {
    const which = [chosen, chosen.filter(() => next() < 0.35), colors][i % 3] ?? chosen
    const own = Object.fromEntries(which.map((color) => [color, anyColor(next)]))
    return { ...(blocks[Math.floor(next() * blocks.length)] ?? { name: '', base: block('fleece-light') }), own }
  })
}

/** What a set is called in a failure, so that it can be tried again. */
const said = ({ name, own }: Pick<Given, 'name' | 'own'>) => inspect({ name, own }, { breakLength: Infinity })

const lch = (color: string) => {
  const [r = 0, g = 0, b = 0] = partsOf(color).map((part) => part / 255)
  const [lightness, strength, hue] = to({ space: sRGB, coords: [r, g, b], alpha: 1 }, OKLCH).coords
  return { lightness: lightness ?? 0, strength: strength ?? 0, hue: hue ?? 0 }
}

/** How many degrees lie between the hues of two colors. A color has whole steps only, 0 to 255. So
    one that is almost gray, or almost black, can't keep its hue exactly: it isn't asked. */
function turned(one: string, other: string): number {
  const spread = (color: string) => Math.max(...partsOf(color)) - Math.min(...partsOf(color))
  if (Math.min(spread(one), spread(other)) < 40) return 0
  const apart = Math.abs(lch(one).hue - lch(other).hue) % 360
  return Math.min(apart, 360 - apart)
}

/** How far two colors are apart in red, green or blue, whichever is most. */
const offBy = (one: string, other: string) => Math.max(...partsOf(one).map((part, i) => Math.abs(part - (partsOf(other)[i] ?? 0))))

/** The colors that break a rule. Of a background and what is on it, it is what is on it. */
const faint = (all: Colors) =>
  new Set(under(all).map(({ rule: { text, on } }) => (surfaces.includes(text) ? on : text)))

/** How long the processor worked for this, in milliseconds. While others have it, that doesn't count. */
function worked(what: () => void): number {
  const from = cpuUsage()
  what()
  const { user, system } = cpuUsage(from)
  return (user + system) / 1000
}

/** One set, before it was fixed and after. */
function tried({ name, base, own: was }: Given) {
  let got = { own: was, moved: [] as Color[], surfaces: false }
  const took = worked(() => {
    got = fix(base, was)
  })
  return { ...got, name, base, was, took, before: derive(base, was), after: derive(base, got.own) }
}

const night = process.env['NIGHT'] === '1'
const fixed = sets(night ? 2000 : 200, 1).map(tried)

/** Here the text gets another shade on the backgrounds that follow it, and on those the first one
    again. So these backgrounds can be kept as they are: almost what would be worked out. */
const toAndFro = (
  [
    ['madder-light', { side: '#bc6b37', prog: '#fa71db' }],
    ['madder-light', { side: '#b56f23', acc: '#9e76e2', rev: '#b812e9', done: '#ba9b5e' }],
    // If they had to follow once more, the sidebar or the page would have to move.
    ['fleece-dark', { panel: '#60588b' }],
    ['fleece-dark', { side: '#85823b', panel: '#beb4ed' }],
  ] as const
).map(([name, own]) => tried({ name, base: block(name), own }))

test('the built-in palettes keep every rule, and nothing in them changes', () => {
  for (const { name, base } of blocks) expect(fix(base, {}), name).toEqual({ own: {}, moved: [], surfaces: false })
})

describe('any colors at all', () => {
  test('come out readable', () => {
    const bad = fixed.filter(({ after }) => under(after).length > 0)
    expect(bad.map(({ name, was }) => said({ name, own: was }))).toEqual([])
  })

  test('it says exactly what has moved, and whether a background had to', () => {
    for (const { name, base, was, own, before, after, moved, surfaces: isBackground } of [...fixed, ...toAndFro]) {
      const set = said({ name, own: was })
      expect(moved, set).toEqual(colors.filter((color) => before[color] !== after[color]))
      if (isBackground) continue
      // If none had to, each background is still what was chosen, or what is worked out by itself.
      const byItself = derive(base, { ...only(chosen, own), ...only(workedOut, was) })
      for (const color of surfaces) {
        const isKept = own[color] !== undefined && was[color] === undefined
        if (isKept) expect(offBy(after[color], byItself[color]), `${color} in ${set}`).toBeLessThanOrEqual(16)
        else expect(after[color], `${color} in ${set}`).toBe(byItself[color])
      }
    }
  })

  test('it says that a background had to move only if one had to', () => {
    for (const { name, base, was, own, surfaces: isBackground } of [...fixed, ...toAndFro]) {
      // The new words and marks, on backgrounds as they were chosen or are worked out by themselves.
      const words = colors.filter((color) => !surfaces.includes(color))
      const still = derive(base, { ...only(surfaces, was), ...only(words, own) })
      if (under(still).length === 0) expect(isBackground, said({ name, own: was })).toBe(false)
    }
    for (const { was, own, surfaces: isBackground } of toAndFro) {
      expect(isBackground).toBe(false)
      expect({ side: own.side, panel: own.panel }).toEqual({ side: was.side, panel: was.panel })
    }
  })

  test('fixing twice is fixing once', () => {
    for (const { base, own } of fixed) expect(fix(base, own)).toEqual({ own, moved: [], surfaces: false })
  })

  test('a readable color that was chosen by hand moves only if nobody could read it any more', () => {
    let looked = 0
    for (const { name, was, before, after, own, surfaces: isBackground } of fixed) {
      // If a background had to move, what was on it can have become unreadable.
      if (isBackground) continue
      const bad = faint(before)
      for (const color of chosen) {
        if (was[color] === undefined || bad.has(color)) continue
        looked++
        if (own[color] === was[color]) continue
        // Exactly as it was, it would break a rule beside what the others have become.
        expect(under({ ...after, [color]: before[color] }), `${color} in ${said({ name, own: was })}`).not.toEqual([])
      }
    }
    expect(looked).toBeGreaterThan(fixed.length / 2)
  })

  test('if the accent moves, "waiting on you" goes along if they were one color', () => {
    let looked = 0
    for (const { name, was, before, after, moved } of fixed) {
      if (before.ask !== before.acc || !moved.includes('acc')) continue
      looked++
      expect(after.ask, said({ name, own: was })).toBe(after.acc)
    }
    expect(looked).toBeGreaterThan(fixed.length / 4)
  })

  test('a fixed color keeps its hue', () => {
    let looked = 0
    for (const { name, was, before, after, moved } of fixed) {
      for (const color of moved) {
        // Backgrounds and lines are mixed from others. And words on a button turn black or white.
        if (surfaces.includes(color) || color === 'line' || color === 'onacc') continue
        looked++
        expect(turned(before[color], after[color]), `${color} in ${said({ name, own: was })}`).toBeLessThan(3)
      }
    }
    expect(looked).toBeGreaterThan(fixed.length / 2)
  })

  test('somebody goes on choosing after a fix, and it comes out readable again', () => {
    const next = numbers(2)
    for (const { base, own } of fixed.slice(0, 200)) {
      let now = own
      for (let i = 0; i < 3; i++) {
        const color = chosen[Math.floor(next() * chosen.length)] ?? 'acc'
        now = fix(base, changed(now, color, anyColor(next))).own
        expect(under(derive(base, now))).toEqual([])
      }
    }
  })
})

test('three pale colors get as dark as they have to be, and no darker', () => {
  // The drawing "3 colors can’t be read well".
  const own = {
    side: '#e9ddfb', panel: '#fbf7ff', ink: '#2b1b4a', rev: '#2460b7', check: '#8e44a3', stuck: '#ba2b28',
    acc: '#b497ee', prog: '#edb23a', done: '#7ccb9b',
  }
  const got = fix(block('fleece-light'), own)
  const after = derive(block('fleece-light'), got.own)
  expect(got.surfaces).toBe(false)
  // The quiet text is worked out, and its bars in charts were too pale. The words on a button were
  // black, and on a darker accent they have to be white. The quiet ground has a little of the accent.
  expect(got.moved).toEqual(['mut', 'acc', 'onacc', 'soft', 'prog', 'done', 'ask'])
  expect(got.own).toMatchObject({ side: own.side, panel: own.panel, ink: own.ink, rev: own.rev, check: own.check, stuck: own.stuck })
  for (const color of ['acc', 'prog', 'done'] as const) {
    const least = Math.min(...(['side', 'panel', 'card', 'well'] as const).map((on) => contrast(after[color], after[on])))
    expect(least, color).toBeGreaterThanOrEqual(4.5)
    expect(least, color).toBeLessThan(4.65)
  }
  expect(after.onacc).toBe('#ffffff')
})

test('a readable text can have to move after a mark, but hardly', () => {
  // "Done" can't be read on this green, and gets darker. So its bar in the calendar gets darker too,
  // and the brown words on that would have 4.42 where they had 4.84. The red gets darker as well,
  // because it also stands on the soft ground, and so does its bar.
  const base = block('marigold-light')
  const own = { panel: '#66ee92', ink: '#6b3e1c', prog: '#0c38e5', done: '#db3a3e' }
  expect([...faint(derive(base, own))]).not.toContain('ink')
  const got = fix(base, own)
  expect(got.moved).toContain('done')
  expect(got.own.ink).toBe('#683b19')
  expect(under({ ...derive(base, got.own), ink: own.ink }).map(({ rule }) => rule.what)).toEqual(['ink on a bar of done', 'ink on a bar of stuck'])
})

test('4.499 is not enough', () => {
  const base = block('fleece-light')
  const own = { side: '#ffffff', panel: '#ffffff', card: '#ffffff', well: '#ffffff', sel: '#ffffff', prog: '#9a6c5a' }
  expect(contrast(own.prog, '#ffffff')).toBeGreaterThan(4.499)
  const got = fix(base, own)
  expect(got.moved).toEqual(['prog'])
  expect(contrast(got.own.prog ?? '', '#ffffff')).toBeGreaterThanOrEqual(4.5)
})

test('one accent stays one color, also if it can’t be read in one of its two places only', () => {
  const base = block('fleece-light')
  // "Waiting on you" can be read wherever it stands. Links have the same color and can't, on a
  // chosen line.
  const own = { acc: '#5a55c8', soft: '#ccd0e0' }
  const bad = under(derive(base, own)).map(({ rule }) => rule.what)
  expect(bad).toContain('acc on soft')
  expect(bad.filter((what) => what.includes('ask'))).toEqual([])
  const after = derive(base, fix(base, own).own)
  expect(under(after)).toEqual([])
  expect(after.ask).toBe(after.acc)

  const next = numbers(6)
  for (let i = 0; i < 300; i++) {
    const { name, base } = blocks[i % blocks.length] ?? { name: '', base: block('fleece-light') }
    const mine: Own = Object.fromEntries([...chosen.filter(() => next() < 0.35), 'acc', 'well'].map((color) => [color, anyColor(next)]))
    const all = derive(base, fix(base, mine).own)
    expect(all.ask, said({ name, own: mine })).toBe(all.acc)
  }
})

describe('what is worked out follows the text and the accent', () => {
  const pages: Own[] = [
    { panel: '#1a1a1a' }, // light on dark
    { panel: '#1a1a1a', side: '#151515' },
    { panel: '#ffffff' }, // dark on light
    { panel: '#ffffff', side: '#f0f0f0' },
    { panel: '#fdf6e3', ink: '#fdf6e3' }, // both the same
    { panel: '#202020', side: '#202020', ink: '#202020', acc: '#202020' },
    { acc: '#ffffff' },
    { acc: '#1c2023' },
  ]
  const each = pages.flatMap((own) => blocks.map(({ name, base }) => ({ name, base, own })))

  test('a color that no rule asks about is never kept from before', () => {
    const asked = new Set(rules.flatMap(({ text, on, over = on }) => [text, on, over]))
    const free = workedOut.filter((color) => !asked.has(color))
    expect(free).toEqual(['line'])
    const got = [
      ...each.map(({ name, base, own }) => ({ name, own, got: fix(base, own).own })),
      ...fixed.map(({ name, was, own }) => ({ name, own: was, got: own })),
    ]
    for (const { name, own, got: one } of got) {
      for (const color of free) {
        expect(one[color], `${color} in ${said({ name, own })}`).toBe(own[color])
      }
    }
  })

  test('lines, the chosen row and quiet grounds can still be seen', () => {
    for (const { name, base, own } of each) {
      const all = derive(base, fix(base, own).own)
      const set = said({ name, own })
      // In the twelve sides as they were drawn these have 1.32, 1.12, 1.03 and 1.15 at least. The
      // grounds may be weaker where the sidebar had to come closer to the page.
      expect(contrast(all.line, all.panel), `line in ${set}`).toBeGreaterThan(1.15)
      expect(contrast(all.sel, all.side), `sel in ${set}`).toBeGreaterThan(1.05)
      // Its shade is a little of the text over the sidebar, on a moved sidebar too.
      expect(contrast(all.sel, all.ink), `sel in ${set}`).toBeLessThan(contrast(all.side, all.ink))
      expect(contrast(all.well, all.panel), `well in ${set}`).toBeGreaterThan(1.02)
      expect(contrast(all.soft, all.panel), `soft in ${set}`).toBeGreaterThan(1.07)
    }
  })

  test('a line that somebody chose stays', () => {
    const own = { panel: '#1a1a1a', line: '#ff0000' }
    expect(fix(block('fleece-light'), own).own.line).toBe('#ff0000')
  })
})

test('what is only worked out isn’t said', () => {
  const base = block('fleece-light')
  // Black words on a pale button. On the darker one white ones come by themselves, and so they
  // needn't stand there. Nor does what was there already.
  expect(fix(base, { acc: '#b497ee' }).own).not.toHaveProperty('onacc')
  expect(fix(base, { acc: '#b497ee', onacc: '#ffffff' }).own).not.toHaveProperty('onacc')
  expect(fix(base, { acc: '#b497ee', onacc: '#FFFFFF' }).own).not.toHaveProperty('onacc')
  // Where nothing has to be mended, nothing is tidied up either.
  const fine = { acc: '#2E4A86', onacc: '#ffffff' }
  expect(fix(base, fine)).toEqual({ own: fine, moved: [], surfaces: false })
})

describe('where nothing can be read at first', () => {
  test('a white page beside a black sidebar', () => {
    const own = { side: '#000000', panel: '#ffffff' }
    const { own: got, surfaces: isBackground, moved } = fix(block('fleece-light'), own)
    expect(under(derive(block('fleece-light'), got))).toEqual([])
    expect(isBackground).toBe(true)
    expect(moved).toContain('side')
    // The page is what somebody looks at most. It stays, and the sidebar is still another gray.
    expect(got.panel).toBe('#ffffff')
    expect(contrast(got.side ?? '', '#ffffff')).toBeGreaterThan(1.2)
  })

  test('a page that somebody chose stays if the other backgrounds can move instead', () => {
    // Let the page go by a hundredth, and the sidebar could stay. But the page is what was asked for.
    const { own: got, moved } = fix(block('fleece-light'), { panel: '#74905f' })
    expect(got.panel).toBe('#74905f')
    expect(moved).toContain('side')
  })

  test('if the page has to go anyway, it goes a little further rather than take the sidebar along', () => {
    const base = block('fleece-dark')
    const { own: got } = fix(base, { panel: '#676767' })
    expect(got.panel).not.toBe('#676767')
    expect(derive(base, got).side).toBe(base.side)
  })

  test('grays across the scale as the page', () => {
    for (const name of ['fleece-light', 'fleece-dark']) {
      const base = block(name)
      const pages = Array.from({ length: 256 }, (_, part) => part)
        .filter((part) => night || part % 10 === 0 || part === 255)
      const got = pages.map((part) => {
        const panel = gray(part)
        return { part, panel, ...fix(base, { panel }) }
      })
      for (const { panel, own } of got) expect(under(derive(base, own)), panel).toEqual([])
      // Only near the middle, where neither black nor white is much better, does the page itself move.
      const gone = got.flatMap(({ panel, own, part }) => (own.panel === panel ? [] : [part]))
      expect(Math.min(...gone)).toBeGreaterThan(90)
      expect(Math.max(...gone)).toBeLessThan(145)
      for (const { panel, own } of got) {
        const far = Math.abs(lch(panel).lightness - lch(own.panel ?? '').lightness)
        expect(far, panel).toBeLessThan(0.1)
        // Not everything becomes one gray: somebody still sees where a card or the sidebar ends.
        const { panel: page, card, side, sel } = derive(base, own)
        expect(new Set([page, card, side, sel]).size, panel).toBeGreaterThan(1)
      }
    }
  })

  test('text in the color of the page, and everything in one color', () => {
    const base = block('fleece-light')
    const own = { panel: '#fdf6e3', ink: '#fdf6e3' }
    const got = fix(base, own)
    expect(under(derive(base, got.own))).toEqual([])
    expect(got.own.panel).toBe('#fdf6e3')
    expect(got.surfaces).toBe(false)
    for (const one of ['#000000', '#ffffff', '#757575', '#ff0000', '#00ff00', '#0000ff']) {
      const all = Object.fromEntries(chosen.map((color) => [color, one]))
      expect(under(derive(base, fix(base, all).own)), one).toEqual([])
    }
  })
})

test('how a color is written makes no difference', () => {
  const own = { panel: '#FBF7FF', prog: '#EDB23A', rev: '#2460B7' }
  const got = fix(block('fleece-light'), own)
  expect(got.moved).not.toContain('panel')
  expect(got.moved).not.toContain('rev')
  expect(got.own).toMatchObject({ panel: '#FBF7FF', rev: '#2460B7' })
})

test('light and dark never touch each other', () => {
  const [light, dark] = [block('fleece-light'), block('fleece-dark')]
  const own = Object.freeze({ light: Object.freeze({ acc: '#f0e0a0' }), dark: Object.freeze({ acc: '#302010' }) })
  const alone = fix(dark, own.dark)
  fix(light, own.light)
  expect(fix(dark, own.dark)).toEqual(alone)
  expect(alone.own.acc).not.toBe(fix(light, own.light).own.acc)
  expect(own).toEqual({ light: { acc: '#f0e0a0' }, dark: { acc: '#302010' } })
})

describe('the other side', () => {
  const themes = [...new Set(blocks.map(({ name }) => name.replace(/-(light|dark)$/, '')))]

  test.each([['light', 'dark'], ['dark', 'light']])('a %s side gets a %s one in the same colors, and it can be read', (from, side) => {
    const next = numbers(from === 'light' ? 3 : 4)
    for (let i = 0; i < (night ? 500 : 50); i++) {
      const theme = themes[i % themes.length] ?? 'fleece'
      const some = chosen.filter(() => i % 2 === 0 || next() < 0.4)
      const own: Own = Object.fromEntries(some.map((color) => [color, anyColor(next)]))
      const base = block(`${theme}-${side}`)
      const other = otherSide(base, own)
      const all = derive(base, other)
      const set = said({ name: `${theme}-${side}`, own })
      expect(under(all), set).toEqual([])
      expect(isDark(all.panel), set).toBe(side === 'dark')
      for (const color of chosen) {
        const mine = own[color]
        if (mine === undefined) continue
        expect(other[color], set).toBeDefined()
        expect(turned(mine, all[color]), `${color} in ${set}`).toBeLessThan(3)
      }
    }
  })

  test('only what was changed comes along', () => {
    const base = block('fleece-dark')
    expect(otherSide(base, {})).toEqual({})
    // What a fix had to work out for one side says nothing about the other.
    const other = otherSide(base, { acc: '#a0127c', card: '#eeeeee', mut: '#444444' })
    expect(Object.keys(other)).toEqual(['acc'])
    expect(derive(base, other).panel).toBe(base.panel)
  })
})

test('one fix takes less than 50 milliseconds', () => {
  // On a busy Mac everything takes longer, sometimes many times as long, and never less. So one
  // quick try shows that a fix is quick, and a slow one shows nothing: then it is tried again.
  const hardest = [...fixed].sort((a, b) => b.took - a.took).slice(0, 20)
  for (const { name, base, was } of hardest) {
    let quickest = Infinity
    for (let i = 0; i < 100 && quickest >= atMost(50); i++) {
      quickest = Math.min(quickest, worked(() => fix(base, was)))
    }
    expect(quickest, said({ name, own: was })).toBeLessThan(atMost(50))
  }
})

test('every rule has something in it that can be moved', () => {
  for (const { what, text, on } of rules) expect(surfaces.includes(text) && surfaces.includes(on), what).toBe(false)
})
