// By itself, because the worker of the map asks it too, and nothing of a page is there.

/** The kinds of status that finish an issue, as the core has them. */
const finishing = ['done', 'canceled', 'duplicate']

export function finishes(kind: string): boolean {
  return finishing.includes(kind)
}
