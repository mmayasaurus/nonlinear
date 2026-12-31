// For development and for the tests only, and in nothing that ships: the window with screens
// that are made up. `npm run e2e` builds it, and web/tests/shell.spec.ts tries it.
import { given } from '../../../given.ts'
import '../../../theme/theme.css'
import { createRoot } from 'react-dom/client'
import { I18nProvider } from 'react-aria-components/I18nProvider'
import { Starting } from '../../../App.tsx'
import { StoreProvider } from '../../../store/hooks.tsx'
import { Store } from '../../../store/store.ts'
import type { CopyKind } from '../../../wire/CopyKind.ts'
import { faults } from '../screen.ts'
import { Shell } from '../shell.tsx'
import { madeUp } from './screens.tsx'
import './made-up.css'

const root = document.getElementById('root')
if (!root) throw new Error('shell.html has no element with the id "root".')
if (!given.carrier) throw new Error('This page needs the address that the test copy printed.')
const wrong = faults(madeUp)
if (wrong.length > 0) throw new Error(wrong.join(' '))

/** Which bar of a copy to show, whatever the server says it is: `?copy=backup`. Both are
    from a quarter past one today. */
const asked = new URLSearchParams(window.location.search).get('copy')
const made = new Date().setHours(13, 10, 0, 0)
const copy: CopyKind | undefined =
  asked === 'backup' ? { backup: { of: made } }
  : asked === 'practice' ? { practice: { filled: 'linear', since: made } }
  : asked === 'everyday' ? 'everyday'
  : undefined

const store = new Store(given.carrier)
store.start()
// A screen that breaks says so itself, see `Broke`. React would write it into the console too.
createRoot(root, { onCaughtError: () => undefined }).render(
  <I18nProvider locale={given.locale}>
    <StoreProvider store={store} starting={(problem) => <Starting problem={problem} />}>
      <Shell lines={madeUp} copy={copy} />
    </StoreProvider>
  </I18nProvider>,
)
