import { useState, type RefObject } from 'react'
import { Line } from '../../phone/parts/press.tsx'
import { Sheet } from '../../phone/parts/sheet.tsx'
import { useHold } from './hold.ts'
import { copyLater } from '../../screens/copying.ts'

export function HeldRow({ ground }: { ground: RefObject<HTMLElement | null> }) {
  const [link, setLink] = useState<HTMLAnchorElement>()
  useHold((target) => {
    if (document.querySelector('.veil-of-phone') || !(target instanceof Element) || !ground.current?.contains(target)) return
    return target.closest('a.row[href], .issue-page-of-phone h1')
  }, (row) => {
    if (row instanceof HTMLAnchorElement) setLink(row)
    else ground.current?.querySelector<HTMLButtonElement>('[aria-label="Issue actions"]')?.click()
    return true
  })
  if (!link) return null
  const href = link.getAttribute('href') ?? ''
  const close = () => { setLink(undefined) }
  return (
    <Sheet title={link.querySelector('.row-what')?.textContent ?? link.innerText} isOpen onClose={close} returnTo={() => link}>
      <ul>
        <li onClickCapture={close}><Line icon="away" href={href}>Open</Line></li>
        <li><Line icon="link" onPress={() => { copyLater('the link', Promise.resolve(href)); close() }}>Copy link</Line></li>
      </ul>
    </Sheet>
  )
}
