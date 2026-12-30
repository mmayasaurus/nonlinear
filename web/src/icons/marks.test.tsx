import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { colors } from '../theme/palettes.ts'
import { Icon } from './icon.tsx'
import { icons, onePath, type IconName } from './icons.ts'
import {
  colorName,
  Flag,
  FlagMark,
  flagKinds,
  flagName,
  Grip,
  LabelDot,
  labelName,
  pickedColors,
  PriorityMark,
  priorities,
  ProjectMark,
  StatusMark,
  statusKinds,
  statusName,
} from './marks.tsx'
import { faceNames, OurPortrait, Portrait } from './portraits.tsx'

const drawn = (element: ReactElement) => renderToStaticMarkup(element)

test('a mark says what it means, unless the words stand beside it', () => {
  expect(drawn(<StatusMark kind="needs_check" />)).toContain('role="img" aria-label="Needs a check"')
  expect(drawn(<StatusMark kind="backlog" name="Someday" />)).toContain('aria-label="Someday"')
  expect(drawn(<PriorityMark level={2} />)).toContain('aria-label="High priority"')
  expect(drawn(<PriorityMark level={0} />)).toContain('aria-label="No priority"')
  expect(drawn(<FlagMark kind="needs_owner" />)).toContain('aria-label="Needs somebody"')
  expect(drawn(<FlagMark kind="stuck" />)).toContain('aria-label="Stuck"')
  expect(drawn(<Icon name="close" label="Close" />)).toContain('role="img" aria-label="Close"')
  for (const silent of [
    <StatusMark kind="triage" silent />,
    <StatusMark kind="done" silent />,
    <PriorityMark level={1} silent />,
    <FlagMark kind="stuck" silent />,
    <FlagMark kind="running_quiet" silent />,
    <Icon name="close" />,
    <ProjectMark color="rev" />,
    <LabelDot color="rev" />,
    <Portrait name="agent-a" silent />,
  ]) {
    expect(drawn(silent)).toContain('aria-hidden="true"')
    expect(drawn(silent)).not.toContain('aria-label')
  }
})

