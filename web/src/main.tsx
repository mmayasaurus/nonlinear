// First, before anything else can look for the key.
import { given } from './given.ts'
import './theme/theme.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { Store } from './store/store.ts'

const root = document.getElementById('root')
if (!root) {
  throw new Error('index.html has no element with the id "root" to put the window in.')
}
const store = given.carrier && new Store(given.carrier)
store?.start()
// A screen that breaks says so itself, see `Broke` in screens/shell. React would write it into
// the console as well, and nothing of ours writes there.
createRoot(root, { onCaughtError: () => undefined }).render(
  <StrictMode>
    <App store={store} locale={given.locale} />
  </StrictMode>,
)
