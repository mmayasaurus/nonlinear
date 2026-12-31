import { useState, type KeyboardEvent, type RefObject } from 'react'
import { Button } from '../button.tsx'
import { Field } from '../field.tsx'
import { Menu, MenuItem, MenuSection } from '../menu.tsx'
import { addressOfFile, FAR_HINT, farPicture, fileIn, widths } from './files.tsx'
import type { OpenedPage } from './milkdown.ts'
import { changePicture, type PictureAttrs } from './pictures.ts'

interface PictureBarProps {
  page: OpenedPage
  picture: PictureAttrs
  /** It shows by now, although it is on the internet. */
  isShown: boolean
  at: { left: number; top: number }
  /** Enter in the text leads here. */
  caption: RefObject<HTMLInputElement | null>
  onOpen: (to: string) => void
  onFar: (url: string) => Promise<void>
  onTurning: (isOpen: boolean) => void
  onDone: () => void
}

/** The bar over a picture that is chosen: what is written below it, and how wide it is. Tab leads to
    it from the text, and Esc back. */
export function PictureBar({ page, picture: { src, alt }, isShown, at, caption, onOpen, onFar, onTurning, onDone }: PictureBarProps) {
  const [problem, setProblem] = useState<string>()
  const [isLoading, setLoading] = useState(false)
  const file = fileIn(src)
  const far = farPicture(src)
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    onDone()
  }
  return (
    <div className="pop page-format page-format-link page-picture-bar" role="group" aria-label="Picture" style={at} onKeyDown={onKeyDown}>
      <Field
        inputRef={caption}
        label="Caption"
        hideLabel
        placeholder="Add a caption"
        width={220}
        value={alt}
        onChange={(words) => { page.run(changePicture({ alt: words })) }}
        onKeyDown={({ key }) => { if (key === 'Enter') onDone() }}
      />
      {file && (
        <Menu label="Size" side="bottom start" onOpenChange={onTurning} button={<Button look="quiet" size="small" label={`Size, currently ${nameOf(file.width)}`}>{nameOf(file.width)}</Button>} returnTo={() => page.view.dom}>
          <MenuSection label="Size" value={String(file.width)} onChange={(to: string) => { page.run(changePicture({ src: addressOfFile(file.id, Number(to)) })); onDone() }}>
            {widths.map(({ width, words }) => <MenuItem key={width} id={String(width)}>{words}</MenuItem>)}
          </MenuSection>
        </Menu>
      )}
      {far !== undefined && !isShown && (
        <Button
          size="small"
          isPending={isLoading}
          onPress={() => {
            setLoading(true)
            setProblem(undefined)
            onFar(far).catch((why: unknown) => { setProblem(why instanceof Error ? why.message : String(why)) }).finally(() => { setLoading(false) })
          }}
        >
          Show it
        </Button>
      )}
      <Button look="quiet" size="small" onPress={() => { onOpen(src.split('#')[0] ?? src) }}>{file ? 'Open' : 'Open link'}</Button>
      {far !== undefined && !isShown && <span role="status" className="page-shot-says">{problem ?? FAR_HINT}</span>}
    </div>
  )
}

const nameOf = (now: number) => widths.find(({ width }) => width === now)?.words ?? `${String(now)}%`
