import { Fragment, useRef, type ReactElement, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { offToWrite } from '../../parts/away.ts'
import { Button, IconButton } from '../../parts/button.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import { Empty } from '../../parts/empty.tsx'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { listed } from '../../parts/listed.ts'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuRule } from '../../parts/menu.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import { isWritingAnAccount } from './account-add.tsx'
import { accountDraft } from './account-draft.ts'
import { companyOf, stateOf } from './account-state.tsx'
import { Settings, SettingsLine } from '../../parts/settings.tsx'
import { CrewScreen } from './head.tsx'
import { HeardAt } from './heard.tsx'
import { useRestsWhenItChanges } from './rests.ts'
import type { AccountView } from '../../wire/AccountView.ts'
import { AccountAllowances } from '../usage/plans.tsx'
import { programs, untried } from './words.ts'
import './settings.css'

export interface AccountsPageProps {
  accounts: readonly AccountView[]
  crew: readonly CrewView[]
  /** The accounts whose own sign-in is open in Terminal. One leaves this list only when its
      program says that it is signed in, or when the owner gives up with "Never mind". */
  signingIn?: readonly string[]
  /** The drafts of the page: an account that somebody began to add, and other names. */
  writing: Drafting
  /** When the programs were asked last. Nothing while that is still going on for the first time. */
  askedAt: number | null
  /** The first answer isn't there yet: until then nobody knows what is on this page. */
  isLoading?: boolean
  /** They are being asked right now. */
  isAsking?: boolean
  onAdd: () => void
  /** Opens the program's own sign-in in Terminal. Nonlinear has none of its own. */
  onSignIn: (account: AccountView) => void
  /** The owner gives up on that sign-in: the line says again how the account really is. Nothing
      is closed in Terminal. */
  onNeverMind: (account: AccountView) => void
  /** Asks every program again how it is signed in. */
  onAskAgain: () => void
  /** Gives an account another name. */
  onRename?: ((account: AccountView) => void) | undefined
  /** Asks before taking an account out of Nonlinear. */
  onRemove?: ((account: AccountView) => void) | undefined
  /** Optional API keys section rendered below the plan accounts in the same scrollable column. */
  keys?: ReactNode
  off?: string | undefined
}

/** The accounts that the agents run on. The owner signs in with each program itself. */
export function AccountsPage({
  accounts, crew, signingIn = [], writing, askedAt, isLoading = false, isAsking = false, onAdd, onSignIn, onNeverMind, onAskAgain, onRename, onRemove, keys, off,
}: AccountsPageProps) {
  const plansEmpty = (
    <div className="crew-empty">
      {askedAt === null ? (
        <Empty icon="key" title="Checking your AI programs">
          Each program reports its own sign-in status. This can take a few seconds.
        </Empty>
      ) : (
        <Empty icon="key" title="No accounts yet">
          Add your first account and sign in through the program.
        </Empty>
      )}
    </div>
  )
  return (
    <CrewScreen
      page="accounts"
      isLoading={isLoading}
      action={isWritingAnAccount(writing.drafts)
        ? <Button data-setting="add-account" icon="write" onPress={onAdd} off={offToWrite(off)} label="Resume account setup">Resume draft</Button>
        : <Button data-setting="add-account" icon="plus" onPress={onAdd} off={offToWrite(off)}>Add an account</Button>}
    >
      {keys === undefined ? (
        accounts.length === 0 ? plansEmpty : (
          <Settings
            label="AI accounts"
            place="accounts"
            intro="Your agents use these accounts. Sign in through each program. Nonlinear never sees your password."
            foot={
              <span className="settings-asked">
                {askedAt === null ? 'Not checked yet.' : <span>Last checked <HeardAt at={askedAt} />.</span>}
                <Button data-setting="ask-again" look="text" onPress={onAskAgain} isPending={isAsking} off={off}>Refresh</Button>
              </span>
            }
          >
            <AccountLines
              accounts={accounts}
              signingIn={signingIn}
              off={off}
              onSignIn={onSignIn}
              onNeverMind={onNeverMind}
              isAsking={isAsking}
              onAskAgain={onAskAgain}
              manage={{ crew, writing, onRename, onRemove }}
            />
          </Settings>
        )
      ) : (
        <div className="settings" data-place="accounts">
          <div>
            {accounts.length === 0 ? plansEmpty : (
              <>
                <p className="settings-intro">
                  Your agents use these accounts. Sign in through each program. Nonlinear never sees your password.
                </p>
                <ul className="settings-list" aria-label="AI accounts">
                  <AccountLines
                    accounts={accounts}
                    signingIn={signingIn}
                    off={off}
                    onSignIn={onSignIn}
                    onNeverMind={onNeverMind}
                    isAsking={isAsking}
                    onAskAgain={onAskAgain}
                    manage={{ crew, writing, onRename, onRemove }}
                  />
                </ul>
                <div className="settings-foot">
                  <span className="settings-asked">
                    {askedAt === null ? 'Not checked yet.' : <span>Last checked <HeardAt at={askedAt} />.</span>}
                    <Button data-setting="ask-again" look="text" onPress={onAskAgain} isPending={isAsking} off={off}>Refresh</Button>
                  </span>
                </div>
              </>
            )}
            {keys}
          </div>
        </div>
      )}
    </CrewScreen>
  )
}

type LinesProps = Pick<AccountsPageProps, 'accounts' | 'signingIn' | 'off' | 'onSignIn' | 'onNeverMind' | 'isAsking' | 'onAskAgain'> & {
  /** Only the accounts page shows who uses an account and lets the owner change it. */
  manage?: Pick<AccountsPageProps, 'crew' | 'writing' | 'onRename' | 'onRemove'>
}

export function AccountLines({ accounts, signingIn = [], ...rest }: LinesProps) {
  const ordered = rest.manage ? accounts.toSorted((a, b) => companyOf(a).localeCompare(companyOf(b))) : accounts
  return ordered.map((account, index) => (
    <Fragment key={`${account.program}:${String(account.id)}`}>
      {rest.manage && (index === 0 || companyOf(ordered[index - 1] ?? account) !== companyOf(account)) && (
        <li className="account-company"><strong>{companyOf(account)}</strong></li>
      )}
      <AccountLine
        account={account}
        isSigningIn={signingIn.includes(account.label)}
        {...rest}
      />
    </Fragment>
  ))
}

interface AccountLineProps extends Omit<LinesProps, 'accounts' | 'signingIn'> {
  account: AccountView
  isSigningIn: boolean
}

function AccountLine({ account, isSigningIn, off, onSignIn, onNeverMind, isAsking = false, onAskAgain, manage }: AccountLineProps) {
  const users = manage?.crew.filter((one) => one.account === account.label) ?? []
  const { onRename, onRemove } = manage ?? {}
  const isRenaming = manage?.writing.drafts[accountDraft(account)] !== undefined
  const { label, program, signed_in, guide } = account
  const { name, maker } = programs[program]
  const { is, words } = stateOf(account)
  // Some programs can open a sign-in but never confirm a plan. Keep the way back to Terminal for
  // those. A known program can give an unclear answer because its check failed, or because of how it
  // is signed in. Nobody can tell which, so it has both: “Sign in…” and “Refresh”.
  const canSignIn = programs[program].sign_in !== null && !account.folder_problem
  const isOpen = isSigningIn && canSignIn && (is === 'paid' || is === 'out' || (is === 'unknown' && !programs[program].tried))
  useRestsWhenItChanges(`${is} ${String(isOpen)}`)
  const who = listed(users.map((one) => one.name))
  const line = {
    name: !manage && account.family === 'Gemini' && !label.includes('Gemini') ? `${label} (Gemini)` : label,
    id: `${program}:${String(account.id)}`,
    faces: manage && users.length > 0 && users.map((one) => <Portrait key={one.id} name={one.name} face={one.portrait} size={26} />),
  }
  // The button that had the focus can go: after "Never mind", or when the line changes by
  // itself. Then the main one that is there now gets it, which is the last before the menu.
  const box = useRef<HTMLSpanElement>(null)
  const mainOne = () => {
    const all = [...(box.current?.querySelectorAll<HTMLElement>('button, a, [role=link]') ?? [])]
    return all.findLast((one) => !one.hasAttribute('aria-haspopup')) ?? all.at(-1)
  }
  /** By its `key` a button stays the same one: "Sign in…" keeps the focus when it becomes "Open
      it again" and "Never mind" comes in before it. */
  const act = (...buttons: (ReactElement | false | undefined)[]) => {
    const shown = buttons.filter((one): one is ReactElement => Boolean(one))
    return shown.length > 0 ? (
      <span ref={box} className="account-does">
        {shown.map((one) => <Goes key={one.key} returnTo={mainOne}>{one}</Goes>)}
      </span>
    ) : undefined
  }
  const hasManage = onRename !== undefined || onRemove !== undefined
  const manageItems = hasManage && (
    <>
      {onRename && <MenuItem icon="write" off={off} onAction={() => { onRename(account) }}>{isRenaming ? 'Resume renaming…' : 'Rename…'}</MenuItem>}
      {onRemove && <MenuRule />}
      {onRemove && <MenuItem icon="trash" off={off} onAction={() => { onRemove(account) }}>Remove from Nonlinear…</MenuItem>}
    </>
  )
  const manageMenu = hasManage && (
    <Menu
      key="more"
      label={label}
      width={236}
      button={<IconButton icon="more" label={`More about ${label}`} size={32} iconSize={18} />}
      returnTo={mainOne}
    >
      {manageItems}
    </Menu>
  )
  // The words before the name of the account are those of the button.
  const refresh = <Button key="again" onPress={onAskAgain} isPending={isAsking} off={off} label={`Refresh ${label}`}>Refresh</Button>
  const again = act(refresh, manageMenu)
  const signIn = (look: 'primary' | 'secondary', said: string) => (
    <Button key="sign-in" look={look} onPress={() => { onSignIn(account) }} off={off} label={`${said} ${label}`}>{said}</Button>
  )

  if (isOpen) {
    return (
      <SettingsLine
        {...line}
        isNow
        mark={is === 'paid' ? <KeyMark isPaid /> : <StatusMark kind="progress" silent />}
        state={`${maker}’s own sign-in is open in Terminal`}
        tone="ink"
        action={act(
          <Button key="never-mind" look="quiet" onPress={() => { onNeverMind(account) }} label={`Never mind ${label}`}>Never mind</Button>,
          signIn('secondary', 'Open it again'),
        )}
      >
        {(manage ?? !programs[program].who) && (
          <p>
            Follow the instructions in Terminal. {programs[program].who ? 'This status updates automatically.' : 'When you finish, choose Never mind to stop waiting.'}
            {is === 'paid' && ' Until then each request still costs money.'}
          </p>
        )}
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
          action={manage && act(
            // Not the menu of the other states: one that is open closes when the line changes, and
            // nobody presses something else than what stood there.
            <Menu
              key="signed-in"
              label={label}
              width={236}
              button={<IconButton icon="more" label={`More about ${label}`} size={32} iconSize={18} />}
              returnTo={mainOne}
            >
              <MenuItem icon="undo" off={off} onAction={onAskAgain}>Refresh</MenuItem>
              <MenuItem icon="key" off={off} onAction={() => { onSignIn(account) }} note={`Opens ${maker}’s own sign-in in Terminal`}>
                Sign in again…
              </MenuItem>
              {manageItems}
            </Menu>,
          )}
        >
          {manage && <AccountAllowances known={account.allowances} />}
        </SettingsLine>
      )
    case 'own':
      return (
        <SettingsLine
          {...line}
          mark={<KeyMark />}
          state={words}
          action={act(guide !== null && <Button key="guide" href={guide} icon="link" label={`Provider’s guide for ${label}`}>Provider’s guide</Button>, manageMenu)}
        >
          {manage && <p><Words>{typeof signed_in === 'object' ? signed_in.unknown : 'Enter the key yourself in the program’s settings. Nonlinear can’t verify it.'}</Words></p>}
          {manage && <AccountAllowances known={account.allowances} />}
        </SettingsLine>
      )
    case 'paid':
      return (
        <SettingsLine {...line} mark={<KeyMark isPaid />} state={words} tone="stuck" action={act(signIn('primary', 'Sign in…'), manageMenu)}>
          <p>Each request costs money and doesn’t use your plan. Sign in with your plan instead.</p>
        </SettingsLine>
      )
    case 'out':
      return (
        <SettingsLine {...line} mark={<StatusMark kind="todo" silent />} state={words} tone="prog" action={act(signIn('secondary', 'Sign in…'), manageMenu)}>
          {manage && <p>{who && `${who} can’t start until you sign in. `}The sign-in is {maker}’s own and opens in Terminal.</p>}
        </SettingsLine>
      )
    case 'missing':
      return (
        <SettingsLine {...line} mark={<StatusMark kind="todo" silent />} state={words} tone="prog" action={again}>
          {manage && <p>{who && `${who} can’t start without it. `}Install {name} first, then choose Refresh.</p>}
        </SettingsLine>
      )
    case 'unknown':
      return (
        <SettingsLine {...line} mark={<Icon name="away" size={18} color="prog" />} state={programs[program].tried ? words : `${words} · ${untried}`} tone="prog"
          action={canSignIn ? act(signIn('secondary', 'Sign in…'), programs[program].tried && refresh, manageMenu) : again}>
          {program !== 'other' && <p><Words>{typeof signed_in === 'object' ? signed_in.unknown : ''}</Words></p>}
          {manage && <AccountAllowances known={account.allowances} />}
        </SettingsLine>
      )
  }
}

/** Around a button that can go while it has the focus. */
function Goes({ returnTo, children }: { returnTo: ReturnTo; children: ReactNode }) {
  return <span ref={useGoesAway<HTMLSpanElement>(returnTo)} className="account-does">{children}</span>
}

function KeyMark({ isPaid = false }: { isPaid?: boolean }) {
  return <Icon name="key" size={20} color={isPaid ? 'stuck' : 'mut'} />
}
