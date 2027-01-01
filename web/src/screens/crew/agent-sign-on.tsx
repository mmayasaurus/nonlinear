import { useRef, useState, type ReactNode } from 'react'
import { Portrait } from '../../icons/portraits.tsx'
import { offToWrite } from '../../parts/away.ts'
import { Button } from '../../parts/button.tsx'
import { copyHere } from '../../parts/copy.ts'
import { agentLine } from './crew-page.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Words } from '../../parts/long-words.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { NonLink } from '../../wire/NonLink.ts'
import { Goes } from '../goes.tsx'
import { HowItRuns, stateOf } from './account-state.tsx'
import type { AccountView } from '../../wire/AccountView.ts'
import { asWord, programs } from './words.ts'
import './agent.css'

export interface AgentSignOnProps {
  crew: CrewView
  /** Nothing while the programs are still being asked. */
  accounts: readonly AccountView[] | undefined
  /** The page "AI accounts". */
  accountsHref: string
  /** It was added a moment ago, and this comes by itself. */
  isNew?: boolean
  /** Opens the agent's form to choose an account, when the agent has none yet. */
  onChooseAccount?: (() => void) | undefined
  off?: string | undefined
  /** Puts a text where ⌘V finds it. Without it, the page does that itself. */
  onCopy?: (text: string) => Promise<void>
  /** Whether Terminal knows `non`, which every one of these texts needs. Nothing in a copy for tests. */
  link?: string | { non: NonLink; failure: string | undefined; isLinking: boolean; onLink: () => void } | undefined
  onClose: () => void
  /** Where the focus goes afterwards. For a new agent: its line, `agentLine` of the crew page. */
  returnTo?: ReturnTo
}

/** A line of the text: words, and the command behind them. */
type Said = readonly [words: string, command?: string]
const asText = (lines: readonly Said[]) => lines.map(([words, command = '']) => words + command).join('\n')

/** How an agent signs on: what to paste into a new session. If its account has a folder of
    its own, only `non run` starts a session on it. Without an account, it says so first and
    shows no text until the agent has one. */
