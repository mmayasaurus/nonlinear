import { useEffect, useState } from 'react'
import { BothValues } from '../parts/both-values.tsx'
import { usualLook, useLook } from '../theme/look.ts'

/** Nothing but the window with two texts that a test wants to see: `gallery.html?only=both`,
    and then the event `gallery-both` with them. Without any it closes. */
export function AnyBoth() {
  // In the fonts of the window, because each one takes its own time.
  useLook(usualLook)
  const [texts, setTexts] = useState<readonly [string, string] | null>(null)
  useEffect(() => {
    const onTexts = (event: Event) => {
      setTexts((event as CustomEvent<readonly [string, string] | null>).detail)
    }
    window.addEventListener('gallery-both', onTexts)
    return () => {
      window.removeEventListener('gallery-both', onTexts)
    }
  }, [])
  const close = () => {
    setTexts(null)
  }
  const side = (title: string, text = '') => ({ title, text, face: <i />, note: 'Now', press: `Keep ${title}`, onPress: close })
  return (
    <>
      <h1>Gallery</h1>
      <main tabIndex={-1} />
      <BothValues
        title="Two texts"
        isOpen={texts !== null}
        onClose={close}
        texts={[side('One', texts?.[0]), side('Other', texts?.[1])]}
      />
    </>
  )
}
