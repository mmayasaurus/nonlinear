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
      <p>This page only opens inside the Nonlinear app. Open the app, and you see your issues there.</p>
      <p>
        If you test Nonlinear in a browser: open the whole address that it printed when it started, with
        everything behind the #. It has to be opened again each time, also after a reload.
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
