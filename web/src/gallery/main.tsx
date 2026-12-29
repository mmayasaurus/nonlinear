import '../theme/theme.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { IconsProvider } from '../icons/ink.tsx'
import { Page } from './pages.tsx'

const root = document.getElementById('root')
if (!root) throw new Error('gallery.html has no element with the id "root".')
const from = new URLSearchParams(window.location.search)
createRoot(root).render(
  <StrictMode>
    {/* Nobody can choose a set in the window yet. Here it is in the address: `?icons=stamp`. */}
    <IconsProvider set={from.get('icons') ?? 'pencil'}>
      <Page only={from.get('only')} />
    </IconsProvider>
  </StrictMode>,
)
