import '../theme/theme.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { AnyBoth } from './any-both.tsx'
import { AnyParts } from './any-parts.tsx'
import { AnyTexts } from './any-texts.tsx'
import { Gallery } from './gallery.tsx'
import { Issues } from './issues.tsx'
import { Lines } from './lines.tsx'
import { Presses } from './presses.tsx'
import { isScreen, OneScreen } from './screens-waiting.tsx'
import { Shared } from './shared.tsx'

const root = document.getElementById('root')
if (!root) throw new Error('gallery.html has no element with the id "root".')
const only = new URLSearchParams(window.location.search).get('only')
createRoot(root).render(
  <StrictMode>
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
    ) : isScreen(only) ? (
      <OneScreen name={only} />
    ) : (
      <Gallery />
    )}
  </StrictMode>,
)
