import type { Against } from '../../wire/Against.ts'
import type { Draft, Drafting } from '../drafts.ts'
import { codeBlock, inlineCode } from '../../screens/issue/quote.ts'

// Code quotes that travel with a chat or room message as compact tags above the text box,
// and expand into a fenced code block with file path and line numbers when sent.

/** Draft key under the chat or room scope where unsent code quote tags are kept. */
export const CODE_QUOTES_DRAFT = 'code quotes'

export interface CodeQuote {
  /** Stable identifier inside the draft list so sending removes only the quotes that were sent. */
  key: string
  /** Issue ID that owns the work folder, when known. */
  issue?: string | undefined
  /** Folder index or key within the issue, when known. */
  folder?: string | undefined
  /** Relative file path (e.g. `crates/core/src/claims.rs`). */
  path: string
  side?: 'before' | 'now' | undefined
  against?: Against | undefined
  /** Previous path if the file was renamed. */
  was?: string | null | undefined
  /** 1-based inclusive line range. Zero means the whole file without line numbers. */
  from: number
  to: number
  /** Exact code lines included in the sent message so the agent or model can read them. */
  code: string
}

export type ParsedCodeQuote = Omit<CodeQuote, 'key'>

function baseName(path: string): string {
  const parts = path.split('/')
  return parts.at(-1) || path
}

/** Short label shown on a tag above the text box and in sent messages: "claims.rs, lines 41 to 46". */
export function quoteLabel(quote: Pick<CodeQuote, 'path' | 'from' | 'to'>): string {
  const file = baseName(quote.path)
  if (quote.from > 0 && quote.to >= quote.from) {
    return quote.from === quote.to
      ? `${file}, line ${String(quote.from)}`
      : `${file}, lines ${String(quote.from)} to ${String(quote.to)}`
  }
  return file
}

const LANG_BY_EXT: Record<string, string> = {
  rs: 'rust',
  ts: 'ts',
  tsx: 'tsx',
  js: 'js',
  jsx: 'jsx',
  py: 'python',
  sh: 'sh',
  zsh: 'sh',
  bash: 'sh',
  sql: 'sql',
  json: 'json',
  toml: 'toml',
  yaml: 'yaml',
  yml: 'yaml',
  css: 'css',
  html: 'html',
  md: 'md',
  swift: 'swift',
  go: 'go',
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  rb: 'ruby',
}

export function langOfPath(path: string): string | undefined {
  const name = baseName(path)
  const dot = name.lastIndexOf('.')
  if (dot <= 0) return undefined
  return LANG_BY_EXT[name.slice(dot + 1).toLowerCase()]
}

/** File-name patterns that commonly contain passwords, private keys, or API secrets. What is added
    here belongs into `may_hold_keys` in crates/server/src/code/leads.rs, too. */
const SECRET_NAME = /(?:^|\/)(?:\.env(?:\.[^/]*)?|\.npmrc|\.pypirc|\.netrc|\.pgpass|\.htpasswd|htpasswd|id_(?:rsa|ed25519|ecdsa|dsa)(?:\.pub)?|.*\.(?:pem|key|p12|pfx|jks|keystore)|.*(?:secret|secrets|credential|credentials|password|passwd|private[_-]?key).*)$/i

