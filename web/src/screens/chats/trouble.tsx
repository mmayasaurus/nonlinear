import { useClock, when, When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { Refused } from '../../parts/refused.tsx'
import type { ChatPage } from '../../wire/ChatPage.ts'
import type { CompanyKeys } from '../../wire/CompanyKeys.ts'
import type { ModelView } from '../../wire/ModelView.ts'
import { programs } from '../crew/words.ts'
import { keyLabelOf, keyRowOf } from '../keys/chat-keys.ts'
import { Halt } from './halt.tsx'
import type { MoreOfChat, MoreOfModel } from './not-in-wire.ts'
import type { ChatDoes, ChatSaving } from './props.ts'
import { accountOf, type ChatAccount } from './words.ts'

/** Who the chat runs with, as a sentence begins with it: "Claude", "Codex", an API key's name, "Gemma 27B". */
function whoRuns({ chat: { place, model } }: ChatPage, companyKeys?: CompanyKeys): string {
  if ('account' in place) return programs[place.account.program].name
  if ('key' in place) return keyLabelOf(place, companyKeys?.keys)
  return model
}

/** Why nothing can be sent now, for the button. Nothing if it can. A computer that is away comes
    first: whatever the chat waits for, it waits for that. */
export function whyNoSending(page: ChatPage, more?: MoreOfModel, companyKeys?: CompanyKeys): string | undefined {
  const { state, place } = page.chat
  if (more?.runs?.is === 'on_computer' && more.runs.away !== undefined) return `Not while ${more.runs.computer} doesn’t answer`
  if ('key' in place) {
    const keyRow = keyRowOf(place, companyKeys)
    if (keyRow?.state === 'paused') return 'Not while this API key is paused'
    if (keyRow?.state === 'waiting') return 'Not before this API key is entered'
    if (keyRow?.state === 'removed') return 'This API key was removed'
  }
  if (typeof state !== 'object') return undefined
  const { waits } = state
  if (waits === 'sign_in') return `Not while ${whoRuns(page, companyKeys)} isn’t signed in`
  if (waits === 'no_program') return `Not while ${whoRuns(page, companyKeys)} isn’t on this Mac`
  if ('start' in waits) return `Not while ${whoRuns(page, companyKeys)} isn’t running`
  if ('limit' in waits) return 'key' in place ? 'Not while this API key is at its spending limit' : 'Not before the plan starts again'
  return undefined
}

/** "Next up." and "2 are before it." */
function howFar(before: number): string {
  if (before === 0) return 'Next up.'
  return before === 1 ? '1 is before it.' : `${String(before)} are before it.`
}

/** "It starts again tomorrow at 9:00 AM", and "on Tuesday at 9:00 AM". The moment can be over: the
    chat waits until its program says so, too. */
function StartsAgain({ at }: { at: number }) {
  const isNear = useClock((now) => /^(?:to|yesterday)/.test(when(at, now, 'on')))
  const isOver = useClock((now) => at <= now)
  return <>{isOver ? 'It should have started again' : 'It starts again'} {!isNear && 'on '}<When at={at} form="at" />.</>
}

interface TroubleProps {
  page: ChatPage
  accounts: readonly ChatAccount[]
  companyKeys?: CompanyKeys | undefined
  accountsHref?: string | undefined
  model: ModelView | undefined
  more?: MoreOfModel | undefined
  moreOfChat?: MoreOfChat | undefined
  saving: ChatSaving
  /** Where the focus goes when this is over. */
  returnTo: ReturnTo
  onOther: () => void
  does: Pick<ChatDoes, 'onGoOn' | 'onAskAgain' | 'onSignIn' | 'onStop' | 'onModelSettings' | 'onStartModel'>
}

/** Why the chat doesn't go on by itself, and what can be done. Nothing if it does. */
export function Trouble({ page, accounts, companyKeys, accountsHref, model, more, moreOfChat, saving, returnTo, onOther, does }: TroubleProps) {
  const { chat, said, limit } = page
  const isKey = 'key' in chat.place
  const keyRow = keyRowOf(chat.place, companyKeys)
  const keyLink = (label: string, primary = false) =>
    accountsHref !== undefined && (
      <Button size="snug" look={primary ? 'primary' : 'secondary'} href={accountsHref}>
        {label}
      </Button>
    )
  const other = (
    <Button size="snug" onPress={onOther}>
      Go on with another model…
    </Button>
  )
  // These send a message too. Wait for the same saves as the writing field.
  const wait = saving.say?.isSaving ? 'Wait for the chat to be saved.' : undefined
  const again = (name: string) => (
    <Button size="snug" look="primary" off={wait} isPending={saving.go_on?.isSaving ?? false} onPress={does.onGoOn}>
      {name}
    </Button>
  )
  const ask = (
    <Button size="snug" off={wait} isPending={saving.ask_again?.isSaving ?? false} onPress={does.onAskAgain}>
      Ask again
    </Button>
  )
  const cancel = <Button size="snug" isPending={saving.stop?.isSaving ?? false} onPress={does.onStop}>Cancel</Button>
  const its = model && 'mac' in model.place && does.onModelSettings && (
    <Button size="snug" onPress={() => { does.onModelSettings?.(model) }}>Its settings…</Button>
  )
  const noAgain = <Refused what="That didn’t work.">{saving.go_on?.refused}</Refused>
  const noAsk = <Refused what="Not asked again.">{saving.ask_again?.refused}</Refused>
  const kept = 'What you wrote stays here and hasn’t been sent.'

  const runs = more?.runs
  if (runs?.is === 'on_computer' && runs.away !== undefined) {
    return (
      <Halt key="away" returnTo={returnTo} no={noAgain} icon="away" color="prog" title={`${runs.computer} doesn’t answer`} actions={<>{again('Try again')}{other}</>}>
        No answer since <When at={runs.away} form="at" />. {kept} Nonlinear never switches to another model, an account or a key by itself.
      </Halt>
    )
  }
  if (moreOfChat?.line) {
    const { computer, before, busy } = moreOfChat.line
    return (
      <Halt
        key="line"
        returnTo={returnTo}
        icon="away"
        color="acc"
        title={`Waits for ${computer}. ${howFar(before)}`}
        actions={cancel}
      >
        {busy === 1 ? '1 answer is' : `${String(busy)} answers are`} being finished now. Your chats go before the tasks of agents. Nobody is cut off in the middle of an answer.
      </Halt>
    )
  }

  if (typeof chat.state === 'object') {
    const { waits } = chat.state
    const who = whoRuns(page, companyKeys)
    const plan = accountOf(chat.place, accounts)?.account.label ?? who
    if (waits === 'sign_in') {
      return (
        <Halt
          key="sign_in"
          returnTo={returnTo}
          icon="person"
          color="prog"
          title={`Sign in to ${plan} with your plan`}
          no={noAsk}
          actions={
            <>
              <Button size="snug" look="primary" onPress={() => { does.onSignIn(chat.place) }}>Sign in…</Button>
              {ask}
              {other}
            </>
          }
        >
          {said.some(({ by }) => by === 'owner') && 'Your message is saved. '}Once you sign in, choose Ask again.
        </Halt>
      )
    }
    if (waits === 'no_program') {
      return (
        <Halt key="no_program" returnTo={returnTo} no={noAgain} icon="mac" color="stuck" title={`${who} isn’t on this Mac`} actions={<>{again('Try again')}{other}</>}>
          Install {who}, then choose Try again.
        </Halt>
      )
    }
    if ('limit' in waits) {
      const { until } = waits.limit
      if (isKey) {
        return (
          <Halt
            key="limit"
            returnTo={returnTo}
            icon="stats"
            color="prog"
            title={`“${who}” reached its spending limit`}
            actions={<>{keyLink('Change limits…', true)}{other}</>}
          >
            {until !== null && <><StartsAgain at={until} /> </>}
            {kept} Raise or remove the limit under AI accounts, or continue with another model.
          </Halt>
        )
      }
      return (
        <Halt key="limit" returnTo={returnTo} icon="stats" color="prog" title={`You’ve reached the limit for ${plan}`} no={noAsk} actions={<>{ask}{other}</>}>
          {limit && limit.used >= 100 && <><Words>{limit.name}</Words> · </>}{until === null ? 'Try again after your plan resets.' : <StartsAgain at={until} />} Your message is saved. Choose Ask again to resend it.
        </Halt>
      )
    }
    if ('turn' in waits) {
      return (
        <Halt key="line" returnTo={returnTo} icon="mac" color="acc" title={`Waits for ${who}. ${howFar(waits.turn.before)}`} actions={cancel}>
          It goes on by itself. Nobody is cut off in the middle of an answer.
        </Halt>
      )
    }
    if ('start' in waits) {
      const startIt = does.onStartModel && (
        <Button size="snug" look="primary" isPending={saving.start_model?.isSaving ?? false} onPress={() => { does.onStartModel?.(waits.start.model) }}>
          Start it
        </Button>
      )
      const noStart = <Refused what="Not started.">{saving.start_model?.refused}</Refused>
      return (
        <Halt key="start" returnTo={returnTo} no={noStart} icon="mac" color="prog" title={`${who} isn’t running`} actions={<>{startIt}{its}{other}</>}>
          It wasn’t started by itself, because this Mac could get slow or another model would have to stop. {kept}
        </Halt>
      )
    }
    return (
      <Halt
        key="problem"
        returnTo={returnTo}
        no={noAgain}
        icon={'mac' in chat.place ? 'mac' : isKey ? 'key' : 'blocked'}
        color="stuck"
        title={'account' in chat.place ? `${chat.model} can’t start with ${plan}` : `${chat.model} can’t go on yet`}
        actions={
          <>
            {again('Try again')}
            {isKey && <Button size="snug" isPending={saving.stop?.isSaving ?? false} onPress={does.onStop}>Stop</Button>}
            {isKey && keyLink('Manage API keys')}
            {its}
            {other}
          </>
        }
      >
        <Words>{waits.problem}</Words>
      </Halt>
    )
  }

  if (isKey && keyRow && keyRow.state !== 'saved') {
    if (keyRow.state === 'paused') {
      return (
        <Halt
          key="key-paused"
          returnTo={returnTo}
          icon="pause"
          color="prog"
          title={`“${keyRow.settings.name}” is paused`}
          actions={<>{keyLink('Open AI accounts', true)}{other}</>}
        >
          This API key was paused after restoring from a backup. In AI accounts, choose Re-enter key… or Use again, or continue with another model.
        </Halt>
      )
    }
    if (keyRow.state === 'waiting') {
      return (
        <Halt
          key="key-waiting"
          returnTo={returnTo}
          icon="key"
          color="prog"
          title={`“${keyRow.settings.name}” needs its key`}
          actions={<>{keyLink('Open AI accounts', true)}{other}</>}
        >
          Enter the key under AI accounts before sending messages, or continue with another model.
        </Halt>
      )
    }
    return (
      <Halt
        key="key-removed"
        returnTo={returnTo}
        icon="key"
        color="stuck"
        title={`“${keyRow.settings.name}” was removed`}
        actions={<>{other}{keyLink('Open AI accounts')}</>}
      >
        This API key is no longer available. Everything said so far is kept. Continue with another model to keep chatting.
      </Halt>
    )
  }

  if (chat.state !== 'quiet') return null
  // Both Continue and Ask again send waiting messages first, even when an
  // earlier question's answer comes after them in the list.
  const waiting = said.filter(({ by, state }) => by === 'owner' && state === 'waits').length
  if (waiting > 0) {
    return (
      <Halt key="waits" returnTo={returnTo} no={noAgain} icon="pause" title="Not sent yet" actions={<>{again(waiting === 1 ? 'Send now' : 'Send all now')}{other}</>}>
        {waiting === 1 ? 'Your message is saved.' : 'Your messages are saved. Choose “Send all now” to send them in order.'}
      </Halt>
    )
  }
  const last = said.findLast(({ by }) => by !== 'note')
  if (last?.by !== 'model') return null
  if (last.state === 'stopped') {
    return (
      <Halt key="stopped" returnTo={returnTo} no={<>{noAgain}{noAsk}</>} icon="pause" title="Stopped here" actions={<>{again('Continue')}{ask}</>}>
        The answer ended before it was whole. What had come is kept.
      </Halt>
    )
  }
  if (typeof last.state === 'object') {
    return (
      <Halt key="failed" returnTo={returnTo} no={noAsk} icon="blocked" color="stuck" title={`${last.model ?? chat.model} couldn’t finish`} actions={<>{ask}{other}{isKey && keyLink('Manage API keys')}</>}>
        <Words>{last.state.failed}</Words>
      </Halt>
    )
  }
  return null
}
