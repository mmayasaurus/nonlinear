import { useRef, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button } from '../../parts/button.tsx'
import { Answer } from '../../parts/choices.tsx'
import { useGoesAway, useSentIt, type ReturnTo } from '../../parts/hanging.ts'
import { Refused } from '../../parts/refused.tsx'
import type { ChatRow } from '../../wire/ChatRow.ts'
import type { CompanyKeys } from '../../wire/CompanyKeys.ts'
import type { ModelView } from '../../wire/ModelView.ts'
import { programs } from '../crew/words.ts'
import type { MoreOfModels } from './not-in-wire.ts'
import { paidSays } from './tune.tsx'
import { inPicker, modelOf, placeIcon, placeName, whereItRuns, whereKey, type ChatAccount } from './words.ts'
import './chats.css'

interface FirstChatProps {
  bring?: ReactNode
  models: readonly ModelView[]
  accounts: readonly ChatAccount[]
  companyKeys?: CompanyKeys | undefined
  more?: MoreOfModels | undefined
  last?: Pick<ChatRow, 'place' | 'model'> | undefined
  onStart: (model: ModelView, then?: () => void) => void
  onEvery: () => void
  /** Opens the Add API key flow directly when no account is set up yet. */
  onAddKey?: (() => void) | undefined
  isPending?: boolean
  /** Address of the AI accounts page, shown when no model is ready yet. */
  accountsHref?: string | undefined
  /** Models or accounts are still loading for the first time. */
  isLoading?: boolean | undefined
  modelProblem?: string | undefined
  off?: string | undefined
  /** Where the focus goes if this disappears by itself while it has it. */
  returnTo?: ReturnTo | undefined
  /** Whether this disappears because of something done here, such as pressing a tab. */
  isOwn?: (() => boolean) | undefined
}

/** So many models are offered at once. */
const FEW = 3

/** Nothing is open yet: one press starts a chat. The model that was used last stands first, and
    then the first one of each company and of this Mac. */
export function FirstChat({ bring, models, accounts, companyKeys, more = {}, last, onStart, onEvery, onAddKey, isPending = false, accountsHref, isLoading = false, modelProblem, off, returnTo, isOwn }: FirstChatProps) {
  const every = useRef<HTMLButtonElement>(null)
  const sent = useSentIt(isPending)
  const own = () => sent.isOwn() || (isOwn?.() ?? false)
  const box = useGoesAway<HTMLDivElement>(returnTo, own)
  const { groups, off: offAccounts } = inPicker(models, accounts, more, '')
  const firsts = groups.flatMap((group) => group.models.slice(0, 1))
  // Nobody can talk with one whose account isn't signed in any more. Never default to an API key.
  const used = last && !('key' in last.place) ? modelOf(last, groups.flatMap((group) => group.models)) : undefined
  const where = (model: ModelView) => whereKey(model, accounts, more)
  const some = [...(used ? [used] : []), ...firsts].filter((one, i, all) => all.findIndex((other) => where(other) === where(one)) === i).slice(0, FEW)
  const hasSavedKeys = (companyKeys?.keys ?? []).some(({ state }) => state === 'saved')
  const withoutChat = accounts.find(({ account }) => account.installed && account.signed_in === 'plan' && !programs[account.program].chat)
  const unavailable = offAccounts.some(({ why }) => why === 'unavailable')
  const noModels = some.length === 0 && (accountsHref !== undefined || onAddKey !== undefined)
  return (
    <div ref={box} className="first-chat" aria-busy={isLoading || undefined}>
      <div>
        <h2>Start a chat</h2>
        {modelProblem && some.length === 0 ? (
          <Refused what="Couldn’t load your models.">{modelProblem}</Refused>
        ) : isLoading && some.length === 0 ? (
          <p role="status">Looking for your models…</p>
        ) : noModels ? (
          <>
            <p>
              {unavailable ? 'No chat models are available for your account right now. ' : withoutChat ? `You’re signed in to ${programs[withoutChat.account.program].name}. It doesn’t support Chats. ` : ''}
              {hasSavedKeys
                ? 'To start chatting, choose a model that uses one of your API keys.'
                : withoutChat || unavailable
                  ? 'Choose another program in AI accounts or add an API key.'
                  : offAccounts.length > 0
                    ? 'To start your first chat, open AI accounts and sign in with a plan, or add an API key.'
                    : 'No account is signed in for Chats yet. Add one in AI accounts or add an API key to start your first chat.'}
            </p>
            <div className="first-chat-actions">
              {hasSavedKeys && (
                <Button look="primary" off={off} onPress={onEvery}>Choose a model…</Button>
              )}
              {accountsHref !== undefined && (
                <Button look={hasSavedKeys ? 'secondary' : 'primary'} href={accountsHref}>Open AI accounts</Button>
              )}
              {onAddKey !== undefined && (
                <Button off={off} onPress={onAddKey}>Add an API key</Button>
              )}
            </div>
          </>
        ) : (
          <p>{last ? 'With any model you have.' : 'Pick a model below or press New chat to start your first conversation.'}</p>
        )}
        {some.map((model) => (
          <Offer
            key={model.id}
            {...{ model, accounts, more, off, isPending }}
            returnTo={() => (every.current?.isConnected ? every.current : returnTo?.())}
            isOwn={own}
            onPress={() => {
              sent.sent()
              onStart(model, sent.taken)
            }}
          />
        ))}
        <Button ref={every} look="text" off={off} onPress={onEvery}>
          Every model…
        </Button>
        {bring && <div className="first-chat-actions">{bring}</div>}
      </div>
    </div>
  )
}

function Offer({ model, accounts, more, off, isPending, returnTo, isOwn, onPress }: {
  model: ModelView
  accounts: readonly ChatAccount[]
  more: MoreOfModels
  off: string | undefined
  isPending: boolean
  returnTo: ReturnTo
  isOwn: () => boolean
  onPress: () => void
}) {
  const button = useGoesAway<HTMLButtonElement>(returnTo, isOwn)
  const runs = more[model.id]?.runs
  const { runs: at, costs } = whereItRuns(model.place, runs)
  return (
    <Answer
      ref={button}
      icon={<Icon {...placeIcon(model.place, runs)} size={22} />}
      note={[at ?? `${placeName(model.place, accounts)}.`, costs, paidSays(model, more[model.id], model.usual)].filter(Boolean).join(' ')}
      off={off}
      isPending={isPending}
      onPress={onPress}
    >
      {model.name}
    </Answer>
  )
}
