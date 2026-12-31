import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { App } from './App.tsx'

test('without a key the page says in plain words how to get in', () => {
  const html = renderToStaticMarkup(<App store={undefined} locale="en-US" />)
  expect(html).toContain('<h1>Nonlinear</h1>')
  expect(html).toContain('Open the Nonlinear app')
})
