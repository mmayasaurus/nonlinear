import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { Refused } from './refused.tsx'

test('a long name in what wasn’t done has places to break, as the words of the server have', () => {
  const long = 'w'.repeat(200)
  for (const box of [<Refused what={`${long} wasn’t put back.`}>No.</Refused>, <Refused what="It">{long}</Refused>]) {
    expect(renderToStaticMarkup(box)).toContain('<wbr/>')
  }
})
