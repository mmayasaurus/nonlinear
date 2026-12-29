import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { Icon } from './icon.tsx'
import { apart, icons, layersOf, type IconName } from './icons.ts'
import { IconsProvider, iconSets } from './ink.tsx'
import {
  FlagMark,
  flagKinds,
  Grip,
  LabelDot,
  Logo,
  pickedColors,
  PriorityMark,
  priorities,
  ProjectMark,
  StatusMark,
  statusKinds,
} from './marks.tsx'
import { ElsewherePortrait, faceNames, OurPortrait, Portrait } from './portraits.tsx'

const names = Object.keys(icons) as IconName[]
const drawn = (element: ReactElement, set?: string) =>
  renderToStaticMarkup(set === undefined ? element : <IconsProvider set={set}>{element}</IconsProvider>)
/** What stands inside of the picture. */
const inside = (name: IconName, set: string) => drawn(<Icon name={name} />, set).replace(/^<svg [^>]*>|<\/svg>$/g, '')
const paths = (shapes: readonly string[] = []) => shapes.map((d) => `<path d="${d}"></path>`).join('')

test('every icon draws something in every set, and no two look the same', () => {
  expect(iconSets).toEqual(['pencil', 'stamp', 'yarn'])
  // The newest of the drawings, which no screen has yet.
  expect(names).toEqual(expect.arrayContaining(['star', 'pin', 'timeline', 'map', 'number', 'several']))
  for (const set of iconSets) {
    for (const name of names) expect(inside(name, set), `${name} in ${set}`).toContain('<path d="M')
    expect(new Set(names.map((name) => inside(name, set))).size, set).toBe(names.length)
  }
})

// The numbers of both are those of `symbol()` in docs/mockups/kit.py.

test('Stamp fills the body, cuts the marks out of it, and has thick lines with square ends', () => {
  expect(inside('waiting', 'stamp')).toBe(
    '<g fill="currentColor" stroke="currentColor" stroke-width="1.3">' +
      '<path d="M4.2 5.2C8.5 4 16 4.1 19.9 5c.8 3 .7 7.2 0 10.3-3.2.9-6.3.9-9.2.9l-4.1 3.7.3-3.9c-1-.1-2-.3-2.8-.6-.7-3.4-.6-7.2.1-10.2z"></path></g>' +
      '<g fill="none" stroke="var(--ko)" stroke-width="2">' +
      '<path d="M9.8 8.5c.4-1.9 4.3-1.9 4.3.3 0 1.5-2.1 1.5-2.1 2.9"></path><path d="M12 13.7v.1"></path></g>',
  )
  for (const name of names) {
    const { body, over, det, line, inStamp } = layersOf(name)
    if (over || inStamp) continue // see the next test
    const width = name === 'more' || name === 'pause' ? '3.8' : '2.9'
    expect(inside(name, 'stamp'), name).toBe(
      (body ? `<g fill="currentColor" stroke="currentColor" stroke-width="1.3">${paths(body)}</g>` : '') +
        (det ? `<g fill="none" stroke="var(--ko)" stroke-width="2">${paths(det)}</g>` : '') +
        (line
          ? `<g fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="square" stroke-linejoin="miter">${paths(line)}</g>`
          : ''),
    )
  }
})

test('four icons have something of their own in Stamp, or its thick lines would close what makes them', () => {
  const own = names.filter((name) => layersOf(name).over ?? layersOf(name).inStamp)
  expect(own).toEqual(['clip', 'mock', 'nobody', 'triage'])
  // The lines of the paper clip and of Triage's arrows are thinner, and the pieces of the dashed square end flat.
  const line = '<g fill="none" stroke="currentColor"'
  expect(inside('clip', 'stamp')).toBe(
    `${line} stroke-width="2" stroke-linecap="round" stroke-linejoin="miter">${paths(layersOf('clip').line)}</g>`,
  )
  expect(inside('triage', 'stamp')).toBe(
    `${line} stroke-width="2" stroke-linecap="round" stroke-linejoin="miter">${paths(layersOf('triage').line)}</g>`,
  )
  expect(inside('nobody', 'stamp')).toBe(
    `${line} stroke-width="2.9" stroke-linecap="butt" stroke-linejoin="miter">${paths(layersOf('nobody').line)}</g>`,
  )
  // The pointer lies over the screen, with a gap around it.
  const { body, over } = layersOf('mock')
  const full = '<g fill="currentColor" stroke="currentColor" stroke-width="1.3">'
  expect(inside('mock', 'stamp')).toBe(
    `${full}${paths(body)}</g><g fill="none" stroke="var(--ko)" stroke-width="4.2">${paths(over)}</g>${full}${paths(over)}</g>`,
  )
})

