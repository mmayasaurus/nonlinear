/** Half a second of one tone, as a .wav. */
export function tone(): Promise<Blob> {
  const rate = 8_000
  const long = rate / 2
  const data = new DataView(new ArrayBuffer(44 + long))
  const word = (at: number, text: string) => { for (let i = 0; i < 4; i++) data.setUint8(at + i, text.charCodeAt(i)) }
  word(0, 'RIFF'); data.setUint32(4, 36 + long, true); word(8, 'WAVE'); word(12, 'fmt ')
  data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, 1, true)
  data.setUint32(24, rate, true); data.setUint32(28, rate, true); data.setUint16(32, 1, true); data.setUint16(34, 8, true)
  word(36, 'data'); data.setUint32(40, long, true)
  for (let i = 0; i < long; i++) data.setUint8(44 + i, 128 + Math.round(40 * Math.sin((i / rate) * 440 * 2 * Math.PI)))
  return Promise.resolve(new Blob([data.buffer]))
}

/** A small PDF, in ASCII so that each letter counts as one byte in the table at the end. */
export function paper(pages: string[], annotation = '', trailer = '') {
  const children = pages.map((_, i) => `${String(4 + 2 * i)} 0 R`).join(' ')
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Count ${String(pages.length)} /Kids [${children}] /MediaBox [0 0 520 680] /Resources << /Font << /F1 3 0 R >> >> >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  for (const [i, words] of pages.entries()) {
    const marks = i === 0 && annotation ? `/Annots [${annotation}]` : ''
    const stream = `BT /F1 22 Tf 52 610 Td (${words}) Tj${marks ? ' 0 -90 Td (Notes) Tj' : ''} ET`
    objects.push(
      `<< /Type /Page /Parent 2 0 R /Contents ${String(objects.length + 2)} 0 R ${marks} >>`,
      `<< /Length ${String(stream.length)} >>\nstream\n${stream}\nendstream`,
    )
  }
  let text = '%PDF-1.7\n'
  const offsets = ['0000000000 65535 f ']
  for (const [i, object] of objects.entries()) {
    offsets.push(`${String(text.length).padStart(10, '0')} 00000 n `)
    text += `${String(i + 1)} 0 obj\n${object}\nendobj\n`
  }
  const count = String(offsets.length)
  return `${text}xref\n0 ${count}\n${offsets.join('\n')}\ntrailer\n<< /Size ${count} /Root 1 0 R ${trailer} >>\nstartxref\n${String(text.length)}\n%%EOF\n`
}