export function AgentSignOn({ crew, accounts: known, accountsHref, isNew = false, onChooseAccount, off, onCopy = copyHere, link: status, onClose, returnTo }: AgentSignOnProps) {
  const body = useRef<HTMLDivElement>(null)
  const [copied, setCopied] = useState<{ text: string; worked: boolean } | null>(null)
  const { name } = crew
  const accounts = known ?? []
  const account = accounts.find(({ label }) => label === crew.account)
  const hasNoAccount = crew.account === null
  // It has an account, and nobody here knows it: not loaded yet, called something else now, or
  // taken out. Then no text is right. The one for an ordinary session would run on another account.
  const link = typeof status === 'string' ? undefined : status
  const isUnknown = crew.account !== null && (!account || typeof status === 'string')
  const runs = account?.own_folder === true || (account && !programs[account.program].usual)
  const program = account && programs[account.program]
  const usual = account && accounts.find((one) => one.program === account.program && !one.own_folder)
  // With `=`, so that a name such as --json isn't taken for an option.
  const non = link?.non.command ?? 'non'
  const as = `${non} --agent=${asWord(name)}`

  const start: readonly Said[] = [['', `${as} run -- ${account?.program === 'other' ? asWord(account.label) : program?.command ?? ''}`]]
  const greeting: Said = [`In Nonlinear, where our issues are, your name is ${name}.`]
  const help: Said = ['For everything else: ', `${runs ? 'non' : as} --help`]
  const message: readonly Said[] = runs
    ? [greeting, ['See what you could do: ', 'non next'], help]
    : [greeting, ['Start every Nonlinear command with ', as], ['Sign on first: ', `${as} sign-on`], ['Then see what you could do: ', `${as} next`], help]

  const copy = (lines: readonly Said[]) => {
    const text = asText(lines)
    onCopy(text).then(
      () => { setCopied({ text, worked: true }) },
      () => { setCopied({ text, worked: false }) },
    )
  }
  const isCopied = (lines: readonly Said[]) => copied?.worked === true && copied.text === asText(lines)
  const copyButton = (lines: readonly Said[], words: string, look: 'primary' | 'secondary') => (
    <Button look={look} size={look === 'primary' ? 'medium' : 'small'} onPress={() => { copy(lines) }} label={isCopied(lines) ? 'Copied' : words}>
      {isCopied(lines) ? 'Copied' : look === 'primary' ? words : 'Copy'}
    </Button>
  )
  return (
    <Dialog
      isOpen
      width={runs ? 620 : 560}
      label={isNew ? `${name} is in the crew` : `How ${name} signs on`}
      onClose={onClose}
      note={copied?.worked === false
        ? <span role="alert">Couldn’t copy. Select the text and press ⌘C.</span>
        : isNew && `To find this again, choose “Sign-on instructions” from ${name}’s menu.`}
      actions={hasNoAccount ? (
        onChooseAccount ? (
          <>
            <Button onPress={onClose}>Done</Button>
            <Button look="primary" off={offToWrite(off)} onPress={onChooseAccount}>Choose an account…</Button>
          </>
        ) : (
          <Button look="primary" onPress={onClose}>Done</Button>
        )
      ) : runs || isUnknown ? (
        <Button look="primary" onPress={onClose}>Done</Button>
      ) : (
        <>
          <Button onPress={onClose}>Done</Button>
          {copyButton(message, 'Copy the text', 'primary')}
        </>
      )}
      returnTo={returnTo ?? (() => agentLine(crew.id))}
    >
      <div className="agent-sign-on" ref={body} tabIndex={-1}>
        <header>
          <Portrait name={name} face={crew.portrait} size={54} silent />
          <div>
            <h2><Words>{isNew ? `${name} is in the crew` : `How ${name} signs on`}</Words></h2>
            <p>
              <Words>{account ? `Account: ${account.label}` : crew.account === null ? 'No account yet' : `Account: ${crew.account}`}</Words>
            </p>
          </div>
        </header>
        {account && !['plan', 'own'].includes(stateOf(account).is) && (
          <p className="agent-runs"><HowItRuns account={account} href={accountsHref} /></p>
        )}
        {link && !link.non.linked && !hasNoAccount && !isUnknown && (
          <div className="agent-link">
            <p>
              {link.non.problem ?? link.failure ?? <>Agents talk to Nonlinear with the command <code>non</code>. Choose “Link non” or use the full path below.</>}
            </p>
            {!link.non.problem && (
              <Goes to={body}>
                <Button size="small" isPending={link.isLinking} off={off} onPress={link.onLink}>Link non</Button>
              </Goes>
            )}
          </div>
        )}
        {hasNoAccount ? (
          <p>
            <Words>
              {`${name} needs an account before it can sign on. Choose what it runs on first, and the text to paste appears here.${onChooseAccount ? '' : ` Open ${name}’s menu and choose “Edit”.`}`}
            </Words>
          </p>
        ) : isUnknown ? (
          <p role="status">
            <Words>{typeof status === 'string' ? status : !known ? 'Checking your AI accounts…' : `Nonlinear can’t find the account ${crew.account ?? ''}. It may have been renamed or removed. To avoid starting a session with the wrong account, open ${name}’s menu, choose “Edit” or “Resume draft”, and select an account under “Account”.`}</Words>
          </p>
        ) : runs ? (
          <>
            <p>
              <Words>{!account.own_folder ? `Start this command in your project folder in Terminal to sign on as ${name}.` : `An ordinary session of ${program?.name ?? ''} ${usual ? `would run on ${usual.label}` : 'wouldn’t run on this account'}. So start this one in Terminal, in the folder of your project. It signs ${name} on by itself:`}</Words>
            </p>
            <Text lines={start}>{copyButton(start, 'Copy the command', 'secondary')}</Text>
            <p>Then paste this as your first message:</p>
            <Text lines={message}>{copyButton(message, 'Copy the message', 'secondary')}</Text>
          </>
        ) : (
          <>
            <p>
              <Words>{`${name} starts to work once a session knows its name. Open a new session${program ? ` of ${program.name}` : ''} in the folder of your project, and paste this:`}</Words>
            </p>
            <Text lines={message} />
          </>
        )}
      </div>
    </Dialog>
  )
}

function Text({ lines, children }: { lines: readonly Said[]; children?: ReactNode }) {
  return (
    <div className="agent-text">
      <code>
        {lines.map(([words, command]) => (
          <span key={words}>{words}{command && <strong>{command}</strong>}</span>
        ))}
      </code>
      {children}
    </div>
  )
}
