import type { AttachmentView } from '../../wire/AttachmentView.ts'
import type { FileView } from '../../wire/FileView.ts'

/** How a file can be shown here. `page`: a web page or an SVG. It could bring a program along,
    so it is only ever shown as text. */
export type FileKind = 'picture' | 'pdf' | 'sound' | 'film' | 'page' | 'text' | 'other'

const MB = 1024 * 1024
/** A file can have so much at most, as the server says too (`MAX_FILE`). */
export const MOST = 500 * MB
/** Sound and films are played from memory, so a bigger one isn't. */
export const MOST_TO_PLAY = 200 * MB
/** Of a text so much is fetched and shown. */
export const MOST_TO_READ = 1 * MB

/** What the web view has to be told a file is. It goes by the ending, never by what somebody
    said about it. */
const types: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic',
  heif: 'image/heif', tif: 'image/tiff', tiff: 'image/tiff', bmp: 'image/bmp', avif: 'image/avif',
  pdf: 'application/pdf',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', aif: 'audio/aiff', aiff: 'audio/aiff', flac: 'audio/flac',
  aac: 'audio/aac', ogg: 'audio/ogg', opus: 'audio/ogg',
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska',
}

const pages = new Set(['html', 'htm', 'xhtml', 'svg'])
const texts = new Set(
  ('txt text log md markdown csv tsv json jsonl yaml yml toml xml ini conf cfg env css js mjs cjs ts tsx jsx rs py rb go ' +
    'java kt swift c h cpp hpp cs php sh zsh bash sql diff patch lock plist gradle vue svelte tex srt vtt').split(' '),
)

/** Names without an ending that are known to be text. Agents attach these often. A name such
    as "LICENSE-MIT" counts too. */
const textNames = new Set(
  ('readme license licence copying notice authors contributors changelog changes history news todo install makefile gnumakefile ' +
    'dockerfile containerfile gemfile rakefile procfile justfile brewfile vagrantfile caddyfile jenkinsfile codeowners').split(' '),
)
/** Settings of tools, whose whole name comes after a dot. */
const dotTexts = new Set(
  ('env gitignore gitattributes gitmodules gitconfig dockerignore npmignore npmrc nvmrc node-version editorconfig prettierrc ' +
    'prettierignore eslintrc eslintignore babelrc zshrc bashrc profile bash_profile vimrc tool-versions').split(' '),
)

function isKnownText(name: string): boolean {
  const lower = name.toLowerCase()
  if (lower.startsWith('.')) return dotTexts.has(lower.slice(1)) || lower.startsWith('.env.')
  return !lower.includes('.') && textNames.has(lower.split(/[-_]/, 1)[0] ?? '')
}

/** Marks that turn the letters after them around. With one of them "invoice.txt.exe" can be
    drawn as if it ended in ".txt". The core refuses such a name, but a file that is still on its
    way hasn't met the core yet. */
const turning = /[\u202a-\u202e\u2066-\u2069\u200e\u200f\u061c]/g

/** How the core compares names, as in name_key. */
export const nameKey = (name: string) => name.normalize('NFC').toLowerCase().toUpperCase()
  .replace(/\p{Default_Ignorable_Code_Point}/gu, '').replace(/\p{White_Space}+/gu, ' ').trim().normalize('NFC')
/** Only the last part of a file name counts, as in the core's file_name. */
const alike = (name: string) => nameKey(name.split(/[/\\]/).at(-1) ?? '')

/** A proof still shows the version that was seen, even after another was added. */
export function proofVersion(files: readonly FileView[], { id, version }: AttachmentView) {
  return files.find((file) => file.id === id)?.versions.find((one) => one.version === version)
}

/** A file goes to the first attachment of its name, unless it was given a number. */
export function fileKey(files: readonly FileView[], name: string, file?: number): number | string {
  if (file !== undefined) return file
  const key = alike(name)
  let first: number | undefined
  for (const one of files) if ((first === undefined || one.id < first) && alike(one.name) === key) first = one.id
  return first ?? key
}

/** A name as it is shown: its letters in the order in which they are written. */
export function plainName(name: string): string {
  return name.replace(turning, '')
}

export function endingOf(name: string): string {
  const at = name.lastIndexOf('.')
  // A name that only begins with a dot has no ending.
  return at > 0 ? name.slice(at + 1).toLowerCase() : ''
}

export function fileKind(name: string): FileKind {
  const ending = endingOf(name)
  if (pages.has(ending)) return 'page'
  if (texts.has(ending) || isKnownText(name)) return 'text'
  const type = Object.hasOwn(types, ending) ? types[ending] : undefined
  if (type === undefined) return 'other'
  if (type.startsWith('image/')) return 'picture'
  if (type.startsWith('audio/')) return 'sound'
  return type.startsWith('video/') ? 'film' : 'pdf'
}

/** The same bytes, with the type that goes with the name. Nothing is copied. */
export function typed(blob: Blob, name: string): Blob {
  const ending = endingOf(name)
  return blob.slice(0, blob.size, Object.hasOwn(types, ending) ? types[ending] : 'application/octet-stream')
}

/** Those that the server opens with one press, by their ending (`OPENED` in
    crates/server/src/kinds.rs). It looks into the file as well, and can still say no. */
const opened = new Set(
  'png jpg jpeg gif webp heic heif tif tiff bmp pdf txt text log mp3 m4a wav aif aiff flac aac mp4 m4v mov'.split(' '),
)
export function opensOnMac(name: string): boolean {
  return opened.has(endingOf(name))
}

const archives = new Set('zip tar gz tgz bz2 xz 7z rar dmg'.split(' '))
export function isArchive(name: string): boolean {
  return archives.has(endingOf(name))
}

