import { useState, type RefObject } from 'react'
import { Line } from '../../phone/parts/press.tsx'
import { Sheet } from '../../phone/parts/sheet.tsx'
import { useHold } from './hold.ts'
import { destinations } from './actions.tsx'

export function HeldRow({ ground }: { ground: RefObject<HTMLElement | null> }) {
  const [link, setLink] = useState<HTMLAnchorElement>()
  useHold((target) => {
    if (!(target instanceof Element) || !ground.current?.contains(target)) return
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
        {destinations(href).map((line) => (
          <li key={line.id}>
            <Line icon={line.icon} isDisabled={'off' in line && !!line.off} now={'off' in line ? line.off : undefined}
              onPress={() => { line.onDo(); close() }}>{line.words}</Line>
          </li>
        ))}
        <li><Line icon="away" href={href}>Open</Line></li>
      </ul>
    </Sheet>
  )
}
