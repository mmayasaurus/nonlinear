// How the editor draws a picture. It is no part of React, so it is drawn by hand, as `PagePicture`
// draws it in a text that is only read.
import { NodeSelection, Plugin, TextSelection, type Command } from '@milkdown/kit/prose/state'
import { wordNodes } from '../long-words.tsx'
import { farPicture, fileIn, type FilesHere } from './files.tsx'

export interface PictureAttrs {
  src: string
  alt: string
  title: string
}

/** The pictures from the internet that somebody asked to see, for as long as the page is open. */
export type Shown = Map<string, string>

export const pictureViews = (files: () => FilesHere | undefined, far: Shown, draws: Set<() => void>) =>
  new Plugin({
    props: {
      nodeViews: {
        image: (first) => {
          let node = first
          const dom = document.createElement('span')
          const img = document.createElement('img')
          const caption = document.createElement('span')
          caption.className = 'page-caption'
          /** Which one is loaded or on its way, and which version of it. */
          let loaded: string | undefined
          const draw = () => {
            const { src, alt } = node.attrs as PictureAttrs
            const at = fileIn(src)
            const file = at && files()?.one(at.id)
            const shown = far.get(src)
            const isShown = file?.isPicture === true || shown !== undefined
            dom.className = isShown ? 'page-shot' : 'page-leads page-picture'
            dom.style.width = isShown ? `${String(at?.width ?? 100)}%` : ''
            if (isShown) {
              dom.removeAttribute('data-picture')
              img.alt = alt || file?.name || 'Picture'
              caption.replaceChildren(...wordNodes(alt))
              dom.replaceChildren(img, ...(alt === '' ? [] : [caption]))
              if (shown !== undefined) {
                loaded = undefined
                img.src = shown
              } else if (at && loaded !== `${String(at.id)} ${file?.sha ?? ''}`) {
                const which = `${String(at.id)} ${file?.sha ?? ''}`
                loaded = which
                img.removeAttribute('src')
                files()?.load(at.id).then(
                  (address) => { if (loaded === which) img.src = address },
                  () => {
                    // Asked again with the next look at the page.
                    if (loaded === which) loaded = undefined
                  },
                )
              }
              return
            }
            loaded = undefined
            dom.dataset['picture'] = src
            dom.replaceChildren(...wordNodes(alt ? `Picture: ${alt}` : 'Picture'))
            if (farPicture(src) !== undefined) dom.append(' · select it to show it here')
          }
          draws.add(draw)
          draw()
          return {
            dom,
            update: (next) => {
              if (next.type !== node.type) return false
              node = next
              draw()
              return true
            },
            ignoreMutation: () => true,
            destroy: () => { draws.delete(draw) },
          }
        },
      },
    },
  })

/** Changes the picture that is chosen, and it stays chosen. */
export const changePicture = (to: Partial<PictureAttrs>): Command => ({ selection, tr }, dispatch) => {
  if (!(selection instanceof NodeSelection) || selection.node.type.name !== 'image') return false
  tr.setNodeMarkup(selection.from, null, { ...selection.node.attrs, ...to })
  dispatch?.(tr.setSelection(NodeSelection.create(tr.doc, selection.from)))
  return true
}

/** The bar is done. The next letter goes after the picture, not in its place. */
export const leavePicture: Command = ({ selection, tr }, dispatch) => {
  if (!(selection instanceof NodeSelection) || selection.node.type.name !== 'image') return false
  dispatch?.(tr.setSelection(TextSelection.create(tr.doc, selection.to)).scrollIntoView())
  return true
}
