import { use, useCallback, useLayoutEffect, useRef, useState, type ComponentProps, type RefObject } from 'react'
import { AnyWords } from '../any-words.tsx'
import { AWAY, ONLY_HERE, offToWrite } from '../away.ts'
import { IconButton } from '../button.tsx'
import { Field } from '../field.tsx'
import { useLinks } from '../link.tsx'
import { AllOff, StillWrites } from '../off.tsx'
import { canWriteHere, PageText, type FocusEditor } from './page-text.tsx'

/** The ordinary Markdown field until somebody asks for formatting. Keep taking letters in
    the field while the page editor loads. Both write straight into the same draft. */
export function PageField({ focusRef, onCome, onLeave, ...props }: ComponentProps<typeof Field> & { focusRef?: RefObject<FocusEditor | null> | undefined; onCome?: () => void; onLeave?: () => void }) {
  const { label, value = '', onChange, end, look = 'large', placeholder, hint, off, isReadOnly } = props
  const around = use(AllOff)
  const links = useLinks()
  const [asked, ask] = useState(false)
  const [editor, opened] = useState<HTMLElement>()
  const [failed, fail] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const goBack = useRef(false)
  const enabled = !isReadOnly && offToWrite(off ?? around) === undefined
  const rich = enabled && editor !== undefined
  const failedToOpen = useCallback(() => {
    opened(undefined)
    fail(true)
    ask(false)
  }, [])
  useLayoutEffect(() => {
    if (rich && (document.activeElement === document.body || box.current?.contains(document.activeElement))) editor.focus()
    else if (goBack.current) {
      goBack.current = false
      const field = box.current?.querySelector('textarea')
      field?.focus()
      if (field) field.setSelectionRange(field.value.length, field.value.length)
    }
  }, [rich, editor])
  const toggle = (
    <StillWrites>
      <IconButton
        icon={rich ? 'text' : 'write'}
        size={26}
        label={rich ? 'Show as text' : 'Format text'}
        onPress={() => {
          if (rich) {
            goBack.current = true
            opened(undefined)
          }
          fail(false)
          ask(!rich)
        }}
      />
    </StillWrites>
  )
  return (
    <div
      ref={box}
      className="page-field"
      onFocus={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) onCome?.() }}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) onLeave?.() }}
    >
      <div
        hidden={rich}
        onInput={({ target, nativeEvent }) => {
          if (!(nativeEvent instanceof InputEvent) || nativeEvent.isComposing || nativeEvent.data !== '/') return
          if (target instanceof HTMLTextAreaElement && target.selectionEnd === target.value.length && /(?:^|\s)\/$/.test(target.value) && canWriteHere(target.value)) ask(true)
        }}
      >
        <Field {...props} end={rich ? undefined : enabled && canWriteHere(value) ? <>{toggle}<AnyWords inRow>{end}</AnyWords></> : end} />
      </div>
      {failed && <p role="alert">The editor couldn’t open. Keep writing as text.</p>}
      {asked && enabled && (
        <div hidden={!rich} className={`field field-${look}`}>
          <div className={end ? 'field-box field-box-end' : 'field-box'}>
            <PageText
              text={value}
              name={label}
              onText={(now) => { onChange?.(now) }}
              writes={{
                field: { focusRef, opened, failed: failedToOpen, hint: placeholder },
                onCome: () => {},
                onLeave: () => {},
                onHold: () => {},
                onGo: (to) => { links?.onGo?.(to) },
              }}
            />
            {toggle}
            {rich && <AnyWords inRow>{end}</AnyWords>}
          </div>
          {hint && <span className="field-hint"><AnyWords>{hint}</AnyWords></span>}
          {(off ?? around) === AWAY && <span className="field-only-here">{ONLY_HERE}</span>}
        </div>
      )}
    </div>
  )
}
