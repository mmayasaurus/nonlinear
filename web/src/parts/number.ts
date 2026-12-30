// A number as somebody writes it, and as the page says it. One place for all fields that take one.
// American English comes first: "1,000" is a thousand.

const FORM = 'Write a number, such as 4 or 2.5.'
export const TOO_MANY_DIGITS = 'That number has too many digits to be kept exactly.'

/** Three digits behind each comma: "12,500", "1,000,000.5". */
const inThousands = /^([-+]?)([1-9]\d{0,2}(?:,\d{3})+)(?:\.(\d+))?$/
/** At most one mark. Many people write a comma for the point: "12,5". */
const plain = /^([-+]?)(\d*)(?:([.,])(\d+))?$/

/** "12,500" or "0.125", with all its digits, however small or big it is: never "1e-7", and never rounded.
    `readNumber` reads the same number out of it. */
export function inNumbers(much: number): string {
  // The shortest digits that mean this very number. Where the point stands can be said behind an "e".
  const its = /^(-?)(\d+)(?:\.(\d+))?(?:e([-+]\d+))?$/.exec(String(much))
  if (!its) return String(much)
  const [, sign = '', whole = '', part = '', by = '0'] = its
  const at = whole.length + Number(by)
  const digits = `${'0'.repeat(Math.max(0, 1 - at))}${whole}${part}`.padEnd(at, '0')
  const [before, after] = [digits.slice(0, Math.max(1, at)), digits.slice(Math.max(1, at))]
  return `${sign}${before.replace(/\B(?=(?:\d{3})+$)/g, ',')}${after === '' ? '' : `.${after}`}`
}

function digitsOf(text: string): { sign: string; whole: string; part: string } | null {
  const big = inThousands.exec(text)
  if (big) return { sign: big[1] ?? '', whole: (big[2] ?? '').replaceAll(',', ''), part: big[3] ?? '' }
  const small = plain.exec(text)
  if (!small) return null
  const [, sign = '', whole = '', mark, part = ''] = small
  if (whole === '' && part === '') return null
  // "1234,500" could be either. After a lone 0, or after nothing, it can only be a point.
  if (mark === ',' && part.length === 3 && whole !== '' && whole !== '0') return null
  return { sign, whole, part }
}

/** What was typed, as a number, or one sentence about what to write instead. It never guesses, and
    never keeps another number than the one that was written. */
export function readNumber(typed: string): { value: number } | { wrong: string } {
  // A point with nothing behind it is only the end of what was typed: "12.".
  const digits = digitsOf(typed.trim().replace(/^([^.]*\d)\.$/, '$1'))
  if (!digits) return { wrong: FORM }
  const whole = digits.whole.replace(/^0+(?=\d)/, '') || '0'
  // By hand: a pattern for the zeros at the end takes seconds for a hundred thousand of them.
  let end = digits.part.length
  while (digits.part[end - 1] === '0') end--
  const part = digits.part.slice(0, end)
  const written = part === '' ? whole : `${whole}.${part}`
  const much = Number(written)
  if (!Number.isFinite(much) || inNumbers(much).replaceAll(',', '') !== written) return { wrong: TOO_MANY_DIGITS }
  // There is no 0 below 0.
  return { value: digits.sign === '-' && much !== 0 ? -much : much }
}

/** A number of things, as the whole window writes it: "5,000". What somebody wrote goes through
    `inNumbers`, which never rounds. */
export const number = (n: number): string => n.toLocaleString('en-US')
