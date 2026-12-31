import { useState } from 'react'
import { Button } from '../parts/button.tsx'
import { LinksProvider } from '../parts/link.tsx'
import { toast, Toasts } from '../parts/toast.tsx'
import { Chat } from '../screens/chats/chat.tsx'
import { FirstChat } from '../screens/chats/first-chat.tsx'
import { NewChat } from '../screens/chats/pick.tsx'
import type { ChatDoes, ChatWriting } from '../screens/chats/props.ts'
import { AllKeysLimitDialog, KeyRemoveDialog, KeyReplaceDialog } from '../screens/keys/key-dialogs.tsx'
import { KeyFormDialog } from '../screens/keys/key-form.tsx'
import { KeyModelsDialog } from '../screens/keys/key-models.tsx'
import { KeysSection } from '../screens/keys/keys-section.tsx'
import { useLook } from '../theme/look.ts'
import { asked } from './asked.ts'
import { accounts as chatAccounts, models as chatModels } from './chats-samples.ts'
import {
  sampleCompanies,
  sampleCompanyKeys,
  sampleCompanyKeysEmpty,
  sampleCompanyKeysPaused,
  sampleKeyChat,
  sampleKeyChatAtLimit,
  sampleKeyChatPaused,
  sampleKeyModelViews,
  sampleKeyPrices,
  sampleKeyRows,
  sampleModels,
  sampleModels420,
  sampleModelsWithError,
} from './keys-samples.ts'

type View =
  | 'list'
  | 'none'
  | 'paused'
  | 'add'
  | 'add-cancelled'
  | 'edit'
  | 'replace'
  | 'remove'
  | 'all-limit'
  | 'models'
  | 'models-error'
  | 'models-420'
  | 'chat-pick'
  | 'chat-pick-keys-only'
  | 'chat-first'
  | 'chat-live'
  | 'chat-limit'
  | 'chat-paused'

const VIEWS: readonly { id: View; name: string }[] = [
  { id: 'list', name: 'Keys list' },
  { id: 'none', name: 'No keys' },
  { id: 'paused', name: 'Paused after backup' },
  { id: 'add', name: 'Add key' },
  { id: 'add-cancelled', name: 'Add cancelled' },
  { id: 'edit', name: 'Edit key' },
  { id: 'replace', name: 'Replace key' },
  { id: 'remove', name: 'Remove key' },
  { id: 'all-limit', name: 'All-keys limit' },
  { id: 'models', name: 'Models' },
  { id: 'models-error', name: 'Models refresh error' },
  { id: 'models-420', name: '420 models' },
  { id: 'chat-pick', name: 'Chat picker' },
  { id: 'chat-pick-keys-only', name: 'Picker (keys only)' },
  { id: 'chat-first', name: 'First chat empty' },
  { id: 'chat-live', name: 'Chat with spend' },
  { id: 'chat-limit', name: 'Chat at limit' },
  { id: 'chat-paused', name: 'Chat paused key' },
]

const noop = () => undefined
const say = (text: string) => { toast({ text }) }

const dummyWriting: ChatWriting = {
  drafts: {},
  write: noop,
  putAway: noop,
  throwAway: noop,
  takeOut: noop,
}

const dummyDoes: ChatDoes = {
  onSay: () => false,
  onStop: noop,
  onGoOn: noop,
  onAskAgain: noop,
  onOlder: noop,
  onAddFiles: noop,
  onLeaveOut: noop,
  onRename: noop,
  onTune: noop,
  onUsual: noop,
  onMoney: noop,
  onOtherModel: noop,
  onMakeIssue: noop,
  onTrash: noop,
  onSignIn: noop,
}

const initialShow = (): View => {
  const from = new URLSearchParams(window.location.search).get('show')
  return VIEWS.some(({ id }) => id === from) ? (from as View) : 'list'
}