test('Yarn is a wide faint line with a dashed one over it, and only the sign to play is filled', () => {
  for (const name of names.filter((one) => one !== 'play')) {
    const { body = [], over = [], det = [], line = [] } = layersOf(name)
    const all = paths([...body, ...over, ...det, ...line])
    const [wide, thin] = name === 'more' || name === 'pause' ? ['4.6', '2.4'] : ['3.8', '1.6']
    expect(inside(name, 'yarn'), name).toBe(
      `<g stroke-width="${wide}" opacity="0.3">${all}</g>` +
        `<g stroke-width="${thin}" stroke-dasharray="2.7 2.6">${all}</g>`,
    )
    expect(drawn(<Icon name={name} />, 'yarn'), name).not.toContain('fill="currentColor"')
  }
  expect(drawn(<Icon name="play" />, 'yarn')).toBe(drawn(<Icon name="play" />, 'pencil'))
})

test('the sign to play is filled in every set', () => {
  for (const set of iconSets) expect(drawn(<Icon name="play" />, set), set).toContain('fill="currentColor"')
})

test('around each set the lines are round and have the color of the words', () => {
  for (const set of iconSets) {
    expect(drawn(<Icon name="mine" />, set), set).toMatch(
      /^<svg [^>]*fill="none" stroke="currentColor" [^>]*stroke-linecap="round" stroke-linejoin="round"/,
    )
  }
})

test('without a set, and with one that isn’t known here, it is Pencil', () => {
  for (const name of names) {
    const pencil = drawn(<Icon name={name} />, 'pencil')
    expect(drawn(<Icon name={name} />), name).toBe(pencil)
    for (const set of ['', 'crayon', 'Stamp', 'constructor']) expect(drawn(<Icon name={name} />, set), name).toBe(pencil)
  }
  expect(drawn(<Icon name="mine" />, 'stamp')).not.toBe(drawn(<Icon name="mine" />, 'pencil'))
})

test('a part of the page can have another set than what is around it', () => {
  const all = drawn(
    <IconsProvider set="stamp">
      <Icon name="mine" />
      <IconsProvider set="yarn">
        <Icon name="mine" />
      </IconsProvider>
      <Icon name="mine" />
    </IconsProvider>,
  )
  const [stamp, yarn] = ['stamp', 'yarn'].map((set) => drawn(<Icon name="mine" />, set))
  expect(all).toBe(`${stamp ?? ''}${yarn ?? ''}${stamp ?? ''}`)
})

test('VoiceOver hears the same in every set', () => {
  const said = (picture: string) => /^<svg [^>]*>/.exec(picture)?.[0].match(/ (role|aria-[a-z]+)="[^"]*"/g)
  for (const set of iconSets) {
    expect(said(drawn(<Icon name="close" label="Close" />, set)), set).toEqual([' role="img"', ' aria-label="Close"'])
    expect(said(drawn(<Icon name="close" />, set)), set).toEqual([' aria-hidden="true"'])
    expect(drawn(<FlagMark kind="needs_owner" />, set), set).toContain('role="img" aria-label="Needs somebody"')
  }
})

test('statuses, priorities, portraits and Nonlinear’s own marks are the same in every set', () => {
  const same = [
    ...statusKinds.map((kind) => <StatusMark key={kind} kind={kind} />),
    <StatusMark key="unknown" kind="unknown" />,
    <FlagMark key="stuck" kind="stuck" />,
    ...priorities.map((level) => <PriorityMark key={level} level={level} />),
    ...faceNames.map((face) => <Portrait key={face} name="agent-a" face={face} />),
    <Portrait key="owner" name="Owner" owner />,
    <ElsewherePortrait key="elsewhere" />,
    <OurPortrait key="ours" />,
    <Logo key="logo" />,
    <Grip key="grip" />,
    ...pickedColors.map((color) => <ProjectMark key={color} color={color} />),
    <LabelDot key="label" color="rev" />,
  ]
  for (const mark of same) {
    for (const set of iconSets) expect(drawn(mark, set)).toBe(drawn(mark))
  }
})

test('the other flags go with the set, as every icon does', () => {
  for (const kind of flagKinds.filter((one) => one !== 'stuck')) {
    expect(new Set(iconSets.map((set) => drawn(<FlagMark kind={kind} />, set))).size, kind).toBe(iconSets.length)
  }
})

test('marks are only cut out of a body, and a body is closed', () => {
  for (const name of names) {
    const { body = [], over = [], det = [] } = layersOf(name)
    if (over.length + det.length > 0) expect(body.length, name).toBeGreaterThan(0)
    for (const shape of [...body, ...over]) expect(shape, name).toMatch(/z$/)
  }
})

test('every icon has been taken apart, but for those named here', () => {
  // An icon from a branch of before is one line of text. All sets draw it, and Stamp draws all
  // of it as open lines: nothing is filled, nothing cut out. To take one apart, look up its
  // layers in docs/mockups, and take its name out of this list.
  expect(apart('M4 4h8v8z')).toEqual({ line: ['M4 4h8v8z'] })
  const inOnePiece: IconName[] = []
  expect(names.filter((name) => typeof icons[name] === 'string')).toEqual(inOnePiece)
})
