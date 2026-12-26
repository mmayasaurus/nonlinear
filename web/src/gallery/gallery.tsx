import { useState } from 'react'
import { Toasts } from '../parts/toast.tsx'
import { fonts } from '../theme/fonts.ts'
import { usualLook, useLook, type Look } from '../theme/look.ts'
import { themes } from '../theme/palettes.ts'
import { Board } from './board.tsx'
import { Buttons } from './buttons.tsx'
import { Forms } from './forms.tsx'
import { Marks } from './marks.tsx'
import { Menus } from './menus.tsx'
import { Off } from './off.tsx'
import { Texts } from './texts.tsx'
import { Words } from './words.tsx'
import './gallery.css'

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
  return (
    <>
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
      <Board />
      <Off />
      <Words />
      <Texts />
    </main>
    <Toasts />
    </>
  )
}
