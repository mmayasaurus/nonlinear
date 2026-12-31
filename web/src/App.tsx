import { I18nProvider } from 'react-aria-components/I18nProvider'
import { screens } from './screens/all.ts'
import { Shell } from './screens/shell/shell.tsx'
import { StoreProvider } from './store/hooks.tsx'
import type { Store } from './store/store.ts'
import { firstLook, useLook } from './theme/look.ts'

/** The whole page. `store` is missing if it was opened without a key. */
export function App({ store, locale }: { store: Store | undefined; locale: string }) {
  return (
    <I18nProvider locale={locale}>
      {store ? (
        <StoreProvider store={store} starting={(problem) => <Starting problem={problem} />}>
          <Shell lines={screens} />
        </StoreProvider>
      ) : (
        <NoKey />
      )}
    </I18nProvider>
  )
}

/** Somebody opened the address in a browser, or loaded the page again there. */
function NoKey() {
  useLook(firstLook)
  return (
    <main>
      <h1>Nonlinear</h1>
      <p>Open the Nonlinear app to see your issues. This page only works in the app.</p>
      <p>
        Testing in a browser? Open the full address printed at startup, including everything after #.
        Reopen that address every time, even after a reload.
      </p>
    </main>
  )
}

/** Before the first issues are here, and when they never come: the window has nothing to show
    then, so it says why itself. */
export function Starting({ problem }: { problem: string | undefined }) {
  useLook(firstLook)
  return (
    <main className="starting" tabIndex={-1} aria-busy={problem === undefined}>
      <h1>Nonlinear</h1>
      {problem !== undefined && <p role="alert">{problem}</p>}
    </main>
  )
}
