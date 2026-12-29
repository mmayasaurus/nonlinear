import type { ConsoleMessage } from '@playwright/test'

/** WebKit says this on a slow computer, of a file that the page asks for ahead and uses a few
    seconds later. It is about the computer and not about the page: only the bundler asks ahead,
    for what an `import()` takes at once, and `scripts/ahead.test.ts` watches that it stays so. */
export function isOnlySlow(message: ConsoleMessage): boolean {
  return message.type() === 'warning' && message.text().includes('was preloaded using link preload but not used within a few seconds')
}
