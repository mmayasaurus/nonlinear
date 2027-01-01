import { RestOf } from '../../parts/long-list.tsx'
import { useId, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { few } from '../../parts/listed.ts'
import { Words } from '../../parts/long-words.tsx'
import { Refused } from '../../parts/refused.tsx'
import type { Company } from '../../wire/Company.ts'
import type { CompanyKeys } from '../../wire/CompanyKeys.ts'
import type { KeyLimit } from '../../wire/KeyLimit.ts'
import type { KeyRow } from '../../wire/KeyRow.ts'
import { draftFromLimit, LimitControl, resolveLimit, type LimitDraft } from './limit-control.tsx'
import { companyNameOf, formatLimit, formatMoney, keyDescription, keyNeedsSecret } from './money.ts'
import './keys.css'

export const limitNote = 'The first limit you reach stops new messages and ends any reply that would exceed it.'

export function KeyLink({ row, companies, billing = false }: { row: KeyRow; companies: readonly Company[]; billing?: boolean }) {
  const company = companies.find(({ id }) => id === row.settings.company)
  if (!company) return null
  const url = billing && company.billing_url ? company.billing_url : company.keys_url
  if (!url) return null
  return <Button look="text" size="snug" href={url} icon="link">Open {company.name} {url === company.billing_url ? 'billing' : 'keys'}</Button>
}

interface KeyReplaceDialogProps {
  row: KeyRow
  companies: readonly Company[]
  isPending?: boolean
  cancelled?: boolean
  refused?: string | undefined
  off?: string | undefined
  onReplace: () => void
  onClose: () => void
}

/** Confirms replacing the stored secret in Keychain while keeping limits and spending history. */
export function KeyReplaceDialog({
  row,
  companies,
  isPending = false,
  cancelled = false,
  refused,
  off,
  onReplace,
  onClose,
}: KeyReplaceDialogProps) {
  const company = companyNameOf(row.settings.company, companies)
  const canClose = !isPending || off !== undefined
  return (
    <Dialog
      isOpen
      stays
      width={560}
      title={`Replace key for “${row.settings.name}”`}
      sub={`${keyDescription(row, companies)} · ${formatMoney(row.spent)} spent this month`}
      onClose={() => { if (canClose) onClose() }}
      note={isPending ? 'Enter the new key in the Mac password window. Nonlinear then checks it, which can take a minute or two.' : 'Nothing changes if you cancel.'}
      actions={
        <>
          <Button isDisabled={!canClose} onPress={onClose}>Cancel</Button>
          <Button look="primary" isPending={isPending} off={off} onPress={onReplace}>
            Enter new key…
          </Button>
        </>
      }
    >
      <div className="key-form">
        <ul className="key-facts" aria-label="What happens when you replace this key">
          <li>
            <Icon name="key" size={18} />
            <div>
              <strong>Enter the new key in your Mac’s password window</strong>
              <span>This page never sees or stores the key. The new key replaces the old one in Keychain.</span>
            </div>
          </li>
          <li>
            <Icon name="stats" size={18} />
            <div>
              <strong>Your spending totals and limits stay as they are</strong>
              <span>
                {formatMoney(row.spent)} this month, {formatMoney(row.today)} today, and all limits remain unchanged.
              </span>
            </div>
          </li>
        </ul>
        <p className="keys-foot">
          The old key stays active at <Words>{company}</Words> until you revoke it there. <KeyLink row={row} companies={companies} />
        </p>
        {cancelled && (
          <p className="keys-muted" role="status">
            Canceled. Your existing key hasn’t changed.
          </p>
        )}
        <Refused what="Key wasn’t replaced.">{refused}</Refused>
      </div>
    </Dialog>
  )
}

interface KeyRemoveDialogProps {
  chats?: readonly string[] | undefined
  row: KeyRow
  companies: readonly Company[]
  isPending?: boolean
  refused?: string | undefined
  off?: string | undefined
  onRemove: () => void
  onClose: () => void
}

/** Confirms removing access for an API key while keeping its spending history. */
export function KeyRemoveDialog({
  chats,
  row,
  companies,
  isPending = false,
  refused,
  off,
  onRemove,
  onClose,
}: KeyRemoveDialogProps) {
  const company = companyNameOf(row.settings.company, companies)
  const canClose = !isPending || off !== undefined
  return (
    <Dialog
      isOpen
      stays
      role="alertdialog"
      width={560}
      title={`Remove “${row.settings.name}”?`}
      sub={`${keyDescription(row, companies)} · ${formatMoney(row.spent)} spent this month`}
      onClose={() => { if (canClose) onClose() }}
      note="You can’t undo this."
      actions={
        <>
          <Button isDisabled={!canClose} onPress={onClose}>Cancel</Button>
          <Button look="danger" isPending={isPending} off={off} onPress={onRemove}>
            Remove key
          </Button>
        </>
      }
    >
      <div className="key-form">
        <ul className="key-facts" aria-label="What happens when you remove this key">
          <li>
            <Icon name="key" size={18} />
            <div>
              <strong>{keyNeedsSecret(row) ? 'Nonlinear removes the key from Keychain' : 'Nonlinear disconnects this service'}</strong>
              <span>Choose another model to send new messages in these chats. Any replies in progress will stop.</span>
              {chats && chats.length > 0 && <span>Recent chats using it · <Words>{few(chats)}</Words></span>}
              {chats && <RestOf names={chats} label="Recent chats" />}
            </div>
          </li>
          <li>
            <Icon name="stats" size={18} />
            <div>
              <strong>Your spending history stays</strong>
              <span>{formatMoney(row.spent)} spent this month remains recorded under Removed keys.</span>
            </div>
          </li>
        </ul>
        {keyNeedsSecret(row) && (
          <p className="keys-foot">
            The key still works at <Words>{company}</Words> until you revoke it there. <KeyLink row={row} companies={companies} />
          </p>
        )}
        <Refused what="Key wasn’t removed.">{refused}</Refused>
      </div>
    </Dialog>
  )
}

interface AllKeysLimitDialogProps {
  data: Pick<CompanyKeys, 'month' | 'spent' | 'held'>
  isSaving?: boolean
  refused?: string | undefined
  off?: string | undefined
  onSave: (month: KeyLimit) => void
  onClose: () => void
}

/** Dialog to change the shared monthly spending limit across all API keys. */
export function AllKeysLimitDialog({
  data,
  isSaving = false,
  refused,
  off,
  onSave,
  onClose,
}: AllKeysLimitDialogProps) {
  const formId = useId()
  const [limit, setLimit] = useState<LimitDraft>(draftFromLimit(data.month))
  const [triedSubmit, setTriedSubmit] = useState(false)
  const canClose = !isSaving || off !== undefined
  const resolved = resolveLimit(limit, 'All-keys monthly limit')

  const submit = () => {
    setTriedSubmit(true)
    if (isSaving || off !== undefined || resolved.limit === undefined) return
    onSave(resolved.limit)
  }

  return (
    <Dialog
      isOpen
      stays
      width={540}
      title="Monthly limit for all API keys"
      sub={`${formatMoney(data.spent)} spent this calendar month · Currently ${formatLimit(data.month)}`}
      onClose={() => { if (canClose) onClose() }}
      note={limitNote}
      actions={
        <>
          <Button isDisabled={!canClose} onPress={onClose}>Cancel</Button>
          <Button look="primary" type="submit" form={formId} isPending={isSaving} off={off}>
            Save limit
          </Button>
        </>
      }
    >
      <form
        id={formId}
        inert={isSaving}
        className="key-form"
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
      >
        <LimitControl
          label="All keys together (calendar month)"
          presets={[20, 50, 100, 200]}
          value={limit}
          onChange={setLimit}
          showError={triedSubmit}
          off={off}
        />
        <Refused what="Limit wasn’t saved.">{refused}</Refused>
      </form>
    </Dialog>
  )
}
