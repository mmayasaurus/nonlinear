import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import type { ReturnTo } from '../parts/hanging.ts'
import { LinksProvider } from '../parts/link.tsx'
import type { Go } from '../wire/Go.ts'
import { fenced, Theirs } from './failed.tsx'
import { GoButton, Goes, headHere, Say } from './pieces.tsx'

const nothing = () => undefined
const shown = (go: Go, says: string | null = null) =>
  renderToStaticMarkup(
    <LinksProvider openLink={nothing} issue={nothing}>
      <GoButton go={go} says={says} company="Example Cloud" onOpenMac={nothing} />
    </LinksProvider>,
  )

test('only a safe address on the internet has a button', () => {
  expect(shown({ page: 'https://cloud.example.com/' })).toContain('Open the page at Example Cloud')
  expect(shown({ page: 'https://cloud.example.com/' }, 'Open your keys')).toContain('>Open your keys<')
  for (const page of ['http://cloud.example.com/', 'javascript:alert(1)', 'data:text/html,x', '//cloud.example.com', '/issue/TST-1', '']) {
    expect(shown({ page }), page).toBe('')
  }
})

test('a name that somebody gave at a company is only words', () => {
  const html = renderToStaticMarkup(<Say>{'Your account is [press](https://bad.example/) <b>now</b> `<i>x</i>`'}</Say>)
  expect(html).toContain('[press](https://bad.example/) &lt;b&gt;now&lt;/b&gt;')
  expect(html).toContain('<code>&lt;i&gt;x&lt;/i&gt;</code>')
  expect(html).not.toMatch(/<(a|b|i)\b/)
})

test('no text can end the fence around it', () => {
  for (const text of ['plain', '```\n# out', '`````', '````js\nx\n````']) {
    const [first = '', ...rest] = fenced(text).split('\n')
    expect(first).toMatch(/^`{3,}$/)
    expect(rest.at(-1)).toBe(first)
    expect(rest.slice(0, -1).join('\n')).toBe(text)
    expect(text).not.toContain(first)
  }
})

test('a long answer with many backticks still fits inside its fence', () => {
  const text = '` '.repeat(200_000) + '````'
  expect(fenced(text)).toBe(['`````', text, '`````'].join('\n'))
})

test('the company’s answer gives focus back even if only its words change', () => {
  const answer: ReactElement<{ returnTo: ReturnTo }> = Theirs({ company: null, text: 'Status 403', onCopy: () => Promise.resolve() })
  expect(answer.type).toBe(Goes)
  expect(answer.props.returnTo).toBe(headHere)
  expect(answer.key).toBe('Status 403')
})
