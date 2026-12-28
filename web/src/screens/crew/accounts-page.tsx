import { Icon } from '../../icons/icon.tsx'
import { StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { Menu, MenuItem } from '../../parts/menu.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import { stateOf } from './account-state.tsx'
import { Settings, SettingsLine } from '../../parts/settings.tsx'
import { CrewScreen } from './head.tsx'
import { HeardAt } from './heard.tsx'
import type { Account, CrewLinks } from './types.ts'
import { inARow, programs } from './words.ts'
import './settings.css'

export interface AccountsPageProps {
  accounts: readonly Account[]
  crew: readonly CrewView[]
  links: Pick<CrewLinks, 'crew' | 'accounts' | 'hooks'>
  /** The accounts whose own sign-in is open in Terminal. One leaves this list only when its
      program says that it is signed in, or when the owner gives up. */
  signingIn?: readonly string[]
  /** When the programs were asked last. Nothing while that is still going on for the first time. */
  askedAt: number | null
  /** They are being asked right now. */
  isAsking?: boolean
  onAdd: () => void
  /** Opens the program's own sign-in in Terminal. Nonlinear has none of its own. */
  onSignIn: (account: Account) => void
  /** Asks every program again how it is signed in. */
  onAskAgain: () => void
  off?: string | undefined
}

/** The accounts that the agents run on. The owner signs in with each program itself. */
export function AccountsPage({
  accounts, crew, links, signingIn = [], askedAt, isAsking = false, onAdd, onSignIn, onAskAgain, off,
}: AccountsPageProps) {
  return (
    <CrewScreen
      page="accounts"
      links={links}
      action={<Button icon="plus" onPress={onAdd} off={off}>Add an account</Button>}
    >
      {accounts.length === 0 ? (
        <div className="crew-empty">
          <Empty icon="key" title="No account yet">
            An agent runs on an AI program that you have a plan for. Add the first account, and sign in with the
            program itself.
          </Empty>
        </div>
      ) : (
        <Settings
          label="AI accounts"
          intro="Your agents run on these. You sign in with each program itself. Nonlinear never sees your password."
          foot={
            <span className="settings-asked">
              {askedAt === null ? 'Not asked yet.' : <span>Asked <HeardAt at={askedAt} />.</span>}
              <Button look="text" onPress={onAskAgain} isPending={isAsking} off={off}>Ask again</Button>
            </span>
          }
        >
          {accounts.map((account) => (
            <AccountLine
              key={account.label}
              account={account}
              users={crew.filter((one) => one.account === account.label)}
              isSigningIn={signingIn.includes(account.label)}
              isAsking={isAsking}
              off={off}
              onSignIn={() => { onSignIn(account) }}
              onAskAgain={onAskAgain}
            />
          ))}
        </Settings>
      )}
    </CrewScreen>
  )
}

interface AccountLineProps {
  account: Account
  users: readonly CrewView[]
  isSigningIn: boolean
  isAsking: boolean
  off: string | undefined
  onSignIn: () => void
  onAskAgain: () => void
}

function AccountLine({ account, users, isSigningIn, isAsking, off, onSignIn, onAskAgain }: AccountLineProps) {
  const { label, program, signed_in, guide } = account
  const { name, maker } = programs[program]
  const { is, words } = stateOf(account)
  const who = inARow(users.map((one) => one.name))
  const line = {
    name: label,
    faces: users.length > 0 && users.map((one) => <Portrait key={one.id} name={one.name} face={one.portrait} size={26} />),
  }
  const again = <Button onPress={onAskAgain} isPending={isAsking} off={off} label={`Ask ${label} again`}>Ask again</Button>
  // The words before it name the account for whoever can't see the line.
  const signIn = (look: 'primary' | 'secondary', said: string) => (
    <Button look={look} onPress={onSignIn} off={off} label={`${said} ${label}`}>{said}</Button>
  )

  if (isSigningIn && is !== 'plan') {
    return (
      <SettingsLine
        {...line}
        isNow
        mark={is === 'paid' ? <KeyMark isPaid /> : <StatusMark kind="progress" silent />}
        state={`${maker}’s own sign-in is open in Terminal`}
        tone="ink"
        action={signIn('secondary', 'Open it again')}
      >
        <p>
          Follow it there. It may send you to your browser. When you are done, this line changes by itself.
          {is === 'paid' && ' Until then each request still costs money.'}
        </p>
      </SettingsLine>
    )
  }
  switch (is) {
    case 'plan':
      return (
        <SettingsLine
          {...line}
          mark={<StatusMark kind="done" silent />}
          state={words}
          action={
            <Menu label={label} button={<IconButton icon="more" label={`More about ${label}`} size={32} iconSize={18} />}>
              <MenuItem icon="undo" off={off} onAction={onAskAgain}>Ask again</MenuItem>
              <MenuItem icon="key" off={off} onAction={onSignIn} note={`Opens ${maker}’s own sign-in in Terminal`}>
                Sign in again…
              </MenuItem>
            </Menu>
          }
        />
      )
    case 'own':
      return (
        <SettingsLine
          {...line}
          mark={<KeyMark />}
          state={words}
          action={guide !== null && (
            <Menu label={label} button={<IconButton icon="more" label={`More about ${label}`} size={32} iconSize={18} />}>
              <MenuItem icon="link" href={guide} note="It opens in your browser">Its maker’s guide</MenuItem>
            </Menu>
          )}
        >
          <p>You put it in yourself, so Nonlinear can’t check it.</p>
        </SettingsLine>
      )
    case 'paid':
      return (
        <SettingsLine {...line} mark={<KeyMark isPaid />} state={words} tone="stuck" action={signIn('primary', 'Sign in…')}>
          <p>Each request costs money, and your plan isn’t used. Sign in with your plan instead.</p>
        </SettingsLine>
      )
    case 'out':
      return (
        <SettingsLine {...line} mark={<StatusMark kind="todo" silent />} state={words} tone="prog" action={signIn('secondary', 'Sign in…')}>
          <p>
            {who && `${who} can’t start until you sign in. `}The sign-in is {maker}’s own and opens in Terminal.
          </p>
        </SettingsLine>
      )
    case 'missing':
      return (
        <SettingsLine {...line} mark={<StatusMark kind="todo" silent />} state={words} tone="prog" action={again}>
          <p>{who && `${who} can’t start without it. `}Install {name} first, and then ask again.</p>
        </SettingsLine>
      )
    case 'unknown':
      return (
        <SettingsLine {...line} mark={<Icon name="away" size={18} color="prog" />} state={words} tone="prog" action={again}>
          <p>{typeof signed_in === 'object' ? signed_in.unknown : ''}</p>
        </SettingsLine>
      )
  }
}

function KeyMark({ isPaid = false }: { isPaid?: boolean }) {
  return <Icon name="key" size={20} color={isPaid ? 'stuck' : 'mut'} />
}
