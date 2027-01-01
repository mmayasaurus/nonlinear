import type { CellChange } from './made-of.ts'
import { rowAt, unsaved } from './rows.ts'

// Keep the exact spelling of each field. A file whose shape we don't understand
// can always be opened as text.
function read(text: string, separator: string, preview = false) {
  const rows: string[][] = []
  const spans: { from: number; to: number }[][] = []
  let at = 0
  while (at < text.length) {
    const row: string[] = []
    const fields = []
    for (;;) {
      const from = at
      let value = ''
      if (text[at] === '"') {
        at++
        for (;;) {
          const quote = text.indexOf('"', at)
          if (quote < 0) return
          value += text.slice(at, quote)
          at = quote + 1
          if (text[at] !== '"') break
          value += '"'
          at++
        }
      } else {
        while (at < text.length && text[at] !== separator && text[at] !== '\n') at++
        value = text.slice(from, at)
        if (value.includes('"')) return
      }
      row.push(value)
      if (preview && (row.length > 200 || rows.length > 50_000)) return
      fields.push({ from, to: at })
      if (at === text.length || text[at] === '\n') break
      if (text[at] !== separator) return
      at++
    }
    rows.push(row)
    spans.push(fields)
    at++
  }
  const [heading, ...body] = rows
  if (!heading || body.some((row) => row.length !== heading.length)) return
  return { heading, rows: body, spans }
}

export function tableOf(name: string, file: string, preview = false) {
  const separator = /\.tsv$/i.test(name) ? '\t' : /\.csv$/i.test(name) ? ',' : undefined
  if (!separator) return
  const table = read(file, separator, preview)
  if (!table) return
  const { heading, rows, spans } = table
  const write = (changes: readonly CellChange[]) => {
    let text = ''
    let previous = 0
    for (const { row, column, to } of unsaved(rows, changes).sort((a, b) => a.row - b.row || a.column - b.column)) {
      const field = spans[row + 1]?.[column]
      if (!field) continue
      const quote = file[field.from] === '"' || to.includes(separator) || /["\n\r]/.test(to)
      text += file.slice(previous, field.from) + (quote ? '"' + to.replaceAll('"', '""') + '"' : to)
      previous = field.to
    }
    return text + file.slice(previous)
  }
  // Reopen a draft in the grid only if the grid can reproduce every byte of it.
  const recover = (text: string) => {
    if (file === text) return []
    const saved = read(text, separator)
    if (!saved || saved.rows.length !== rows.length || saved.heading.length !== heading.length) return
    const changes: CellChange[] = []
    saved.rows.forEach((cells, row) => {
      cells.forEach((to, column) => {
        if (to !== rows[row]?.[column]) changes.push({ id: changes.length + 1, row: rowAt(rows, row), column, to })
      })
    })
    return write(changes) === text ? changes : undefined
  }
  return { heading, rows, write, recover }
}