/** Content patterns that strongly indicate a real key, token, or credential value. */
const SECRET_CONTENT: readonly RegExp[] = [
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/,
  /\b(?:sk-[A-Za-z0-9_-]{16,}|sk_(?:live|test)_[A-Za-z0-9]{12,}|gh[pous]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|(?:AKIA|ASIA|ABIA|ACCA)[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|xox[baprs]-[A-Za-z0-9-]{10,})\b/,
  /(?:^|[\s,{])(?:password|passwd|secret|api_?key|access_?token|auth_?token|private_?key)\s*[:=]\s*['"]?[^\s'",;${}<>]{6,}/im,
]

/** Whether quoting this file or snippet requires explicit confirmation because it may hold passwords. */
export function mayHoldPasswords(path: string, code: string, serverFlagged = false): boolean {
  if (serverFlagged) return true
  if (SECRET_NAME.test(path)) return true
  return SECRET_CONTENT.some((pattern) => pattern.test(code))
}

/** Formats one quote for the outgoing message: file path, line range, and a fenced code block
    whose fence is guaranteed longer than any backtick run inside `code`. */
export function formatCodeQuote(quote: ParsedCodeQuote): string {
  const origin = quote.issue && quote.folder ? ` (issue ${quote.issue}, folder ${quote.folder}, ${quote.side ?? 'now'} against ${quote.against ?? 'start'})` : ''
  const pathSpan = inlineCode(quote.path) + origin
  const header =
    quote.from > 0 && quote.to >= quote.from
      ? quote.from === quote.to
        ? `${pathSpan}, line ${String(quote.from)}:`
        : `${pathSpan}, lines ${String(quote.from)} to ${String(quote.to)}:`
      : `${pathSpan}:`
  // A final empty line in a selection belongs to the quote. The fence takes a newline of its own.
  const body = quote.from > 0 ? quote.code + '\n' : quote.code
  return `${header}\n${codeBlock(body, langOfPath(quote.path))}`
}

/** Composes queued code quotes with the typed message text for sending. */
export function composeWithQuotes(quotes: readonly CodeQuote[], body: string): string {
  if (quotes.length === 0) return body
  const prefix = quotes.map(formatCodeQuote).join('\n\n')
  const trimmed = body.trim()
  return trimmed === '' ? prefix : `${prefix}\n\n${body}`
}

/** Unwraps a CommonMark inline code span at the start of `line`. Returns the path and rest of line. */
function readInlineSpan(line: string): { path: string; rest: string } | null {
  let ticks = 0
  while (ticks < line.length && line[ticks] === '`') ticks += 1
  if (ticks === 0) return null
  const fence = '`'.repeat(ticks)
  let pos = ticks
  while (pos < line.length) {
    const close = line.indexOf(fence, pos)
    if (close === -1) return null
    // Make sure this run has exact length `ticks`.
    if (line[close - 1] !== '`' && line[close + ticks] !== '`') {
      let inner = line.slice(ticks, close)
      if (inner.length >= 2 && inner.startsWith(' ') && inner.endsWith(' ') && inner.trim() !== '') {
        inner = inner.slice(1, -1)
      }
      if (inner === '') return null
      return { path: inner, rest: line.slice(close + ticks) }
    }
    pos = close + 1
  }
  return null
}

/** Parses leading code-quote blocks out of an owner's sent message so the UI can show compact
    clickable tags above the owner's words. Only call this for owner-authored messages. */
export function parseCodeQuotes(text: string): { quotes: ParsedCodeQuote[]; rest: string } {
  const normalized = text.replace(/\r\n?/g, '\n')
  const lines = normalized.split('\n')
  const quotes: ParsedCodeQuote[] = []
  let i = 0

  while (i < lines.length) {
    const headerLine = lines[i] ?? ''
    const span = readInlineSpan(headerLine)
    if (!span) break
    const origin = /^ \(issue ([A-Z][A-Z0-9]*-\d+), folder ([\w-]+)(?:, (before|now) against (start|last_commit))?\)/.exec(span.rest)
    const rangeMatch = /^(?:, line (\d+)|, lines (\d+) to (\d+))?:$/.exec(span.rest.slice(origin?.[0].length ?? 0))
    if (!rangeMatch) break
    const fenceLine = lines[i + 1]
    if (fenceLine === undefined) break
    const openMatch = /^(`{3,})([A-Za-z0-9_+#.-]*)$/.exec(fenceLine)
    const fence = openMatch?.[1]
    if (fence === undefined) break
    let end = i + 2
    while (end < lines.length && lines[end] !== fence) end += 1
    if (end >= lines.length) break

    const single = rangeMatch[1]
    const fromStr = single ?? rangeMatch[2]
    const toStr = single ?? rangeMatch[3]
    const from = fromStr !== undefined ? Number(fromStr) : 0
    const to = toStr !== undefined ? Number(toStr) : 0
    const code = lines.slice(i + 2, end).join('\n')
    quotes.push({ path: span.path, from, to, code, ...(origin && { issue: origin[1], folder: origin[2],
      side: origin[3] === 'before' ? 'before' : 'now', against: origin[4] === 'last_commit' ? 'last_commit' : 'start' }) })

    i = end + 1
    if (i < lines.length && lines[i] === '') i += 1
    else break
  }

  if (quotes.length === 0) return { quotes: [], rest: text }
  return { quotes, rest: lines.slice(i).join('\n') }
}

function isCodeQuote(value: unknown): value is CodeQuote {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as Record<string, unknown>
  return (
    typeof candidate['key'] === 'string' &&
    typeof candidate['path'] === 'string' &&
    typeof candidate['from'] === 'number' &&
    typeof candidate['to'] === 'number' &&
    typeof candidate['code'] === 'string'
  )
}

/** Reads unsent code quotes from a chat or room's drafts. */
export function readQuotesDraft(writing: Pick<Drafting, 'drafts'>): CodeQuote[] {
  return quotesIn(writing.drafts[CODE_QUOTES_DRAFT]?.text)
}

export function quotesIn(raw: string | undefined): CodeQuote[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isCodeQuote)
  } catch {
    return []
  }
}

/** Persists unsent code quotes in drafts, removing the draft when empty. */
export function writeQuotesDraft(writing: Pick<Drafting, 'write' | 'throwAway'>, quotes: readonly CodeQuote[]): void {
  if (quotes.length === 0) writing.throwAway(CODE_QUOTES_DRAFT)
  else writing.write(CODE_QUOTES_DRAFT, JSON.stringify(quotes))
}

/** Appends a quote (or replaces an identical file + line range) without touching typed text. */
export function addQuoteToDraft(writing: Drafting, quote: Omit<CodeQuote, 'key'>): CodeQuote {
  const current = readQuotesDraft(writing)
  const key = `${quote.issue ?? ''}:${quote.folder ?? ''}:${quote.path}:${quote.side ?? 'now'}:${String(quote.from)}-${String(quote.to)}:${String(Date.now())}`
  const nextItem: CodeQuote = { ...quote, key }
  const existingIndex = current.findIndex(
    (item) => item.issue === quote.issue && item.folder === quote.folder && item.path === quote.path &&
      (item.side ?? 'now') === (quote.side ?? 'now') && (item.against ?? 'start') === (quote.against ?? 'start') && item.from === quote.from && item.to === quote.to,
  )
  const next = existingIndex >= 0 ? current.with(existingIndex, nextItem) : [...current, nextItem]
  writeQuotesDraft(writing, next)
  return nextItem
}

export function removeQuoteFromDraft(writing: Drafting, key: string): void {
  const current = readQuotesDraft(writing)
  writeQuotesDraft(writing, current.filter((item) => item.key !== key))
}

/** The store calls this with the current draft, even if the sender has since closed. */
export function quotesAfter(now: Draft, sent: string): Draft | null {
  if (now.text === sent) return null
  const keys = new Set(quotesIn(sent).map((item) => item.key))
  const current = quotesIn(now.text)
  const remaining = current.filter((item) => !keys.has(item.key))
  if (remaining.length === current.length) return now
  return remaining.length ? { ...now, text: JSON.stringify(remaining) } : null
}

export function removeSentQuotesFromDraft(writing: Drafting, quotes: readonly CodeQuote[]): void {
  if (quotes.length) writing.putAway(CODE_QUOTES_DRAFT, JSON.stringify(quotes))
}
