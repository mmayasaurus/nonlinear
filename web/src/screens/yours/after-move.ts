/** React Aria puts the focus in order itself, 50 milliseconds after something was let go. */
const LATER = 100

/** For a list in which a line moves by the keys. While it moves, the focus is on the mark between
    two lines, and that goes away. React Aria doesn't always give the focus back to a line then, and
    the next key would belong to nobody. If it is nowhere, the line that moved gets it. */
export function focusAfterMove(lineOf: () => HTMLElement | null | undefined) {
  setTimeout(() => {
    const { activeElement } = document
    if (!activeElement || activeElement === document.body) lineOf()?.focus()
  }, LATER)
}
