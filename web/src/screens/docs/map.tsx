import { useMemo, useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { useClock } from '../../parts/ago.tsx'
import { IconButton } from '../../parts/button.tsx'
import { dayAt } from '../../parts/days.ts'
import { Field } from '../../parts/field.tsx'
import { Leads } from '../../parts/link.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Title } from '../../parts/title.tsx'
import type { PageOnMap } from '../../wire/PageOnMap.ts'
import { counted } from '../said/said.ts'
import type { PageLine } from './made-of.ts'
import { fromTop, inTree, type Branch } from './tree.ts'
import { needsCheck, onlyMe, stateInTable } from './words.ts'

interface PagesMapProps {
  /** The choice between this and the pages. */
  ways: ReactNode
  /** What it is a map of. */
  name: string
  pages: readonly PageLine[]
  /** How each begins, and how many link to it. Nothing until that is here. */
  more: readonly PageOnMap[] | undefined
  /** Why that isn’t here. */
  problem: string | undefined
  hrefOf: (page: PageLine) => string
  folded: readonly string[]
  onFold: (folded: string[]) => void
}

/** All pages as they lie in each other, with how each begins, whether it was checked and how many link
    to it: what one looks at to see which of them somebody should see to. */
export function PagesMap({ ways, name, pages, more, problem, hrefOf, folded, onFold }: PagesMapProps) {
  const [words, setWords] = useState('')
  const today = useClock(dayAt)
  const tree = useMemo(() => inTree(pages), [pages])
  const known = useMemo(() => new Map(more?.map((one) => [one.id, one])), [more])
  const typed = words.trim().toLowerCase()
  const fits = ({ page }: Branch): boolean => page.name.toLowerCase().includes(typed)
  /** With words to look for, a page also shows for one that lies in it, and nothing is folded. */
  const lines = (branches: readonly Branch[], depth: number): { branch: Branch; depth: number }[] =>
    branches.flatMap((branch) => {
      const inside = typed === '' && folded.includes(String(branch.id)) ? [] : lines(branch.inside, depth + 1)
      return typed === '' || fits(branch) || inside.length > 0 ? [{ branch, depth }, ...inside] : []
    })
  const shown = lines(tree, 0)
  const due = pages.filter(({ checked }) => needsCheck(checked)).length
  return (
    <div className="docs-map">
      <div className="docs-ways-bar">
        {ways}
        <Field label="Filter pages" hideLabel look="medium" placeholder="Filter pages" width={220} value={words} onChange={setWords} />
        <span role="status">{typed === '' ? `${counted(pages.length, 'page')}${due > 0 ? ` · ${String(due)} due for a check` : ''}` : `${String(shown.filter(({ branch }) => fits(branch)).length)} of ${counted(pages.length, 'page')}`}</span>
      </div>
      <Scroller label={`Map of ${name}`} className="docs-map-scroll">
        {!more && problem !== undefined && <p role="status" className="docs-map-none">{problem}</p>}
        <table>
          <thead>
            <tr><th scope="col">Page and first sentence</th><th scope="col">Checked</th><th scope="col">Links</th></tr>
          </thead>
          <tbody>
            {shown.map(({ branch: { id, page, inside }, depth }) => {
              const state = page.private ? onlyMe : stateInTable(page.checked, today)
              const { begins = '', links = 0 } = known.get(id) ?? {}
              const isFolded = typed === '' && folded.includes(String(id))
              const all = fromTop(inside).length
              return (
                <tr key={id}>
                  <td>
                    <div className="docs-map-page" style={{ paddingInlineStart: 28 * Math.min(depth, 5) }}>
                      {all > 0 && typed === '' ? (
                        <IconButton
                          icon="chevron"
                          iconSize={12}
                          size={26}
                          again
                          aria-expanded={!isFolded}
                          label={`${isFolded ? 'Show' : 'Hide'} the pages inside ${page.name}`}
                          onPress={() => { onFold(isFolded ? folded.filter((one) => one !== String(id)) : [...folded, String(id)]) }}
                        />
                      ) : <span className="docs-map-room" />}
                      <Icon name={all > 0 ? 'folder' : 'docs'} color="mut" />
                      <span className="docs-map-words">
                        <span className="docs-map-top">
                          <Leads href={hrefOf(page)} className="docs-map-name"><Title>{page.name}</Title></Leads>
                          {isFolded && <span className="docs-map-more">{all} more inside</span>}
                        </span>
                        {known.has(id) && <small><Title lines={1}>{begins || '(no text yet)'}</Title></small>}
                      </span>
                    </div>
                  </td>
                  <td style={{ color: `var(--${state.color})` }}><span className="docs-map-state">{state.icon && <Icon name={state.icon} size={15} />}{state.says}</span></td>
                  <td>{more && (links === 0 ? 'None' : links === 1 ? '1 points here' : `${String(links)} point here`)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {shown.length === 0 && <p className="docs-map-none">No matching pages.</p>}
      </Scroller>
    </div>
  )
}
