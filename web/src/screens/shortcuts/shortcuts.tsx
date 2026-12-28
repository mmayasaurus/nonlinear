import { Heading } from 'react-aria-components/Dialog'
import { capsOfLine, keyGroups } from '../../keys.ts'
import { Dialog } from '../../parts/dialog.tsx'
import { Keys } from '../../parts/keys.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import './shortcuts.css'

interface ShortcutsProps {
  isOpen: boolean
  onClose: () => void
}

/** The list of all shortcuts. It comes from `src/keys.ts`, as what the keys do. */
export function Shortcuts({ isOpen, onClose }: ShortcutsProps) {
  return (
    <Dialog label="Shortcuts" width={760} isOpen={isOpen} onClose={onClose} close="Close">
      <Scroller label="Shortcuts" className="shortcuts">
        <header className="shortcuts-head">
          <Heading slot="title">Shortcuts</Heading>
          <p>Single keys do nothing while you type.</p>
        </header>
        <div className="shortcuts-sides">
          {(['left', 'right'] as const).map((side) => (
            <div key={side} className="shortcuts-side">
              {keyGroups
                .filter((group) => group.side === side)
                .map(({ title: name, lines }) => (
                  <section key={name}>
                    <h3>{name}</h3>
                    <dl>
                      {lines.map((line) => (
                        <div key={line.words} className="shortcuts-line">
                          <dt>{line.words}</dt>
                          <dd>
                            <Keys press={capsOfLine(line)} />
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                ))}
            </div>
          ))}
        </div>
      </Scroller>
    </Dialog>
  )
}
