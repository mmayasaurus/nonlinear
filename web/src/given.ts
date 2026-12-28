import { toTheServer, type Carrier } from './store/carrier.ts'

declare global {
  interface Window {
    /** From the app. Each can be read once, and is gone then. */
    givenKey?: string
    givenRegion?: string
  }
}

/** What a test in a browser has behind the `#`, as `nonlinear-server --window-for-tests` and
    web/tests/ give it. A browser sends nothing of that anywhere. */
const inTheAddress = /^#key=(nlw_[\w-]+)$/

/** Takes the key and the region before anything else runs. That is why this is the first thing
    that main.tsx brings in. */
function take(): { carrier: Carrier | undefined; locale: string } {
  const { givenKey, givenRegion } = window
  const typed = inTheAddress.exec(window.location.hash)?.[1]
  // Nobody finds it in the address any more, and not by going back either.
  if (typed) window.history.replaceState(null, '', window.location.pathname + window.location.search)
  const key = givenKey ?? typed
  const region = /^(?:[A-Z]{2}|\d{3})$/.test(givenRegion ?? '') ? givenRegion : undefined
  return { carrier: key === undefined ? undefined : toTheServer(key), locale: `en-${region ?? 'US'}` }
}

/** The way to the server, and how days and numbers are written here. The key itself is in the
    carrier, and nothing else has it. */
export const given = take()
