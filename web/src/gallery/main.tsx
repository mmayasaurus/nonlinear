import '../theme/theme.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Page } from './pages.tsx'

const root = document.getElementById('root')
if (!root) throw new Error('gallery.html has no element with the id "root".')
createRoot(root).render(
  <StrictMode>
    <Page only={new URLSearchParams(window.location.search).get('only')} />
  </StrictMode>,
)
