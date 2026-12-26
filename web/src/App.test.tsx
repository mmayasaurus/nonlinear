import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { App } from './App.tsx'

test('the page says its name in one heading', () => {
  expect(renderToStaticMarkup(<App />)).toBe('<main><h1>Nonlinear</h1></main>')
})