/** As the server says it: one decimal at most. */
export function plainSize(bytes: number): string {
  if (bytes < 1024) return `${String(bytes)} ${bytes === 1 ? 'byte' : 'bytes'}`
  let unit = 1024
  let name = 'KB'
  const tenths = (of: number) => Math.floor((bytes * 10 + of / 2) / of)
  for (const larger of ['MB', 'GB']) {
    if (tenths(unit) < 10_240) break
    unit *= 1024
    name = larger
  }
  return `${String(tenths(unit) / 10)} ${name}`
}

/** "31 of 120 MB". */
export function sentOf(sent: number, size: number): string {
  const all = plainSize(size)
  const [, unit = ''] = all.split(' ')
  const so_far = plainSize(Math.min(sent, size))
  return `${so_far.endsWith(` ${unit}`) ? so_far.slice(0, -unit.length - 1) : so_far} of ${all}`
}

/** Why a file isn't sent. What is a little over 500 MB doesn't say "500 MB is too big". */
export function tooBig(size: number): string {
  const says = plainSize(size) === plainSize(MOST) ? 'A little more than 500 MB' : plainSize(size)
  return `${says} exceeds the 500 MB limit. The file wasn’t sent. Attach only the part you need.`
}

/** Every picture that is pasted is called "image.png". With that name the second one would be
    a new version of the first. So it gets the time as its name. */
export function pastedName(name: string, at: number, index: number): string {
  const [, ending] = /^image\.(\w+)$/i.exec(name) ?? []
  if (ending === undefined) return name
  const now = new Date(at)
  const two = (n: number) => String(n).padStart(2, '0')
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(two).join('-')
  const time = [now.getHours(), now.getMinutes(), now.getSeconds()].map(two).join('.')
  return `Pasted ${day} at ${time}${index === 0 ? '' : ` (${String(index + 1)})`}.${ending.toLowerCase()}`
}

/** Gives pasted pictures their names. Those of two pastes in the same second count on, or the
    second one would become a version of the first. */
export function pasteNamer(): (name: string, at: number) => string {
  let second = NaN
  let used = 0
  return (name, at) => {
    if (!/^image\.\w+$/i.test(name)) return name
    const now = Math.floor(at / 1000)
    if (now !== second) used = 0
    second = now
    return pastedName(name, at, used++)
  }
}

/** "14 seconds", "2 min 5 sec". Nothing for what has no end, or none that is known. */
export function playsFor(seconds: number): string | undefined {
  if (!Number.isFinite(seconds) || seconds <= 0) return undefined
  const whole = Math.max(1, Math.round(seconds))
  if (whole < 60) return `${String(whole)} ${whole === 1 ? 'second' : 'seconds'}`
  const [hours, minutes, rest] = [Math.floor(whole / 3600), Math.floor(whole / 60) % 60, whole % 60]
  return [hours && `${String(hours)} hr`, minutes && `${String(minutes)} min`, hours === 0 && rest && `${String(rest)} sec`].filter(Boolean).join(' ')
}

/** A line of a file that nobody wrote by hand can have millions of letters, and all of them
    would be on the page at once. */
export const LONGEST_LINE = 1_000

export interface TextPart {
  /** The number of its first line. */
  from: number
  lines: string[]
}

/** At most so many lines and so many letters are drawn together. With more letters it would take
    long if they are odd. With fewer lines a text of very short ones would have so many parts that
    those alone take WebKit many seconds. */
const PART = { lines: 500, letters: 50_000 }

/** Lines put together to pieces. If letters run both ways, a piece that is twice as long takes
    WebKit four times as long, and with 100,000 letters that was 20 seconds. So none has more
    than one long line has. */
export function pieces(lines: readonly string[]): string[] {
  const all: string[] = []
  let piece: string | undefined
  for (const line of lines) {
    if (piece !== undefined && piece.length + line.length < LONGEST_LINE) piece += `\n${line}`
    else {
      if (piece !== undefined) all.push(piece)
      piece = line
    }
  }
  return piece === undefined ? all : [...all, piece]
}

const letters = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
/** A letter that is made of several, such as a family of four, has fewer parts than this. */
const WIDEST = 40

/** Where a long line ends: at `LONGEST_LINE` or a little before, never in the middle of a
    letter. Half an emoji is drawn as a box with a question mark. */
function cutAt(line: string): number {
  const from = LONGEST_LINE - WIDEST
  let end = from
  for (const { index, segment } of letters.segment(line.slice(from, LONGEST_LINE + WIDEST))) {
    if (from + index + segment.length > LONGEST_LINE) break
    end = from + index + segment.length
  }
  return end
}

/** A text in parts, so that only those in sight are drawn. */
export function textParts(text: string): { parts: TextPart[]; isCut: boolean } {
  // The web view begins a new line at U+2028 and U+2029 too, so they count, or every number
  // after one of them would stand a line too high.
  const lines = text.replace(/^\ufeff/, '').split(/\r\n|[\n\r\u2028\u2029]/)
  // What ends with a new line has no empty line after it.
  if (lines.length > 1 && lines.at(-1) === '') lines.pop()
  let isCut = false
  const parts: TextPart[] = []
  let part: TextPart | undefined
  let letters = 0
  for (const [i, line] of lines.entries()) {
    const isLong = line.length > LONGEST_LINE
    isCut ||= isLong
    const shown = isLong ? `${line.slice(0, cutAt(line))}…` : line
    if (!part || part.lines.length === PART.lines || letters + shown.length > PART.letters) {
      part = { from: i + 1, lines: [] }
      parts.push(part)
      letters = 0
    }
    part.lines.push(shown)
    letters += shown.length
  }
  return { parts, isCut }
}
