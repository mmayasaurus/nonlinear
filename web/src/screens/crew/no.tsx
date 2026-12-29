import { Words } from '../../parts/long-words.tsx'
import './crew.css'

/** The server's no at the foot of a small window, in its own words. It is read out when it comes. */
export function No({ children }: { children: string }) {
  return (
    <span role="alert" className="crew-no">
      <Words>{children}</Words>
    </span>
  )
}
