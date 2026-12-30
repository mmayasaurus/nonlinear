import { Heading } from 'react-aria-components/Dialog'
import { Icon } from '../../icons/icon.tsx'
import { capsFor, capsOfLine, keyGroups, type Does } from '../../keys.ts'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Keys } from '../../parts/keys.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import './shortcuts.css'

interface ShortcutsProps {
  isOpen: boolean
  onClose: () => void
  /** Whether what a key does is there in this window. Without it all of them are. */
  isThere?: ((does: Does) => boolean) | undefined
  /** Opens the guide for the screen behind this list. */
  onGuide?: (() => void) | undefined
}

/** The list of all shortcuts. It comes from `src/keys.ts`, as what the keys do. */
export function Shortcuts({ isOpen, onClose, isThere = () => true, onGuide }: ShortcutsProps) {
  const groups = keyGroups
    .map((group) => ({ ...group, lines: group.lines.filter(({ does }) => does.some(({ id }) => isThere(id))) }))
    .filter(({ lines }) => lines.length > 0)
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
              {groups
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
      {onGuide && (
        <footer className="shortcuts-guide">
          <Icon name="help" size={20} color="acc" />
          <div className="shortcuts-guide-words">
            <strong>Looking for how something works?</strong>
            <span>Open the guide for this screen.</span>
          </div>
          <Button
            look="secondary"
            size="medium"
            onPress={() => {
              onClose()
              onGuide()
            }}
          >
            Open the guide
            <Keys press={capsFor('guide')} silent />
          </Button>
        </footer>
      )}
    </Dialog>
  )
}
