import { expect, test, vi } from 'vitest'
import { assignments, asksForOpinion } from './ask.tsx'
import { cssOf } from './frames.ts'
import { chosen, editValue, entries, projectLook, review, type Entry } from './look-values.ts'
import { checkedParts, designOf, fromCSS, fromDesign, palette } from './read-look.ts'

test('a second file can add dark values and has to compete with a different value, even in the same file', () => {
  const first = fromCSS('day.css', { values: [['--accent', '#123', false], ['--space-row', '8px', false], ['--size-body', '1rem', false]], left_out: [], html: null })
  const more = fromCSS('night.css', { values: [['--accent', 'rgb(255, 255, 255)', true], ['--space-row', '12px', true],
    ['--size-body', '16px', false], ['--size-body', '14px', false], ['--size-body', '14px', false], ['--other', '#aaa', true],
    ['--not-color', 'var(--accent)', false]], left_out: ['@import "elsewhere";'], html: null })
  const result = review(first.rows, more)
  expect(result.left).toHaveLength(3)
  expect(result.choices.map(({ id }) => id)).toEqual(['size-body/value/sizes'])
  expect(result.choices[0]?.options.map((one) => one.value)).toEqual(['1rem', '16px', '14px'])
  const picks = new Map<string, Entry>()
  for (const { id, options } of result.choices) if (options[2]) picks.set(id, options[2])
  const look = projectLook(chosen(result, picks))
  expect(cssOf(look, true)).toContain('--space-row:12px')
  expect(cssOf(look, false)).toContain('--space-row:8px')
  expect(look.sizes[0]?.value).toBe('14px')
  const accent = entries(look)[0]
  if (!accent) throw new Error('No accent')
  expect(accent.source).toEqual(['day.css', '--accent'])
  expect(accent.dark_source).toEqual(['night.css', '--accent'])
  expect(editValue(accent, true, '#fff')).toEqual({ kind: 'colors', name: 'accent', value: '#123', dark: '#fff', source: accent.source })
  expect(first.rows[0]?.dark).toBeUndefined()
  const scale = fromCSS('layout.css', { values: [['--space-2', '8px', false], ['--card-radius', '4px', false]], left_out: [], html: null })
  const clash = review([{ kind: 'colors', name: 'space-2', value: '#aaa' }], scale)
  expect(clash.choices.map(({ side }) => side)).toEqual(['kind'])
  const chosenScale = scale.rows[0]
  if (!chosenScale) throw new Error('No spacing scale')
  const picked = chosen(clash, new Map([['space-2/kind', chosenScale]]))
  expect(cssOf(projectLook(picked), false)).toContain('--space-2:8px;--corner-card:4px')
})

test('the supported DESIGN.md sections round trip without turning HTML into Markdown or inventing a dark color', async () => {
  vi.stubGlobal('CSS', { supports: () => true })
  try {
    const look = projectLook([
      { kind: 'colors', name: 'accent', value: '#abcdef', usage: 'Width < 320 or > 960' },
      { kind: 'fonts', name: 'body', value: '"Book", serif', dark: 'sans-serif', usage: 'See https://example.org' },
      { kind: 'sizes', name: 'label', value: '1rem', dark: '15px', usage: '"Small" | "Large"\nOne \\ two' },
      { kind: 'spacing', name: 'button', value: '8px' },
      { kind: 'corners', name: 'card', value: '16px', dark: '0' },
      { kind: 'shadows', name: 'card', value: '0 2px 4px #0002' },
      { kind: 'logos', name: 'main', value: 'data:image/png;base64,AAAA' },
      { kind: 'parts', name: 'next', value: '<button>Next</button>\n<!-- ## Colors -->', usage: 'At the end.\nOnce per page.' },
    ])
    const file = designOf(look)
    const read = fromDesign('DESIGN.md', file + '\n## Other\n- image: url(elsewhere)\n')
    expect(read.left).toHaveLength(2)
    const example = fromDesign('DESIGN.md', '## Colors\n- accent: `#abc`\n\n~~~\n- example: #123\n~~~\n> - quoted: #def')
    expect(example.rows.map((one) => one.name)).toEqual(['accent'])
    expect(example.left).toHaveLength(4)
    const merged = projectLook(review([], read).rows)
    expect(designOf(merged)).toBe(file)
    expect(entries(merged).map((one) => one.usage)).toEqual(entries(look).map((one) => one.usage))
    expect(merged.colors[0]?.dark).toBe('')
    expect(cssOf(merged, true)).toContain('--corner-card:0')
    expect(cssOf(merged, true)).not.toContain('button>')
    const sections = fromDesign('DESIGN.md', [
      '## Colors', '- accent: #fff', '## Dark colors', '- accent: #123',
      '## Sizes', '- label: 12px', '  Use: https://example.org', '- label: 14px',
      '  - nested: 20px', '    Dark: 22px', '- bad**name: 10px', '### Other', '- ignored: 24px',
    ].join('\n'))
    const reviewed = review([], sections)
    expect(reviewed.rows).toMatchObject([{ name: 'accent', value: '#fff', dark: '#123' }, { name: 'label', value: '12px' }])
    expect(reviewed.rows[1]?.dark).toBeUndefined()
    expect(reviewed.choices[0]?.options.map((one) => one.value)).toEqual(['12px', '14px'])
    expect(reviewed.left.map((line) => line.split(' · ').at(-1))).toEqual([
      'Use: https://example.org', '- nested: 20px', 'Dark: 22px', 'bad**name: 10px', '### Other', '- ignored: 24px',
    ])
    // What the core would refuse is left out here already, by its name, and holds up nothing else.
    const odd = fromCSS('odd.css', { values: [
      ['--shadow-card', '0 1px 2px #0002,\n    inset 0 4px 8px -1px rgb(0 0 0 / .1)', false],
      ['--shadow-new', '0 1px 2px oklch(0 0 0 / .1)', false], ['--shadow-wide', '0 1vw red', false],
      ['--font-weight', 'bold', false], ['--font-odd', `'"' , "`, false], ['--font-code', '"Book Mono",\n  monospace', false],
    ], left_out: [], html: null })
    expect(odd.rows.map(({ name, value }) => [name, value])).toEqual([['card', '0 1px 2px #0002, inset 0 4px 8px -1px rgb(0 0 0 / .1)'], ['code', '"Book Mono", monospace']])
    expect(odd.left).toHaveLength(4)
    const clean = await checkedParts(read.rows, () => Promise.resolve({ html: '<button>Next</button>', left_out: ['comment'], values: [] }))
    expect(clean.left).toHaveLength(1)
    expect(clean.rows.at(-1)?.value).toBe('<button>Next</button>')
    await expect(checkedParts(read.rows, () => Promise.reject(new Error('Invalid HTML')))).rejects.toThrow('Invalid HTML')
    expect(palette(new Uint8ClampedArray([0, 0, 0, 0, 1, 2, 3, 255, 4, 5, 6, 128, 1, 2, 3, 255]))).toEqual(['#010203', '#04050680'])
  } finally {
    vi.unstubAllGlobals()
  }
})

test('every agent gets an opinion request even with only one viewpoint, and every selected viewpoint has someone', () => {
  const people = ['agent-a', 'agent-b']
  const all = assignments(people, ['styles'])
  expect(all.map(({ who }) => who)).toEqual(people)
  expect(all.every(({ text }) => asksForOpinion(text) && text.includes('notes only'))).toBe(true)
  expect(assignments(people, ['first', 'keys', 'small'])).toHaveLength(3)
  expect(assignments([], ['styles'])).toEqual([])
  expect(assignments(people, [])).toEqual([])
})
