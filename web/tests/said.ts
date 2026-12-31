import type { ConsoleMessage, Request } from '@playwright/test'
import { asksOthers } from '../src/store/calls.ts'
import type { Call } from '../src/wire/Call.ts'

/** WebKit says this on a slow computer, of a file that the page asks for ahead and uses a few
    seconds later. It is about the computer and not about the page: only the bundler asks ahead,
    for what an `import()` takes at once, and `scripts/ahead.test.ts` watches that it stays so. */
export function isOnlySlow(message: ConsoleMessage): boolean {
  return message.type() === 'warning' && message.text().includes('was preloaded using link preload but not used within a few seconds')
}

/** The page ends a question by itself once nobody on it waits for the answer any more, but only
    one for which the server asks others first, such as what the AI accounts have left. WebKit
    calls that a failed request. Anything else that is cut off still counts as a fault. */
export function isOnlyEnded(request: Request): boolean {
  // On a Mac it is just this word, and on Linux it stands in a sentence. Playwright looks for it too.
  if (request.failure()?.errorText.includes('cancelled') !== true) return false
  const { pathname } = new URL(request.url())
  // Whoever compares with something else, or leaves the tab, stops following the folder.
  if (pathname.startsWith('/v1/folders/')) return true
  if (pathname !== '/v1/call') return false
  const call = request.postDataJSON() as Call | null
  return call !== null && asksOthers(call.op)
}
