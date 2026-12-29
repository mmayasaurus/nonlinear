import { useLayoutEffect, useRef, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { useClock } from '../../parts/ago.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { dayAt } from '../../parts/days.ts'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { Menu, MenuItem, MenuRule } from '../../parts/menu.tsx'
import { ChangedText } from '../../parts/page/changed-text.tsx'
import { PageText } from '../../parts/page/page-text.tsx'
import { PlainText } from '../../parts/page/plain-text.tsx'
import { Ask } from '../../parts/popup.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Words } from '../../parts/long-words.tsx'
import type { Writing } from '../panes/store.ts'
import { useSending } from '../panes/sending.tsx'
import { Refused } from '../said/refused.tsx'
import { counted } from '../said/said.ts'
import { About } from './about-page.tsx'
import { ChangeStrip } from './change-strip.tsx'
import type { OpenPage, PageView } from './made-of.ts'
import { NameInPlace } from './name-in-place.tsx'
import { placesInWords, stateOf, whoIs, whosePage } from './words.ts'

export interface ArticleProps extends Omit<OpenPage, 'page'> {
  page: PageView
  /** How many pages lie in it. They go along with it. */
  inside: number
  /** It was made here a moment ago. */
  isNew: boolean
  isAboutOpen: boolean
  onAbout: (isOpen: boolean) => void
  onTakeBack: (version: number) => Promise<void>
  onTrash: () => Promise<void>
  ownerName: string
  faceOf: (name: string) => string | null
  /** Where the focus goes if the page goes while somebody is in it. */
  returnTo: ReturnTo
  off?: string | undefined
}

const none = {}

/** One page: its name, whose it is, how far it can be trusted, and then only the text. Give it the
    `key` of its page: nothing is carried over to another one. */
export function Article(props: ArticleProps) {
  const { page, name, text, isSaving, about, isNew, isAboutOpen, onAbout, onTakeBack, ownerName, faceOf, returnTo, off } = props
  const { owner, checked, changed } = page
  const state = useClock((now) => JSON.stringify(stateOf(checked, dayAt(now))))
  const { says, icon, color } = JSON.parse(state) as ReturnType<typeof stateOf>
  const [isAsText, setAsText] = useState(false)
  /** Somebody said that the marks are in the way. That holds for what comes later, too. */
  const [isHidden, setHidden] = useState(false)
  const box = useGoesAway<HTMLElement>(returnTo)
  const nameWords = useRef<HTMLButtonElement>(null)
  /** Where somebody is writing now. */
  const [isIn, setIn] = useState<'name' | 'text' | null>(null)
  useLayoutEffect(() => {
    // The place of the page has kept the focus for it.
    if (document.activeElement?.matches('.docs-open')) nameWords.current?.focus()
  }, [])
  // The marks say where in this very text something was changed. In words of the owner's that the
  // server doesn't have yet, nobody could say that.
  const canMark = !isAsText && text.value === page.text
  const isMarked = changed !== null && canMark && !isHidden
  return (
    <>
      <article ref={box} className="docs-page" aria-label={page.name}>
        <Scroller label={page.name} className="docs-page-scroll">
          <div className="docs-page-inside">
            <NameInPlace writing={name} startsHere={isNew} back={nameWords} onWriting={(isWriting) => { setIn(isWriting ? 'name' : null) }} off={off} />
            <div className="docs-page-facts">
              <span className="docs-fact">
                {owner !== null && <Portrait name={owner === 'owner' ? ownerName : owner} face={faceOf(owner)} owner={owner === 'owner'} silent />}
                <Words>{whosePage(owner)}</Words>
              </span>
              <span className="docs-fact" data-says={color} style={{ color: `var(--${color})` }}>
                {icon && <Icon name={icon} />}
                {says}
              </span>
              <span className="docs-page-acts">
                <Button
                  look="quiet"
                  size="snug"
                  again
                  aria-expanded={isAboutOpen}
                  onPress={() => {
                    onAbout(!isAboutOpen)
                  }}
                >
                  About this page
                </Button>
                <More {...props} isAsText={isAsText} onAsText={setAsText} />
              </span>
            </div>
            <NotSavedYet writing={name} what="The new name" isQuiet={isSaving || isIn === 'name'} off={off} />
            {/* Always there, so that VoiceOver says what comes. It says it once: the time beside it
                moves on every minute. */}
            <p role="status" className="unseen">
              {changed && `${whoIs(changed.by)} changed ${placesInWords(changed.places.length)} in this page.`}
            </p>
            {changed && (
              <ChangeStrip
                change={changed}
                face={faceOf(changed.by)}
                isShown={isMarked}
                onShow={canMark ? (isShown) => { setHidden(!isShown) } : undefined}
                onTakeBack={onTakeBack}
                returnTo={() => nameWords.current}
                off={off}
              />
            )}
            {isAsText ? (
              <PlainText
                name={page.name}
                text={text.value}
                onText={text.onChange}
                onCome={() => {
                  setIn('text')
                }}
                onLeave={() => {
                  setIn(null)
                  if (off === undefined) text.saveTyped()
                }}
                startsHere
                off={off}
              />
            ) : isMarked ? (
              <ChangedText name={page.name} text={page.text} places={changed.places} />
            ) : (
              <PageText name={page.name} text={text.value} onText={text.onChange} readOnly={off !== undefined} blocks={none} />
            )}
            <NotSavedYet writing={text} what="What you wrote" isQuiet={isSaving || isIn === 'text'} off={off} />
          </div>
        </Scroller>
      </article>
      {isAboutOpen && <About about={about} faceOf={faceOf} />}
    </>
  )
}

interface NotSavedProps {
  writing: Writing
  what: string
  /** Somebody is still writing there, or it is on its way. That is nothing to speak of yet. */
  isQuiet: boolean
  off?: string | undefined
}

/** Words that the server doesn't have, and why, with the way to save them. While all goes well it
    says nothing: a page is saved by itself. */
function NotSavedYet({ writing: { isWritten, state, saveShown }, what, isQuiet, off }: NotSavedProps) {
  if (!isWritten || isQuiet) return null
  return (
    <div className="docs-not-saved">
      <Refused what={`${what} isn’t saved yet.`}>{state && 'says' in state ? state.says : 'Your words are kept as a draft.'}</Refused>
      <Button size="small" off={off} onPress={saveShown}>
        Save it
      </Button>
    </div>
  )
}

interface MoreProps extends ArticleProps {
  isAsText: boolean
  onAsText: (isAsText: boolean) => void
}

function More({ page, inside, onTrash, returnTo, off, isAsText, onAsText }: MoreProps) {
  const [isAsking, setAsking] = useState(false)
  const around = useRef<HTMLSpanElement>(null)
  const { send, stateOf: how } = useSending()
  const { isSending, problem } = how('trash')
  const it = inside === 0 ? 'it' : 'them'
  return (
    <span ref={around} className="docs-page-more">
      <Menu label="More about this page" width={220} button={<IconButton icon="more" label="More about this page" iconSize={18} />}>
        <MenuItem
          icon={isAsText ? 'file' : 'text'}
          onAction={() => {
            onAsText(!isAsText)
          }}
        >
          {isAsText ? 'Show as a page' : 'Show as text'}
        </MenuItem>
        <MenuRule />
        <MenuItem
          icon="trash"
          off={off}
          onAction={() => {
            setAsking(true)
          }}
        >
          Put it in the trash…
        </MenuItem>
      </Menu>
      <Ask
        title="Put this page in the trash?"
        about={page.name}
        anchor={around}
        side="bottom end"
        isOpen={isAsking}
        // The button that opened the menu, if the page is still there.
        returnTo={() => around.current?.querySelector('button') ?? returnTo()}
        onClose={() => {
          setAsking(false)
        }}
        answers={
          <>
            <Button
              look="primary"
              off={off}
              isPending={isSending}
              onPress={() => {
                send('trash', onTrash, () => {
                  setAsking(false)
                })
              }}
            >
              Put in the trash
            </Button>
            <Button
              isDisabled={isSending}
              onPress={() => {
                setAsking(false)
              }}
            >
              Keep {it}
            </Button>
          </>
        }
      >
        {inside > 0 && <span className="docs-goes-along">{counted(inside, 'page')} inside it {inside === 1 ? 'goes' : 'go'} along.</span>}
        <span className="docs-goes-back">You can take {it} out of the trash again.</span>
        {problem !== undefined && <Refused what="Nothing was put in the trash.">{problem}</Refused>}
      </Ask>
    </span>
  )
}
