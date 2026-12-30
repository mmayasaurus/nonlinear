import { When } from '../../parts/ago.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { Title } from '../../parts/title.tsx'
import { Screen } from '../panes/panes.tsx'
import { UNCLEAR } from './draft.ts'
import { useThrownDrafts } from './thrown-drafts.ts'
import './drafts-page.css'

/** One thing that was written and not sent. */
export interface DraftOnPage {
  id: string
  /** What it is and what it belongs to: "A comment on TST-14". */
  title: string
  /** What was written, as it begins. */
  words: string
  /** `null`: just now. */
  savedAt: number | null
  /** Why it wasn't taken, in the server's words. */
  refused?: string | undefined
  /** It was sent, and nobody knows whether the server took it. */
  isUnclear?: boolean | undefined
  /** What it belongs to is gone, in one sentence. */
  gone?: string | undefined
  /** Goes to where it is written on. Without it no screen that is there has a place for it. */
  onOpen?: (() => void) | undefined
}

export interface DraftsPageProps {
  drafts: readonly DraftOnPage[]
  onCopy: (id: string) => void
  onThrowAway: (id: string) => void
  onPutBack: (id: string) => void
  onForget: (ids: string[]) => void
}

/** Every draft that is kept, whatever it belongs to. */
export function DraftsPage({ drafts, onCopy, ...throwing }: DraftsPageProps) {
  const list = useNextLine()
  const throwAway = useThrownDrafts(throwing)
  return (
    <Screen title="Drafts" sub={drafts.length > 0 && 'What you wrote and didn’t send'}>
      <div className="drafts-page" data-place="drafts">
        <ul ref={list} tabIndex={-1} aria-label="Drafts" data-plain-list>
          {drafts.map(({ id, title, words, savedAt, refused, isUnclear, gone, onOpen }) => (
            <li key={id} data-key={id} tabIndex={-1} aria-label={title}>
              <div className="drafts-page-words">
                <strong>
                  <Words>{title}</Words>
                </strong>
                {words !== '' && (
                  <p>
                    <Title>{words}</Title>
                  </p>
                )}
                <p className="drafts-page-note">
                  {savedAt === null ? 'Just now' : <When at={savedAt} />}
                  {refused !== undefined && (
                    <>
                      . It wasn’t taken: <Words>{refused}</Words>
                    </>
                  )}
                  {isUnclear === true && `. ${UNCLEAR}`}
                  {gone !== undefined && (
                    <>
                      . <Words>{gone}</Words>
                    </>
                  )}
                </p>
              </div>
              <div className="drafts-page-acts">
                {onOpen && (
                  <Button size="small" label={`Go on writing: ${title}`} onPress={onOpen}>
                    Go on writing
                  </Button>
                )}
                {!onOpen && (
                  <Button size="small" onPress={() => { onCopy(id) }}>
                    Copy it
                  </Button>
                )}
                <IconButton
                  icon="trash"
                  label={`Throw this draft away: ${title}`}
                  size={28}
                  onPress={() => {
                    throwAway({ id, name: title })
                  }}
                />
              </div>
            </li>
          ))}
        </ul>
        {drafts.length === 0 && (
          <Empty icon="write" title="No draft is kept">
            What you begin to write and don’t send stands here, until you send it or throw it away.
          </Empty>
        )}
      </div>
    </Screen>
  )
}
