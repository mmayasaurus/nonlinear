import { useState, type KeyboardEvent, type ReactNode } from 'react'
import { Toolbar } from 'react-aria-components/Toolbar'
import type { Command } from '@milkdown/kit/prose/state'
import { Button } from '../button.tsx'
import { isComposing } from '../composing.ts'
import { Field } from '../field.tsx'
import { localLink } from '../markdown.tsx'
import { webAddress } from '../link.tsx'
import { Menu, MenuItem, MenuSection } from '../menu.tsx'
import { codeOff, hasLook, kindOf, linkAt, setLink, toggleHighlight, toggleLook, turnInto, type Kind, type Look } from './commands.ts'
import { kinds } from './insert-menu.tsx'
import type { OpenedPage } from './milkdown.ts'

const looks: readonly { look: Look; words: string; keys: string; sign: ReactNode }[] = [
  { look: 'strong', words: 'Bold', keys: '⌘B', sign: <b>B</b> },
  { look: 'emphasis', words: 'Italic', keys: '⌘I', sign: <i>I</i> },
  { look: 'strike_through', words: 'Strikethrough', keys: '⇧⌘X', sign: <s>S</s> },
  { look: 'inlineCode', words: 'Code', keys: '⌘E', sign: <code>{'</>'}</code> },
]

/** The bar over chosen words. Tab leads to it from the text, and Esc back. */
export function FormatBar({ page, at, onTurning, onDone, onNote }: { onNote?: () => void; page: OpenedPage; at: { left: number; top: number }; onTurning: (isOpen: boolean) => void; onDone: () => void }) {
  const { state } = page.view
  const [address, setAddress] = useState<string>()
  const run = (command: Command) => {
    page.run(command)
  }
  const kind = kindOf(state)
  const had = linkAt(state)
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return
    // Only this bar goes, and not the page behind it.
    event.preventDefault()
    event.stopPropagation()
    onDone()
  }
  if (address !== undefined) {
    const leads = asAddress(address)
    const add = () => {
      if (leads === undefined) return
      run(setLink(leads))
      onDone()
    }
    return (
      <div className="pop page-format page-format-link" style={at} onKeyDown={onKeyDown}>
        <Field
          label="Web address"
          hideLabel
          placeholder="Web address"
          width={260}
          autoFocus
          value={address}
          onChange={setAddress}
          error={address.trim() !== '' && leads === undefined && 'Enter an address such as example.com.'}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || isComposing(event)) return
            // WebKit would insert the newline into the selection we return to.
            event.preventDefault()
            add()
          }}
        />
        <Button look="primary" size="small" isDisabled={leads === undefined} onPress={add}>{had === undefined ? 'Add link' : 'Save link'}</Button>
        {had !== undefined && <Button size="small" onPress={() => { run(setLink('')); onDone() }}>Remove link</Button>}
      </div>
    )
  }
  return (
    <div className="pop page-format" style={at} onKeyDown={onKeyDown}>
      <Toolbar aria-label="Format" className="page-format-row">
        {kind !== undefined && (
          <>
            <Menu label="Turn into" side="bottom start" onOpenChange={onTurning} button={<Button look="quiet" size="small" label={`Turn into, currently ${nameOf(kind)}`}>{nameOf(kind)}</Button>} returnTo={() => page.view.dom}>
              <MenuSection label="Turn into" value={kind} onChange={(to: Kind) => { run(turnInto(to)); onDone() }}>
                {kinds.map((one) => <MenuItem key={one.kind} id={one.kind} icon={one.icon} off={one.kind === 'code' ? codeOff(state) : undefined}>{one.words}</MenuItem>)}
              </MenuSection>
            </Menu>
            <span className="page-format-rule" />
          </>
        )}
        {looks.map(({ look, words, keys, sign }) => (
          <Button key={look} look="quiet" size="small" again aria-pressed={hasLook(state, look)} label={`${words}, ${keys}`} onPress={() => { run(toggleLook(look)) }}>
            {sign}
          </Button>
        ))}
        <Button look="quiet" size="small" again label="Highlight" onPress={() => { run(toggleHighlight) }}><mark className="page-marked">A</mark></Button>
        <span className="page-format-rule" />
        <Button look="quiet" size="small" icon="link" aria-pressed={had !== undefined} onPress={() => { setAddress(had ?? '') }}>Link</Button>
        {onNote && <Button look="quiet" size="small" onPress={onNote}>Note</Button>}
      </Toolbar>
    </div>
  )
}

const nameOf = (kind: Kind) => kinds.find((one) => one.kind === kind)?.words ?? 'Text'

/** What was typed, as an address that opens. Nobody has to type `https://`. */
function asAddress(typed: string): string | undefined {
  const words = typed.trim()
  if (localLink(words, false)) return words
  if (words === '' || /\s/.test(words)) return undefined
  if (/^[a-z][a-z0-9+.-]*:/i.test(words) && !/^[^/]*:\d/.test(words)) return webAddress(words)?.href
  return words.includes('.') || words.startsWith('localhost') ? webAddress(`https://${words}`)?.href : undefined
}
