import { usualLook, useLook } from './theme/look.ts'

export function App() {
  useLook(usualLook)
  return (
    <main>
      <h1>Nonlinear</h1>
    </main>
  )
}
