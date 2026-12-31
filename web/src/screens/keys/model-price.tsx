import { When } from '../../parts/ago.tsx'
import { TextLink } from '../../parts/link.tsx'
import { About } from '../said/about.tsx'
import './model-price.css'

export function PriceHeading() {
  return (
    <span className="price-heading">
      Prices for 1M tokens
      <About what="How model prices work">One million tokens are about 1,400 pages. “In” is what the model reads, “out” is what it writes.</About>
    </span>
  )
}

interface PriceNoteProps {
  words: string
  asOf?: number | null | undefined
  /** Only an ID returned in the company's list, never a typed name. */
  listed?: string | undefined
  company?: string | undefined
}

export function PriceNote({ words, asOf, listed, company }: PriceNoteProps) {
  const parts = company === 'openrouter' && listed ? listed.split('/') : []
  return (
    <p className="price-note">
      {words}
      {asOf != null && <> · <When at={asOf} form="date" /></>}
      {parts.length > 0 && parts.every((part) => part && part !== '.' && part !== '..') && (
        <> <TextLink href={new URL(parts.map(encodeURIComponent).join('/'), 'https://openrouter.ai/').href}>More on OpenRouter ↗</TextLink></>
      )}
    </p>
  )
}
