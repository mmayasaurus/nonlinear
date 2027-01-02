import { activeScreen } from '../../parts/panes/active.ts'
import { useId, useLayoutEffect, useMemo, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { useClock, when, When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import type { ChangedPlace } from '../../parts/changed.ts'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import type { PageHref } from '../../parts/markdown.tsx'
import { Menu, MenuItem, MenuRule, MenuSection } from '../../parts/menu.tsx'
import { MarkedText } from '../../parts/page/changed-text.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { toast } from '../../parts/toast.tsx'
import { changedLines } from '../folders/written-lines.ts'
import { PaneList } from '../panes/panes.tsx'
import { Problem, useSending } from '../panes/sending.tsx'
import { Refused } from '../said/refused.tsx'
import type { PageHow } from '../../wire/PageHow.ts'
import type { OldVersions, PageChanges, PageStretch } from './made-of.ts'
import { versionInWords, whoIs } from './words.ts'

export interface VersionsProps {
  page: number
  /** What the page is called. */
  name: string
  /** All versions of the page, and one of them beside the page as it is now. It is a hook of the
      store. */
  usePageVersions: (page: number, version: number | null) => OldVersions
  onPutBack: PageChanges['onPutBack']
  /** Back to the page. */
  onClose: () => void
  pages?: PageHref | undefined
  /** Where the focus goes if the page goes meanwhile. */
  returnTo: ReturnTo
  ownerName: string
  faceOf: (name: string) => string | null
  off?: string | undefined
}

const isRename = (how: PageHow | 'outside'): how is Extract<PageHow, { renamed: unknown }> => typeof how === 'object' && 'renamed' in how

/** All versions of a page at the left, and at the right the one that is chosen beside the page as it
    is now. Pieces that belong together stand at the same height. */
export function Versions({ page, name, usePageVersions, onPutBack, onClose, pages, returnTo, ownerName, faceOf, off }: VersionsProps) {
  const [chosen, setChosen] = useState<number | null>(null)
  const { versions, compare, from, problem: notLoaded } = usePageVersions(page, chosen)
  // At first the one before the page as it is now.
  const newest = versions?.[0]
  const before = versions?.find((v) => v !== newest && v.how !== 'not_taken' && !isRename(v.how))
  if (chosen === null && newest) setChosen(isRename(newest.how) ? newest.version : (before ?? newest).version)
  const one = versions?.find(({ version }) => version === chosen)
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('back')
  const box = useGoesAway<HTMLElement>(returnTo)
  useLayoutEffect(() => {
    // The button that led here has gone.
    if (document.activeElement === null || document.activeElement === document.body) box.current?.focus()
  }, [box])
  const rename = one && isRename(one.how) ? one.how.renamed : undefined
  const isNow = one !== undefined && one === newest
  const face = (who: string, size: number) =>
    who === 'outside' ? <Icon name="same" size={size} /> : <Portrait name={who === 'owner' ? ownerName : who} face={faceOf(who)} owner={who === 'owner'} size={size} silent />
  const says = useClock((now) => (one ? when(one.at, now, 'line') : ''))
  if (!versions || !newest) return (
    <section ref={box} className="docs-waits" aria-busy={notLoaded === undefined} aria-label="Versions" tabIndex={-1}>
      <Button look="quiet" onPress={onClose}>Back to page</Button>
      {notLoaded ? <Problem>{notLoaded}</Problem> : 'Loading versions…'}
    </section>
  )
  return (
    <section ref={box} className="docs-versions" aria-label={`Versions of ${name}`} tabIndex={-1}>
      <div className="docs-versions-list">
        <Button look="quiet" onPress={onClose}>
          <span className="docs-versions-back"><Icon name="chevron" size={13} /></span>
          <Words>{name}</Words>
        </Button>
        <PaneList
          label="Versions"
          open={chosen === null ? null : String(chosen)}
          onOpen={(key) => {
            setChosen(Number(key))
          }}
          groups={[{
            key: 'versions',
            title: 'Versions',
            isPart: true,
            items: versions.map((version) => ({
              key: String(version.version),
              said: versionInWords(version),
              content: (
                <>
                  {face(version.checked_by ?? version.author, 24)}
                  <span className="docs-version">
                    <strong>{version === newest ? 'Now' : <When at={version.at} form="line" />}</strong>
                    <small><Words>{versionInWords(version)}</Words>{version === newest && <>, <When at={version.at} form="at" /></>}</small>
                  </span>
                </>
              ),
            })),
          }]}
        />
      </div>
      <div className="docs-versions-both">
        <div className="docs-versions-head">
          <div>
            <span>
              <h2 className="docs-versions-title">
                <strong>{isNow || !one ? 'Now' : <When at={one.at} form="line" />}</strong>
                {/* With little room there is no list, and its lines are behind this. */}
                <Menu
                  label="Versions"
                  returnTo={() => activeScreen().querySelector<HTMLElement>('.docs-open .docs-name-words') ?? box.current}
                  side="bottom start"
                  width={300}
                  button={<Button look="quiet" size="small" label={`Choose a version, currently ${isNow ? 'the latest' : says}`}><span className="docs-versions-down"><Icon name="chevron" size={12} /></span></Button>}
                >
                  <MenuItem icon="file" text={`Back to ${name}`} onAction={onClose}><Words>{`Back to ${name}`}</Words></MenuItem>
                  <MenuRule />
                  <MenuSection label="Versions" value={chosen} onChange={(to: number) => { setChosen(to) }}>
                    {versions.map((version) => (
                      <MenuItem key={version.version} id={version.version} text={versionInWords(version)} note={versionInWords(version)}>
                        {version === newest ? 'Now' : <When at={version.at} form="line" />}
                      </MenuItem>
                    ))}
                  </MenuSection>
                </Menu>
              </h2>
              <small>{one && <Words>{versionInWords(one)}</Words>}</small>
            </span>
            {one && rename && rename.from !== name && (
              <Button look="primary" icon="undo" off={off} isPending={isSending} onPress={() => {
                send('back', () => onPutBack(page, one.version, name), onClose)
              }}>Restore previous name</Button>
            )}
            {one && !rename && !isNow && (
              <Button
                look="primary"
                icon="undo"
                off={off ?? (compare?.version === chosen ? undefined : notLoaded ?? 'Wait for the comparison.')}
                isPending={isSending}
                onPress={() => {
                  send('back', () => onPutBack(page, one.version, from), () => {
                    toast({ text: `The page is as it was ${says.replace(/^(Today|Yesterday)/, (day) => day.toLowerCase())}`, note: 'Earlier content is still available in Versions.', icon: 'undo' })
                    onClose()
                  })
                }}
              >
                Restore this version
              </Button>
            )}
          </div>
          <div>
            <span>
              <h2 className="docs-versions-title"><strong>Now</strong></h2>
              <small><Words>{newest.how === 'written' && newest.places > 0 ? `Changes by ${newest.author === 'owner' ? 'you' : whoIs(newest.author)}` : versionInWords(newest)}</Words></small>
            </span>
          </div>
        </div>
        {problem !== undefined && <div className="docs-panel-no"><Refused what="No version was restored.">{problem}</Refused></div>}
        <Scroller key={chosen} label="The two versions" className="docs-versions-scroll">
          {rename && one ? (
            <p className="docs-versions-says">
              <Words>{whoIs(one.author)}</Words> renamed this page <When at={one.at} form="at" />.
              {' '}<Words>{versionInWords(one)}</Words>
            </p>
          ) : isNow ? (
            <p className="docs-versions-says">{before ? 'This is the current page. Choose an earlier version to compare changes.' : 'This is the only version of this page.'}</p>
          ) : compare?.version !== chosen ? (
            notLoaded ? <Problem>{notLoaded}</Problem> : <p className="docs-versions-says" aria-busy="true">Looking it up…</p>
          ) : (
            <div className="docs-stretches">
              {compare.stretches.map((stretch, i) => <SideBySide key={i} {...stretch} {...{ pages, faceOf, ownerName }} />)}
            </div>
          )}
        </Scroller>
        <p className="docs-versions-foot">
          {rename ? 'Restoring the previous name won’t change the page’s text.' : <><mark className="changed-new">Marked</mark> is new. <del className="changed-gone">Crossed out</del> is gone. Restoring creates a new version. The current version stays in the list.</>}
        </p>
      </div>
    </section>
  )
}

interface SideBySideProps extends PageStretch, Pick<VersionsProps, 'pages' | 'faceOf' | 'ownerName'> {
  /** What each side is called, for VoiceOver. */
  sides?: readonly [string, string]
}

/** One stretch of both, so that they begin at the same height. */
export function SideBySide({ was, now, places, pages, faceOf, ownerName, sides = ['Before', 'Now'] }: SideBySideProps) {
  const id = useId()
  const older = places.flatMap((one): ChangedPlace[] => (one.was === null ? [] : [{ line: one.was_line, was: one.now, now: one.was, shows: 'gone' }]))
  const newer = places.filter((one) => one.now !== null)
  return (
    <div className="docs-stretch" role="group" aria-labelledby={id}>
      {/* Read one after the other, somebody has to hear which of the two it is. */}
      <span id={id} className="unseen">{places.length > 0 ? 'Differences' : 'The same in both'}</span>
      <div className="page-text">
        {places.length > 0 && <span className="unseen">{sides[0]}:</span>}
        {was !== null && <MarkedText text={was} places={older} pages={pages}>{() => null}</MarkedText>}
      </div>
      <div className="page-text">
        {places.length > 0 && <span className="unseen">{sides[1]}:</span>}
        {now !== null && (
          <MarkedText text={now} places={newer.map((one) => ({ line: one.now_line, was: one.was, now: one.now, shows: 'new' }))} pages={pages}>
            {(place) => {
              const by = newer[Number(place) - 1]?.by
              if (!by) return null
              const words = by === 'owner' ? 'You wrote this' : `${whoIs(by)} wrote this`
              return (
                <span className="docs-stretch-by" title={words}>
                  {by === 'outside' ? <Icon name="same" size={20} /> : <Portrait name={by === 'owner' ? ownerName : by} face={faceOf(by)} owner={by === 'owner'} size={20} silent />}
                  <span className="unseen"><Words>{words}</Words></span>
                </span>
              )
            }}
          </MarkedText>
        )}
      </div>
    </div>
  )
}

/** The same comparison as Versions, for an edit that needn't have been saved yet. */
export function EditingComparison({ was, now }: { was: string; now: string }) {
  const places = useMemo(() => {
    const before = was.split('\n')
    const after = now.split('\n')
    return changedLines(before, after).map(({ a0, a1, b0, b1 }) => ({
      was: a0 === a1 ? null : before.slice(a0, a1).join('\n'), was_line: a0,
      now: b0 === b1 ? null : after.slice(b0, b1).join('\n'), now_line: b0,
      by: null,
    }))
  }, [was, now])
  return (
    <div className="docs-stretches">
      <div className="docs-versions-head">
        <div><strong>When you started</strong></div>
        <div><strong>Your changes</strong></div>
      </div>
      <SideBySide was={was} now={now} places={places} ownerName="" faceOf={() => null} />
    </div>
  )
}
