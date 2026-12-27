import { useEffect } from 'react'
import { I18nProvider } from 'react-aria-components/I18nProvider'
import { NotSaved } from './not-saved.tsx'
import { Toasts } from './parts/toast.tsx'
import { StoreProvider, usePref, useStore } from './store/hooks.tsx'
import type { Store } from './store/store.ts'
import { usualLook, useLook, type Look } from './theme/look.ts'

/** The whole page. `store` is missing if it was opened without a key. */
export function App({ store, locale }: { store: Store | undefined; locale: string }) {
  return (
    <I18nProvider locale={locale}>
      {store ? (
        <StoreProvider store={store} starting={(problem) => <Starting problem={problem} />}>
          <Window />
        </StoreProvider>
      ) : (
        <NoKey />
      )}
    </I18nProvider>
  )
}

/** Somebody opened the address in a browser, or loaded the page again there. */
function NoKey() {
  useLook(usualLook)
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

function Starting({ problem }: { problem: string | undefined }) {
  useLook(usualLook)
  return (
    <main tabIndex={-1} aria-busy={problem === undefined}>
      <h1>Nonlinear</h1>
      {problem !== undefined && <p role="alert">{problem}</p>}
    </main>
  )
}

/** What the owner chose for the whole window. */
function useChosenLook() {
  const [theme] = usePref<string>('look.theme', usualLook.theme)
  const [mode] = usePref<string>('look.mode', usualLook.mode)
  const [font] = usePref<string>('look.font', usualLook.font)
  const isMode = (one: string): one is Look['mode'] => one === 'light' || one === 'dark' || one === 'mac'
  useLook({ theme, mode: isMode(mode) ? mode : usualLook.mode, font })
}

/** The menu of the Mac asks for a page. If nobody took that, the address would be loaded anew,
    and what isn't saved would be gone. */
function useStaysIfUnsaved() {
  const store = useStore()
  useEffect(() => {
    const onGo = (event: Event) => {
      if (store.hasUnsaved()) event.preventDefault()
    }
    window.addEventListener('nonlinear:go', onGo)
    return () => {
      window.removeEventListener('nonlinear:go', onGo)
    }
  }, [store])
}

function Window() {
  useChosenLook()
  useStaysIfUnsaved()
  return (
    <>
      <main tabIndex={-1}>
        <h1>Nonlinear</h1>
      </main>
      <Toasts>
        <NotSaved />
      </Toasts>
    </>
  )
}
