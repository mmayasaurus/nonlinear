import { useState } from 'react'
import { I18nProvider } from 'react-aria-components/I18nProvider'
import { LinksProvider } from '../parts/link.tsx'
import { toast, Toasts } from '../parts/toast.tsx'
import { fonts } from '../theme/fonts.ts'
import { usualLook, useLook, type Look } from '../theme/look.ts'
import { themes } from '../theme/palettes.ts'
import { Board } from './board.tsx'
import { Buttons } from './buttons.tsx'
import { Days } from './days.tsx'
import { Finding } from './finding.tsx'
import { Forms } from './forms.tsx'
import { Marks } from './marks.tsx'
import { Menus } from './menus.tsx'
import { Off } from './off.tsx'
import { WaitingScreens } from './screens-waiting.tsx'
import { Texts } from './texts.tsx'
import { Words } from './words.tsx'
import './gallery.css'

const known = { title: 'Two agents can’t claim the same issue', href: '#TST-14' }
const say = (address: string) => {
  toast({ text: `This would open ${address}`, icon: 'link' })
}

/** What the app has to say about the Mac's region: `gallery.html?region=en-AT`. */
const region = new URLSearchParams(window.location.search).get('region')

/** `gallery.html?theme=indigo&mode=dark&font=lexend` */
function asked(): Look {
  const from = new URLSearchParams(window.location.search)
  const mode = from.get('mode')
  return {
    theme: from.get('theme') ?? usualLook.theme,
    mode: mode === 'light' || mode === 'dark' ? mode : 'mac',
    font: from.get('font') ?? usualLook.font,
  }
}

export function Gallery() {
  const [look, setLook] = useState(asked)
  useLook(look)
  const choose = (key: keyof Look, from: readonly { id: string; name: string }[]) => (
    <label>
      {key}{' '}
      <select
        value={look[key]}
        onChange={({ target }) => {
          setLook({ ...look, [key]: target.value })
        }}
      >
        {from.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  )
  const page = (
    <LinksProvider openLink={say} issue={(id) => (id === 'TST-14' ? known : undefined)}>
    <main className="gallery" tabIndex={-1}>
      <header className="gallery-top">
        <h1>Gallery</h1>
        {choose('theme', themes)}
        {choose('mode', ['light', 'dark', 'mac'].map((id) => ({ id, name: id })))}
        {choose('font', fonts)}
      </header>
      <Marks />
      <Buttons />
      <Forms />
      <Menus />
      <Finding />
      <Days />
      <Board />
      <Off />
      <Words />
      <WaitingScreens />
      <Texts />
    </main>
    <Toasts />
    </LinksProvider>
  )
  return region === null ? page : <I18nProvider locale={region}>{page}</I18nProvider>
}
