/** A Mac selects the word under a right-click before it asks for a menu. Nobody chose that word, so
    what was selected before the press counts. Nothing while no right-click is on its way. */
let before: boolean | undefined

function isSelected(at: Node) {
  const now = window.getSelection()
  return now !== null && !now.isCollapsed && now.containsNode(at, true)
}

if (typeof window !== 'undefined') {
  const ends = () => { before = undefined }
  window.addEventListener('pointerdown', ({ target, button, ctrlKey }) => {
    before = (button === 2 || ctrlKey) && target instanceof Node ? isSelected(target) : undefined
  }, true)
  window.addEventListener('contextmenu', () => { setTimeout(ends) }, true)
  // A right-click that asked for no menu. What is selected after it counts again.
  window.addEventListener('keydown', ends, true)
}

/** Somebody chose text here, so a right-click is about that text and not about the line. A word that
    only the right-click itself selected is let go of. */
export function hasChosenText(at: Element) {
  const now = isSelected(at)
  if (before === undefined || before) return now
  if (now) window.getSelection()?.removeAllRanges()
  return false
}
