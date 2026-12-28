import '../theme/theme.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { IconsProvider } from '../icons/ink.tsx'
import { AnyBoth } from './any-both.tsx'
import { AnyParts } from './any-parts.tsx'
import { AnyTexts } from './any-texts.tsx'
import { Gallery } from './gallery.tsx'
import { IconSets } from './icon-sets.tsx'
import { Issues } from './issues.tsx'
import { Lines } from './lines.tsx'
import { Presses } from './presses.tsx'
import { Shared } from './shared.tsx'

const root = document.getElementById('root')
if (!root) throw new Error('gallery.html has no element with the id "root".')
const from = new URLSearchParams(window.location.search)
const only = from.get('only')
createRoot(root).render(
  <StrictMode>
    {/* Nobody can choose a set in the window yet. Here it is in the address: `?icons=stamp`. */}
    <IconsProvider set={from.get('icons') ?? 'pencil'}>
      {only === 'texts' ? (
        <AnyTexts />
      ) : only === 'both' ? (
        <AnyBoth />
      ) : only === 'parts' ? (
        <AnyParts />
      ) : only === 'issues' ? (
        <Issues />
      ) : only === 'lines' ? (
        <Lines />
      ) : only === 'press' ? (
        <Presses />
      ) : only === 'shared' ? (
        <Shared />
      ) : only === 'icons' ? (
        <IconSets />
      ) : (
        <Gallery />
      )}
    </IconsProvider>
  </StrictMode>,
)
