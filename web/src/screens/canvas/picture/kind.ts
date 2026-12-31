/** What a picture may be: files that every web view can show. */
export const pictures = 'image/png,image/jpeg,image/gif,image/webp,image/svg+xml'

/** The same picture with its kind, by its first bytes. The server says of no file what it is, and the ending
    of a name can be wrong. Without a kind it is no picture that can be shown here. */
export async function asPicture(blob: Blob): Promise<Blob> {
  const start = await blob.slice(0, 4096).arrayBuffer()
  const letters = new TextDecoder('latin1').decode(start)
  const text = new TextDecoder().decode(start)
  // Latin 1 of the web has other letters for 0x80 to 0x9F, so the first byte of a PNG is looked at by itself.
  const type = letters.startsWith('PNG\r\n', 1) ? 'image/png'
    : letters.startsWith('ÿØÿ') ? 'image/jpeg'
    : letters.startsWith('GIF8') ? 'image/gif'
    : letters.startsWith('RIFF') && letters.startsWith('WEBP', 8) ? 'image/webp'
    : /^\s*<(\?xml|!--|!DOCTYPE svg|svg[\s>])/i.test(text) && /<svg[\s>]/i.test(text) ? 'image/svg+xml'
    : ''
  return blob.type === type ? blob : blob.slice(0, blob.size, type)
}
