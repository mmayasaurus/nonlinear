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
createRoot(root).render(
  <StrictMode>
    <App store={store} locale={given.locale} />
  </StrictMode>,
)
