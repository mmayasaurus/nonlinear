// Tab and a screen reader go through the chats in the order in which they stand in the document,
// and Dockview leaves each one where it was first. So after a move they are put in order here.
// Whatever is taken out of the document and put in again is still the same thing, with every word
// in it, but it loses the focus, the words that are marked and how far it was scrolled. So the
// one that has the focus stays, the others go around it, and the rest is given back to them.

interface Marked { from: Node; fromAt: number; to: Node; toAt: number }

function marked(): Marked | undefined {
  const marks = document.getSelection()
  if (!marks?.anchorNode || !marks.focusNode || marks.isCollapsed) return undefined
  return { from: marks.anchorNode, fromAt: marks.anchorOffset, to: marks.focusNode, toAt: marks.focusOffset }
}

/** Moves one, and gives it back how far everything in it was scrolled, and where somebody wrote. */
function move(one: Element, to: () => void) {
  const written = Array.from(one.querySelectorAll('textarea')).map((it) => ({ it, from: it.selectionStart, to: it.selectionEnd, way: it.selectionDirection }))
  const scrolled = [one, ...one.querySelectorAll('*')].flatMap((it) => (it.scrollTop !== 0 || it.scrollLeft !== 0 ? [{ it, top: it.scrollTop, left: it.scrollLeft }] : []))
  to()
  for (const { it, ...was } of written) it.setSelectionRange(was.from, was.to, was.way)
  for (const { it, top, left } of scrolled) it.scrollTo({ top, left, behavior: 'instant' })
}

/** Puts these in this order. What stands between them stays, and nothing happens if they are in
    order already. */
export function putInOrder(all: readonly HTMLElement[]) {
  const parent = all[0]?.parentElement
  if (!parent) return
  const those = new Set<Element>(all)
  const now = Array.from(parent.children).filter((one) => those.has(one))
  if (now.length !== all.length || now.every((one, i) => one === all[i])) return
  const marks = marked()
  const has = document.activeElement
  const holds = (node: Node | null) => (node === null ? -1 : all.findIndex((one) => one.contains(node)))
  const stays = [holds(has), holds(marks?.from ?? null), 0].find((at) => at >= 0) ?? 0
  /** The next one of these that stands behind it, or before it. */
  const beside = (one: Element | undefined, way: 'nextElementSibling' | 'previousElementSibling') => {
    let next = one?.[way]
    while (next && !those.has(next)) next = next[way]
    return next
  }
  for (let i = stays - 1; i >= 0; i--) {
    const [one, next] = [all[i], all[i + 1]]
    if (one && next && beside(one, 'nextElementSibling') !== next) move(one, () => { next.before(one) })
  }
  for (let i = stays + 1; i < all.length; i++) {
    const [one, before] = [all[i], all[i - 1]]
    if (one && before && beside(one, 'previousElementSibling') !== before) move(one, () => { before.after(one) })
  }
  const after = marked()
  if (marks && (after?.from !== marks.from || after.to !== marks.to) && document.activeElement === has) {
    document.getSelection()?.setBaseAndExtent(marks.from, marks.fromAt, marks.to, marks.toAt)
  }
}
