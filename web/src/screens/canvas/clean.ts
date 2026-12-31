// What an agent wrote never runs here. The server cleaned it before it kept it, the frame has no scripts,
// and the policy of the frame lets it load nothing. This does the first of the three once more, so that no
// single mistake is enough. The same rules are in `crates/core/src/canvas/html.rs`.

const never = 'script, noscript, iframe, frame, frameset, object, embed, applet, portal, link, base, meta, template, set, animate, animateTransform, animateMotion'
const leads = new Set(['action', 'autofocus', 'cite', 'contenteditable', 'download', 'formaction', 'longdesc', 'manifest', 'nonce', 'ping', 'srcdoc', 'srcset', 'target'])
const loads = new Set(['background', 'data', 'href', 'poster', 'src'])

const isInside = (address: string) => /^(?:#|data:(?:image|font)\/|data:application\/(?:x-)?font)/i.test(Array.from(address).filter((letter) => letter.trim() !== '' && letter > ' ').join(''))

/** CSS without anything from outside. A letter can also stand there by its number, and nobody who draws a
    screen writes `url` like that. */
export function cleanCss(css: string): string {
  const letters = css.replace(/\\0{0,4}([4-7][0-9a-f])\s?/gi, (all, code: string) => {
    const letter = String.fromCharCode(parseInt(code, 16))
    return /[a-z]/i.test(letter) ? letter : all
  })
  const plain = /\\/.test(css) && /url\(|@import|image-set\(|src\(/i.test(letters) ? letters.replace(/\\(?=[g-z])/gi, '') : css
  return plain
    .replace(/@import[^;]*;?/gi, '')
    .replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)?/gi, (all, one?: string, two?: string, three?: string) => (isInside(one ?? two ?? three ?? '') ? all : 'none'))
    .replace(/(?:image-set|\bsrc)\((?:[^()]|\([^()]*\))*\)?/gi, 'none')
}

export interface Cleaned {
  /** What stands inside of `<html>`. */
  inside: string
  /** The attributes of `<html>` itself, such as its class. */
  own: readonly (readonly [string, string])[]
}

export function clean(html: string): Cleaned {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  for (const one of doc.querySelectorAll(never)) one.remove()
  const comments = doc.createNodeIterator(doc, NodeFilter.SHOW_COMMENT)
  for (let one = comments.nextNode(); one; one = comments.nextNode()) (one as Comment).remove()
  for (const one of doc.querySelectorAll('style')) one.textContent = cleanCss(one.textContent)
  for (const one of doc.querySelectorAll('*')) {
    for (const { name, localName, value } of [...one.attributes]) {
      const plain = localName.toLowerCase()
      if (plain.startsWith('on') || leads.has(plain) || (loads.has(plain) && !isInside(value))) one.removeAttribute(name)
      else if (/url|\\|image-set|src\(/i.test(value) && !loads.has(plain) && !plain.startsWith('data-') && !['alt', 'aria-label', 'placeholder', 'title', 'value'].includes(plain)) one.setAttribute(name, cleanCss(value))
    }
  }
  const root = doc.documentElement
  return { inside: root.innerHTML, own: [...root.attributes].map(({ name, value }) => [name, value] as const) }
}