test('no two statuses, flags or priorities look the same without their color', () => {
  const shapes = (marks: ReactElement[]) =>
    marks.map((mark) => drawn(mark).replace(/ (style|aria-label)="[^"]*"/g, ''))
  for (const marks of [
    statusKinds.map((kind) => <StatusMark key={kind} kind={kind} />),
    flagKinds.map((kind) => <FlagMark key={kind} kind={kind} />),
    priorities.map((level) => <PriorityMark key={level} level={level} />),
  ]) {
    expect(new Set(shapes(marks)).size).toBe(marks.length)
  }
})

test('each status and each flag has its own drawing, and no other one\'s', () => {
  const ring = /^<svg [^>]*><path [^>]*><\/path><\/svg>$/
  const of = {
    triage: ['mut', onePath('away')],
    backlog: ['mut', 'stroke-dasharray="2.6 3"'],
    todo: ['mut', ring],
    progress: ['prog', '4.3 4.3 4.3c-.2-2.9-.2-5.7 0-8.6z'], // the left half
    review: ['rev', '4.3 4.3 4.3 4.3-1.9 4.3-4.3c'], // three quarters
    needs_check: ['check', /<circle [^>]*r="4.5" fill="currentColor"/],
    done: ['done', 'M8.5 12.2c1.1.9 2 1.8 2.8 2.9'],
    canceled: ['mut', onePath('blocked')],
    duplicate: ['mut', onePath('same')],
    stuck: ['stuck', 'M12.1 8.2l-.1 4.3M12 15.6v.1'],
  } satisfies Record<(typeof statusKinds)[number], [string, string | RegExp]>
  for (const kind of statusKinds) {
    const [color, drawing] = of[kind]
    const mark = drawn(<StatusMark kind={kind} silent />)
    expect(mark, kind).toContain(`style="color:var(--${color})"`)
    if (typeof drawing === 'string') expect(mark, kind).toContain(drawing)
    else expect(mark, kind).toMatch(drawing)
  }
  const flags = {
    stuck: of.stuck[1],
    waiting_on_you: onePath('waiting'),
    needs_your_check: onePath('seal'),
    needs_owner: onePath('nobody'),
    running_quiet: onePath('quiet'),
    blocked: onePath('blocked'),
    same_files: onePath('same'),
    overdue: onePath('calendar'),
    flagged: onePath('flag'),
  } satisfies Record<(typeof flagKinds)[number], string>
  for (const kind of flagKinds) expect(drawn(<FlagMark kind={kind} silent />), kind).toContain(flags[kind])
})

test('a priority has as many bars as it is high', () => {
  const full = (level: number) =>
    [...drawn(<PriorityMark level={level} />).matchAll(/<path [^>]*>/g)].filter(([bar]) => !bar.includes('opacity')).length
  expect([2, 3, 4].map(full)).toEqual([3, 2, 1])
})

test('every status and flag has a color of ours and a name', () => {
  for (const kind of statusKinds) {
    expect(statusName(kind)).toMatch(/^[A-Z]/)
    expect(colors).toContain(/var\(--(\w+)\)/.exec(drawn(<StatusMark kind={kind} />))?.[1])
  }
  for (const kind of flagKinds) {
    expect(colors).toContain(/var\(--(\w+)\)/.exec(drawn(<FlagMark kind={kind} />))?.[1])
  }
})

test('the flags have the names that were agreed on', () => {
  expect(flagKinds.map(flagName)).toEqual([
    'Stuck',
    'Waiting on you',
    'Needs your check',
    'Needs somebody',
    'Quiet',
    'Blocked',
    'Same files',
    'Overdue',
    'Flagged by you',
  ])
})

test('a color to pick has a name of its own', () => {
  const names = pickedColors.map(colorName)
  expect(new Set(names).size).toBe(pickedColors.length)
  for (const name of names) expect(name).toMatch(/^[A-Z][a-z]+$/)
})

test('a flag says more if there is more to say', () => {
  expect(drawn(<Flag kind="overdue" />)).toMatch(/<\/svg><span>Overdue<\/span><\/span>$/)
  expect(drawn(<Flag kind="overdue">Overdue by 2 days</Flag>)).toContain('Overdue by 2 days')
  // On a chosen row the words are ink, and only the mark keeps its color.
  const tinted = drawn(<Flag kind="overdue" tinted />)
  expect(tinted).toMatch(/^<span class="flag" style="color:var\(--ink\)">/)
  expect(tinted).toContain('style="color:var(--prog)"')
})

test('a color that a project or a label can\'t have is gray', () => {
  expect(drawn(<ProjectMark color="check" />)).toContain('var(--check)')
  for (const color of [null, undefined, 'red', '#ff0000', 'panel', 'constructor']) {
    expect(drawn(<ProjectMark color={color} />)).toContain('var(--mut)')
    expect(drawn(<LabelDot color={color} />)).toContain('var(--mut)')
  }
})

test('a label in a group is named with its group', () => {
  expect(labelName({ group: null, name: 'Database' })).toBe('Database')
  expect(labelName({ group: 'Kind', name: 'Bug' })).toBe('Kind › Bug')
})

test('every icon is one line of drawing', () => {
  for (const name of Object.keys(icons) as IconName[]) {
    expect(drawn(<Icon name={name} />), name).toMatch(/<path d="M[-\d. a-zA-Z]+"><\/path><\/svg>$/)
  }
})

test('an icon is lines, and only the sign to play is filled', () => {
  const filled = (Object.keys(icons) as IconName[]).filter((name) =>
    drawn(<Icon name={name} />).includes('fill="currentColor" stroke="none"'),
  )
  expect(filled).toEqual(['play'])
})

test('a grip is six dots, and VoiceOver passes it by', () => {
  expect(drawn(<Grip />)).toMatch(/^<svg class="mark grip" [^>]*aria-hidden="true">(<circle [^>]*><\/circle>){6}<\/svg>$/)
})

test('Nonlinear itself has its mark where an agent has its portrait', () => {
  expect(drawn(<OurPortrait size={52} />)).toMatch(/^<span class="portrait portrait-ours" [^>]*role="img" aria-label="Nonlinear"/)
  const silent = drawn(<OurPortrait size={32} silent />)
  expect(silent).toMatch(/^<span [^>]*width:32px;height:32px;border-radius:10px[^>]*aria-hidden="true"/)
  expect(silent).toContain('width="22"')
})

test('a portrait shows a face, and says whose it is', () => {
  const pictures = faceNames.map((face) => drawn(<Portrait name="agent-a" face={face} />))
  expect(new Set(pictures).size).toBe(faceNames.length)
  for (const picture of pictures) {
    expect(picture).toContain('role="img" aria-label="agent-a"')
    expect(picture).not.toContain('<text')
  }
})

test('without a face that is known here, the first letter stands in', () => {
  for (const face of [undefined, null, '', 'cat', 'constructor', 'toString']) {
    expect(drawn(<Portrait name="agent-b" face={face} />)).toContain('>A</text>')
  }
  expect(drawn(<Portrait name=" émile" />)).toContain('>É</text>')
  expect(drawn(<Portrait name="🐑 one" />)).toContain('>🐑</text>')
  expect(drawn(<Portrait name="" />)).toContain('>?</text>')
  // The owner has a letter even if a face came along.
  expect(drawn(<Portrait name="Owner" owner face="skein-red" />)).toContain('>O</text>')
})
