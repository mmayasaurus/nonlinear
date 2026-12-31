import { expect, test } from 'vitest'
import { cleanCss } from './clean.ts'

// The server has the long list, in html.rs, and `web/tests/screens.spec.ts` puts a bad page into a real frame.
test('no CSS asks another address for anything, however that is written', () => {
  for (const bad of [
    '@import "https://no.example";', '@\\69mport url(https://no.example);', 'a{background:url(https://no.example)}', "a{background:URL( '//no.example' )}",
    'a{background:u\\72l(https://no.example)}', 'a{background:\\000075 rl(https://no.example)}', 'a{background:image-set("https://no.example" 1x)}', 'a{background:url(https://no.example',
  ]) expect(cleanCss(bad), bad).not.toContain('no.example')
  const fine = ':root{--a:#fff}p::before{content:"\\201C"}i{background:url("data:image/png;base64,AA==")}@font-face{font-family:x;src:url(data:font/woff2;base64,AA==)}'
  expect(cleanCss(fine)).toBe(fine)
})
