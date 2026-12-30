import { useLayoutEffect, useState, type ReactNode } from 'react'
import { useGoesAway, type ReturnTo } from './hanging.ts'

interface WhileHereProps {
  className?: string
  role?: 'status'
  isOwn?: () => boolean
  returnTo?: (parent: HTMLElement) => HTMLElement | null | undefined
  children: ReactNode | ((back: ReturnTo) => ReactNode)
}

/** Another window can take these controls away. Give an open list or question the same way back. */
export function WhileHere({ returnTo, isOwn, children, ...props }: WhileHereProps) {
  const [{ remember, back }] = useState(() => {
    let where: ReturnTo | undefined
    return {
      remember: (to: ReturnTo) => { where = to },
      back: () => where?.(),
    }
  })
  const box = useGoesAway<HTMLDivElement>(back, isOwn)
  useLayoutEffect(() => {
    const parent = box.current?.parentElement
    remember(() => parent && returnTo?.(parent))
  }, [box, remember, returnTo])
  return <div ref={box} {...props}>{typeof children === 'function' ? children(back) : children}</div>
}
