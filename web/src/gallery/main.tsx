import '../theme/theme.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { AnyTexts } from './any-texts.tsx'
import { CrewScreens } from './crew.tsx'
import { Gallery } from './gallery.tsx'

const root = document.getElementById('root')
if (!root) throw new Error('gallery.html has no element with the id "root".')
const only = new URLSearchParams(window.location.search).get('only')
createRoot(root).render(
  <StrictMode>
    {only === 'texts' ? <AnyTexts /> : only === 'crew' ? <CrewScreens /> : <Gallery />}
  </StrictMode>,
)