/** Interactive gallery of every API key state: `gallery.html?only=keys&show=models`. */
export function KeysGallery() {
  useLook(asked())
  const [view, setView] = useState<View>(initialShow)
  const [starred, setStarred] = useState<string[]>(['model-a', 'vendor-1/model-001'])
  const toggleStar = (name: string) => {
    setStarred((now) => (now.includes(name) ? now.filter((one) => one !== name) : [...now, name]))
  }

  const firstKey = sampleKeyRows[0]
  const routerKey = sampleKeyRows[2]
  if (!firstKey || !routerKey) return null

  return (
    <LinksProvider openLink={(url) => { say(`Would open ${url}`) }} issue={() => undefined}>
      <main className="gallery" tabIndex={-1}>
        <header className="gallery-top">
          <h1>API keys gallery</h1>
          {VIEWS.map(({ id, name }) => (
            <Button key={id} size="small" look={view === id ? 'primary' : 'secondary'} onPress={() => { setView(id) }}>
              {name}
            </Button>
          ))}
        </header>

        <div className="settings">
          <div>
            {(view === 'list' || view === 'none' || view === 'paused') && (
              <KeysSection
                data={view === 'none' ? sampleCompanyKeysEmpty : view === 'paused' ? sampleCompanyKeysPaused : sampleCompanyKeys}
                onAdd={() => { setView('add') }}
                onEdit={() => { setView('edit') }}
                onReplace={() => { setView('replace') }}
                onModels={() => { setView('models') }}
                onRemove={() => { setView('remove') }}
                onEnterKey={(row) => { say(`Would open Mac key window for ${row.settings.name}`) }}
                onConfirmNoKey={(row) => { say(`Would confirm ${row.settings.name}`) }}
                onAllLimit={() => { setView('all-limit') }}
              />
            )}

            {view === 'chat-first' && (
              <FirstChat
                models={[]}
                accounts={[]}
                companyKeys={sampleCompanyKeysEmpty}
                accountsHref="#accounts"
                onStart={noop}
                onEvery={() => { setView('chat-pick') }}
                onAddKey={() => { setView('add') }}
              />
            )}

            {(view === 'chat-live' || view === 'chat-limit' || view === 'chat-paused') && (
              <div style={{ height: 540, display: 'flex', border: '1px solid var(--line)', borderRadius: 10, overflow: 'hidden' }}>
                <Chat
                  page={view === 'chat-limit' ? sampleKeyChatAtLimit : view === 'chat-paused' ? sampleKeyChatPaused : sampleKeyChat}
                  models={[...chatModels, ...sampleKeyModelViews]}
                  accounts={chatAccounts}
                  companyKeys={view === 'chat-paused' ? sampleCompanyKeysPaused : sampleCompanyKeys}
                  keyPrices={sampleKeyPrices}
                  accountsHref="#accounts"
                  writing={dummyWriting}
                  does={dummyDoes}
                />
              </div>
            )}
          </div>
        </div>

        {view === 'add' && (
          <KeyFormDialog
            mode="add"
            companies={sampleCompanies}
            existingKeys={sampleKeyRows}
            onSave={(settings) => { say(`Would save ${settings.name} and open Mac key window`) }}
            onClose={() => { setView('list') }}
          />
        )}

        {view === 'add-cancelled' && (
          <KeyFormDialog
            mode="add"
            companies={sampleCompanies}
            existingKeys={sampleKeyRows}
            waitingForKey={{ cancelled: true, rowId: 9 }}
            refused="The service didn’t accept the key. Paste it again or make a new one."
            onSave={noop}
            onRetryAsk={() => { say('Would open Mac key window again') }}
            onClose={() => { setView('list') }}
          />
        )}

        {view === 'edit' && (
          <KeyFormDialog
            mode="edit"
            companies={sampleCompanies}
            existingKeys={sampleKeyRows}
            row={routerKey}
            onSave={(settings) => { say(`Saved changes for ${settings.name}`) }}
            onClose={() => { setView('list') }}
          />
        )}

        {view === 'replace' && (
          <KeyReplaceDialog
            row={firstKey}
            companies={sampleCompanies}
            onReplace={() => { say('Would open Mac password dialog to replace key') }}
            onClose={() => { setView('list') }}
          />
        )}

        {view === 'remove' && (
          <KeyRemoveDialog
            row={firstKey}
            companies={sampleCompanies}
            onRemove={() => { say('Would remove key from Keychain') }}
            onClose={() => { setView('list') }}
          />
        )}

        {view === 'all-limit' && (
          <AllKeysLimitDialog
            data={sampleCompanyKeys}
            onSave={() => { say('Saved all-keys monthly limit') }}
            onClose={() => { setView('list') }}
          />
        )}

        {(view === 'models' || view === 'models-error' || view === 'models-420') && (
          <KeyModelsDialog
            row={routerKey}
            company={sampleCompanies[2]}
            data={view === 'models-420' ? sampleModels420 : view === 'models-error' ? sampleModelsWithError : sampleModels}
            starred={starred}
            onToggleStar={toggleStar}
            onRefresh={() => { say('Refreshed models') }}
            onPick={(name) => { say(`Picked model ${name}`) }}
            onClose={() => { setView('list') }}
          />
        )}

        {(view === 'chat-pick' || view === 'chat-pick-keys-only') && (
          <NewChat
            models={view === 'chat-pick-keys-only' ? sampleKeyModelViews : [...chatModels, ...sampleKeyModelViews]}
            accounts={view === 'chat-pick-keys-only' ? [] : chatAccounts}
            companyKeys={sampleCompanyKeys}
            keyPrices={sampleKeyPrices}
            onStart={(model) => { say(`Started chat with ${model.name}`) }}
            onSignIn={noop}
            onBrowseKeyModels={() => { setView('models') }}
            onManageKeys={() => { setView('list') }}
            onAddKey={(company) => { say(`Add a key for ${company}`) }}
            onClose={() => { setView('list') }}
          />
        )}
      </main>
      <Toasts />
    </LinksProvider>
  )
}
