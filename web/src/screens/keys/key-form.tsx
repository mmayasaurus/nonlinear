import { useEffect, useEffectEvent, useId, useRef, useState } from 'react'
import { Label, RadioButton, RadioField, RadioGroup } from 'react-aria-components/RadioGroup'
import { Icon } from '../../icons/icon.tsx'
import { whileAway } from '../../parts/away.ts'
import { Button } from '../../parts/button.tsx'
import { Choices } from '../../parts/choices.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Field } from '../../parts/field.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Segments } from '../../parts/segments.tsx'
import { Switch } from '../../parts/tick.tsx'
import type { Company } from '../../wire/Company.ts'
import type { HostChoice } from '../../wire/HostChoice.ts'
import type { KeyRow } from '../../wire/KeyRow.ts'
import type { KeySettings } from '../../wire/KeySettings.ts'
import type { ModelPrice } from '../../wire/ModelPrice.ts'
import type { OtherService } from '../../wire/OtherService.ts'
import type { ServiceForm } from '../../wire/ServiceForm.ts'
import type { WhichHosts } from '../../wire/WhichHosts.ts'
import { keptIn, type KeptForm, type RetryId } from './kept-form.ts'
import { KeyLink } from './key-dialogs.tsx'
import { draftFromLimit, LimitControl, resolveLimit, type LimitDraft } from './limit-control.tsx'
import {
  companyNameOf,
  formatMoney,
  hostChoiceInfo,
  keyDescription,
  keyNeedsSecret,
  parsePricePerMillion,
  priceInputValue,
  serviceFormNames,
} from './money.ts'
import './keys.css'

export interface KeyFormProps {
  mode: 'add' | 'edit'
  companies: readonly Company[]
  existingKeys: readonly KeyRow[]
  /** Row being edited (when `mode === 'edit'`). */
  row?: KeyRow | undefined
  /** Set in add mode after `save_company_key` succeeded, while waiting for the Mac password prompt. */
  waitingForKey?: { cancelled: boolean; rowId: number } | undefined
  /** The name of that key, and what else can be done with it. */
  waitingName?: string | undefined
  onEditWaiting?: (() => void) | undefined
  onDiscardWaiting?: (() => void) | undefined
  /** What was filled in here before and not sent, as `onKeep` gave it. The key itself is never in it:
      it is only typed into the Mac's own window. */
  kept?: string | undefined
  onKeep?: ((fields: string) => void) | undefined
  isSaving?: boolean
  isAskingKey?: boolean
  refused?: string | undefined
  off?: string | undefined
  onSave: (settings: KeySettings, fields: string) => void
  onRetryAsk?: (() => void) | undefined
  onClose: () => void
}

const MONTH_DAYS = [
  { id: '31', name: 'End of each month (starts on the 1st)' },
  ...Array.from({ length: 30 }, (_, i) => ({
    id: String(i + 1),
    name: `After day ${String(i + 1)} of each month`,
  })),
]

const RETRY_CHOICES = [
  { id: '0', name: 'Don’t retry' },
  { id: '60', name: '1 min' },
  { id: '300', name: '5 min' },
  { id: 'forever', name: 'Until Stop' },
] as const satisfies readonly { id: RetryId; name: string }[]

function retryIdFrom(seconds: number | null): RetryId {
  if (seconds === null) return 'forever'
  if (seconds === 0) return '0'
  if (seconds >= 300) return '300'
  return '60'
}

function retrySecondsFrom(id: RetryId): number | null {
  if (id === 'forever') return null
  return Number(id)
}

function parseSlugs(raw: string): string[] {
  return raw
    .split(/[,\n]/)
    .map((one) => one.trim())
    .filter((one) => one !== '')
}

function freeKeyName(base: string, existingKeys: readonly KeyRow[], ignoreId?: number): string {
  const taken = (candidate: string) =>
    existingKeys.some((one) => one.state !== 'removed' && one.id !== ignoreId && one.settings.name.toLowerCase() === candidate.toLowerCase())
  if (!taken(base)) return base
  let n = 2
  while (taken(`${base} ${String(n)}`)) n++
  return `${base} ${String(n)}`
}

/** Dialog to add a new API key (or custom service) or edit an existing key's settings. */
export function KeyFormDialog({
  mode,
  companies,
  existingKeys,
  row,
  waitingForKey,
  waitingName,
  onEditWaiting,
  onDiscardWaiting,
  kept,
  onKeep,
  isSaving = false,
  isAskingKey = false,
  refused,
  off,
  onSave,
  onRetryAsk,
  onClose,
}: KeyFormProps) {
  const formId = useId()
  const standard = companies.filter((one) => !one.custom)
  const customCompany = companies.find((one) => one.custom)
  const defaultCompany = row
    ? companies.find(({ id }) => id === row.settings.company) ?? companies[0]
    : standard[0] ?? customCompany

  const [begun] = useState(() => {
    const its = kept === undefined ? undefined : keptIn(kept)
    return companies.some(({ id }) => id === its?.companyId) ? its : undefined
  })
  const [companyId, setCompanyId] = useState<string>(begun?.companyId ?? defaultCompany?.id ?? row?.settings.company ?? '')
  const selectedCompany = companies.find(({ id }) => id === companyId)
  const isCustom = selectedCompany?.custom ?? row?.settings.service !== null

  const [customName, setCustomName] = useState<string | null>(row ? row.settings.name : begun?.customName ?? null)
  const suggestedName = freeKeyName(selectedCompany?.name ?? 'API key', existingKeys, row?.id)
  const nameValue = customName ?? suggestedName

  // Custom service fields
  const [address, setAddress] = useState(row?.settings.service?.address ?? begun?.address ?? '')
  const [serviceForm, setServiceForm] = useState<ServiceForm>(row?.settings.service?.form ?? begun?.serviceForm ?? 'chat')
  const [needsKey, setNeedsKey] = useState<boolean>(row ? keyNeedsSecret(row) : begun?.needsKey ?? true)
  const initialPrice = row?.settings.service?.price ?? null
  const [priceKnown, setPriceKnown] = useState<boolean>(begun?.priceKnown ?? initialPrice !== null)
  const [priceIn, setPriceIn] = useState<string>(initialPrice ? priceInputValue(initialPrice.input) : begun?.priceIn ?? '')
  const [priceOut, setPriceOut] = useState<string>(initialPrice ? priceInputValue(initialPrice.output) : begun?.priceOut ?? '')

  // Limits: require an explicit choice for both day and month when adding a key.
  const [dayLimit, setDayLimit] = useState<LimitDraft>(row ? draftFromLimit(row.settings.limits.day) : begun?.dayLimit ?? { mode: null, text: '' })
  const [monthLimit, setMonthLimit] = useState<LimitDraft>(row ? draftFromLimit(row.settings.limits.month) : begun?.monthLimit ?? { mode: null, text: '' })
  const [monthDay, setMonthDay] = useState<number>(row?.settings.limits.month_day ?? begun?.monthDay ?? 31)

  const [remind, setRemind] = useState(begun?.remind ?? row?.settings.save_work !== 0)
  const [saveWork, setSaveWork] = useState(begun?.saveWork ?? String(row?.settings.save_work || 80))
  const savingAt = remind ? Number(saveWork) : 0
  const badReminder = remind && (!Number.isInteger(savingAt) || savingAt < 1 || savingAt > 100)

  // Retry & host privacy options
  const [retryId, setRetryId] = useState<RetryId>(begun?.retryId ?? retryIdFrom(row ? row.settings.retry_seconds : 60))
  const [whichHosts, setWhichHosts] = useState<WhichHosts>(row?.settings.hosts?.which ?? begun?.whichHosts ?? 'no_training')
  const [onlyHosts, setOnlyHosts] = useState<string>(row?.settings.hosts?.only.join(', ') ?? begun?.onlyHosts ?? '')
  const [orderHosts, setOrderHosts] = useState<string>(row?.settings.hosts?.order.join(', ') ?? begun?.orderHosts ?? '')
  const [allowFallbacks, setAllowFallbacks] = useState<boolean>(row?.settings.hosts?.allow_fallbacks ?? begun?.allowFallbacks ?? true)
  const [moreHostsOpen, setMoreHostsOpen] = useState<boolean>(
    Boolean(row?.settings.hosts && (row.settings.hosts.only.length > 0 || row.settings.hosts.order.length > 0 || !row.settings.hosts.allow_fallbacks)),
  )

  const fields = JSON.stringify({
    companyId, customName, address, serviceForm, needsKey, priceKnown, priceIn, priceOut, dayLimit, monthLimit, monthDay, remind, saveWork,
    retryId, whichHosts, onlyHosts, orderHosts, allowFallbacks,
  } satisfies KeptForm)
  const before = useRef(fields)
  const keep = useEffectEvent(() => { onKeep?.(fields) })
  useEffect(() => {
    if (before.current === fields) return
    before.current = fields
    keep()
  }, [fields])

  const [triedSubmit, setTriedSubmit] = useState(false)

  const busy = isSaving || isAskingKey
  const canClose = !busy || off !== undefined
  const activeNeedsKey = isCustom ? needsKey : true

  // Validation
  const trimmedName = nameValue.trim()
  const nameError = triedSubmit && trimmedName === '' ? 'Enter a name for this key.' : undefined
  const trimmedAddress = address.trim()
  const addressError =
    triedSubmit && isCustom && mode === 'add' && trimmedAddress === ''
      ? 'Enter the base URL for this service (often ending in /v1).'
      : undefined

  let parsedPrice: ModelPrice | null = null
  let priceError: string | undefined
  if (isCustom && priceKnown) {
    const input = parsePricePerMillion(priceIn)
    const output = parsePricePerMillion(priceOut)
    if (input === null || output === null) {
      priceError = 'Enter input and output prices of $0 or more per million tokens, or turn off “I know the price per million tokens”.'
    } else {
      parsedPrice = { input, output }
    }
  }

  const dayResolved = resolveLimit(dayLimit, 'Daily limit')
  const monthResolved = resolveLimit(monthLimit, 'Monthly limit')
  const hasValidationError =
    badReminder ||
    trimmedName === '' ||
    (isCustom && mode === 'add' && trimmedAddress === '') ||
    (isCustom && priceKnown && priceError !== undefined) ||
    dayResolved.error !== undefined ||
    monthResolved.error !== undefined ||
    companyId === ''

  const buildSettings = (): KeySettings | null => {
    if (hasValidationError) return null

    let service: OtherService | null = null
    if (isCustom) {
      service =
        mode === 'edit' && row?.settings.service
          ? {
              address: row.settings.service.address,
              form: row.settings.service.form,
              needs_key: row.settings.service.needs_key,
              price: parsedPrice,
            }
          : {
              address: trimmedAddress,
              form: serviceForm,
              needs_key: needsKey,
              price: parsedPrice,
            }
    }

    let hosts: HostChoice | null = null
    if (selectedCompany?.hosts) {
      const only = parseSlugs(onlyHosts)
      const order = parseSlugs(orderHosts)
      if (whichHosts !== 'no_training' || only.length > 0 || order.length > 0 || !allowFallbacks) {
        hosts = { which: whichHosts, only, order, allow_fallbacks: allowFallbacks }
      }
    }

    return {
      name: trimmedName,
      company: mode === 'edit' && row ? row.settings.company : companyId,
      limits: {
        day: dayResolved.limit,
        month: monthResolved.limit,
        month_day: monthDay,
      },
      retry_seconds: retrySecondsFrom(retryId),
      ...(savingAt !== 80 && { save_work: savingAt }),
      service,
      hosts,
    }
  }

  const submit = () => {
    setTriedSubmit(true)
    if (busy || off !== undefined) return
    if (waitingForKey && onRetryAsk) {
      onRetryAsk()
      return
    }
    const settings = buildSettings()
    if (settings) onSave(settings, fields)
  }

  const companyLabel = companyNameOf(mode === 'edit' && row ? row.settings.company : companyId, companies)
  const title = mode === 'edit' && row ? `Edit “${row.settings.name}”` : 'Add an API key'
  const primaryLabel = waitingForKey
    ? 'Enter key…'
    : mode === 'edit'
      ? row?.state === 'paused' && !activeNeedsKey
        ? 'Save and use again'
        : 'Save changes'
      : activeNeedsKey
        ? 'Save and enter key…'
        : 'Add service'

  return (
    <Dialog
      isOpen
      stays
      width={660}
      title={title}
      sub={
        mode === 'add'
          ? 'Choose a company, set your spending limits, and then enter the key in the Mac’s password window.'
          : row && `${keyDescription(row, companies)} · ${formatMoney(row.today)} today · ${formatMoney(row.spent)} this month`
      }
      onClose={() => { if (canClose) onClose() }}
      note={
        isAskingKey
          ? 'Enter your key in the Mac password window. Nonlinear then checks it, which can take a minute or two.'
          : activeNeedsKey
            ? 'Your key goes straight from the Mac window into Keychain.'
            : 'No key is stored for this service.'
      }
      actions={
        <>
          <Button isDisabled={!canClose} onPress={onClose}>
            {waitingForKey ? 'Close' : 'Cancel'}
          </Button>
          <Button look="primary" type="submit" form={formId} isPending={busy} off={off}>
            {primaryLabel}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        inert={busy}
        className="key-form"
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
      >
        {waitingForKey ? (
          <div className="key-waiting-box" role="status">
            <strong>
              {waitingForKey.cancelled ? 'Key entry canceled.' : 'Settings saved. You still need to enter the key.'}
            </strong>
            <p>
              “<Words>{waitingName ?? trimmedName}</Words>” is waiting for a key in AI accounts. Press <strong>Enter key…</strong> to open the Mac password window again, or close this dialog and finish later.
            </p>
            <Refused what="Key was not saved.">{refused}</Refused>
            {onEditWaiting && onDiscardWaiting && (
              <div>
                <Button look="text" isDisabled={busy} off={off} onPress={onEditWaiting}>Edit settings…</Button>
                <Button look="text" isDisabled={busy} off={off} onPress={onDiscardWaiting}>Remove…</Button>
              </div>
            )}
          </div>
        ) : (
          <>
            {mode === 'add' && companies.length > 1 ? (
              <div className="key-section">
                <RadioGroup
                  className="key-section"
                  value={companyId}
                  onChange={(next) => {
                    setCompanyId(next)
                  }}
                >
                  <Label className="choices-label">Company</Label>
                  <div className="key-companies">
                    {standard.map((company) => (
                      <RadioField key={company.id} value={company.id} className="choice-field">
                        <RadioButton className="key-company-tile">
                          <span className="choice-ring" />
                          <span><Words>{company.name}</Words></span>
                        </RadioButton>
                      </RadioField>
                    ))}
                  </div>
                  {customCompany && (
                    <div className="key-other-row">
                      <RadioField value={customCompany.id} className="choice-field">
                        <RadioButton className="key-company-tile">
                          <span className="choice-ring" />
                          <span><Words>{customCompany.name}</Words></span>
                        </RadioButton>
                      </RadioField>
                      <span className="keys-all-note">Connect a compatible AI service using its web address.</span>
                    </div>
                  )}
                </RadioGroup>
                {selectedCompany?.keys_url && (
                  <div><Button href={selectedCompany.keys_url} icon="link">Get a key</Button></div>
                )}
              </div>
            ) : (
              <div className="key-readonly">
                <strong><Words>{companyLabel}</Words></strong>
                {mode === 'edit' && row && <KeyLink row={row} companies={companies} billing />}
                {mode === 'add' && selectedCompany?.keys_url && <Button href={selectedCompany.keys_url} icon="link">Get a key</Button>}
                {row?.settings.service && (
                  <>
                    <span className="keys-address"><Words>{row.settings.service.address}</Words></span>
                    <span className="keys-muted">· {serviceFormNames[row.settings.service.form]}</span>
                    <span className="keys-muted">· {row.settings.service.needs_key ? 'Uses a key' : 'No key'}</span>
                  </>
                )}
                {mode === 'edit' && <span className="keys-all-note">To change the company, address, or API message format, add a new key.</span>}
              </div>
            )}

            {companyId === 'zai' && <p>Use a Standard API key for chats. Your Coding Plan key belongs in the program you run.</p>}
            {isCustom && (
              <div className="key-service-box">
                {mode === 'add' && (
                  <>
                    <Field
                      label="Service address (base URL)"
                      look="medium"
                      placeholder="https://example.com"
                      value={address}
                      onChange={setAddress}
                      error={addressError}
                      hint="Paste the address from your provider’s guide. It often ends in /v1."
                      off={whileAway(off)}
                      autoComplete="off"
                      spellCheck="false"
                    />
                    <div className="key-limit-head">
                      <span>API message format</span>
                      <Segments
                        label="API message format"
                        value={serviceForm}
                        onChange={setServiceForm}
                        off={off}
                        choices={[
                          { id: 'chat', name: serviceFormNames.chat },
                          { id: 'responses', name: serviceFormNames.responses },
                          { id: 'messages', name: serviceFormNames.messages },
                        ]}
                      />
                    </div>
                    <div className="key-limit-head">
                      <span>Does this service need a key?</span>
                      <Segments
                        label="Does this service need a key?"
                        value={needsKey ? 'yes' : 'no'}
                        onChange={(choice) => { setNeedsKey(choice === 'yes') }}
                        off={off}
                        choices={[
                          { id: 'yes', name: 'Requires a key' },
                          { id: 'no', name: 'No key needed' },
                        ]}
                      />
                    </div>
                  </>
                )}

                <Switch
                  label="I know the price per million tokens"
                  isSelected={priceKnown}
                  onChange={setPriceKnown}
                  off={off}
                />
                {priceKnown ? (
                  <>
                    <div className="key-pair">
                      <Field
                        label="Input ($ per 1M tokens)"
                        look="medium"
                        placeholder="0.50"
                        value={priceIn}
                        onChange={setPriceIn}
                        off={whileAway(off)}
                        autoComplete="off"
                      />
                      <Field
                        label="Output ($ per 1M tokens)"
                        look="medium"
                        placeholder="2.00"
                        value={priceOut}
                        onChange={setPriceOut}
                        off={whileAway(off)}
                        autoComplete="off"
                      />
                    </div>
                    {triedSubmit && priceError && (
                      <p className="keys-spend-warn" role="alert">{priceError}</p>
                    )}
                  </>
                ) : (
                  <p className="keys-all-note">Without prices, Nonlinear marks requests as unpriced. It never assumes they’re free.</p>
                )}
              </div>
            )}

            <Field
              label="Name"
              look="medium"
              width={320}
              value={nameValue}
              onChange={(text) => { setCustomName(text) }}
              error={nameError}
              off={whileAway(off)}
              autoComplete="off"
            />

            <div className="key-section">
              <h3>Spending limits</h3>
              <LimitControl
                label="Daily limit"
                hint="Choose a daily dollar cap or No limit."
                presets={[2, 5, 10, 25]}
                value={dayLimit}
                onChange={setDayLimit}
                showError={triedSubmit}
                off={off}
              />
              <LimitControl
                label="Monthly limit"
                hint="Choose a monthly dollar cap or No limit."
                presets={[5, 20, 50, 200]}
                value={monthLimit}
                onChange={setMonthLimit}
                showError={triedSubmit}
                off={off}
              />
              <Picker
                label="Monthly reset"
                showLabel
                look="field"
                size="medium"
                none="End of each month (starts on the 1st)"
                value={String(monthDay)}
                onChange={(picked) => { setMonthDay(Number(picked)) }}
                choices={MONTH_DAYS}
                hint="Shorter months reset after their last day."
                off={off}
              />
              <div className="notice-rule" data-setting="save-work">
                <Switch label="Tell the agent to save its work" isSelected={remind} onChange={setRemind} off={off}>Tell the agent to save its work{remind ? ' at' : ''}</Switch>
                {remind && <><Field label="Reminder percentage" hideLabel inputMode="numeric" width={65} value={saveWork} onChange={setSaveWork} off={off} />% of a spending limit</>}
              </div>
              {badReminder && <Refused what="Enter a whole number from 1 to 100 for the reminder percentage.">{''}</Refused>}
            </div>

            {selectedCompany?.hosts && (
              <div className="key-section">
                <h3>Host privacy</h3>
                <Choices
                  label="Which hosts may answer"
                  hideLabel
                  look="steps"
                  value={whichHosts}
                  onChange={setWhichHosts}
                  off={off}
                  choices={(['no_training', 'public_projects', 'any', 'keep_nothing'] as const).map((id) => ({
                    id,
                    name: hostChoiceInfo[id].name,
                    note: hostChoiceInfo[id].note,
                  }))}
                />
                <div>
                  <Button
                    look="quiet"
                    size="small"
                    onPress={() => { setMoreHostsOpen((was) => !was) }}
                  >
                    {moreHostsOpen ? 'Hide host options' : 'More host options…'}
                  </Button>
                </div>
                {moreHostsOpen && (
                  <div className="key-service-box">
                    <Field
                      label="Allowed host IDs (optional)"
                      look="medium"
                      placeholder="host-a, host-b"
                      hint="Enter the provider’s host IDs, separated by commas. Leave blank to allow any matching host."
                      value={onlyHosts}
                      onChange={setOnlyHosts}
                      off={whileAway(off)}
                    />
                    <Field
                      label="Preferred host IDs (optional)"
                      look="medium"
                      placeholder="host-a, host-b"
                      hint="Enter the provider’s host IDs, separated by commas."
                      value={orderHosts}
                      onChange={setOrderHosts}
                      off={whileAway(off)}
                    />
                    <Switch
                      label="Allow fallback to another matching host if the first cannot answer"
                      isSelected={allowFallbacks}
                      onChange={setAllowFallbacks}
                      off={off}
                    />
                  </div>
                )}
              </div>
            )}

            <div className="key-limit-head">
              <span>When busy, retry for</span>
              <Segments
                label="When busy, retry for"
                value={retryId}
                onChange={setRetryId}
                off={off}
                choices={RETRY_CHOICES}
              />
            </div>

            <div className="key-note-box" role="note">
              <Icon name="key" size={17} />
              <div>
                <p>
                  {isCustom
                    ? 'Requests to this service may cost real money depending on your provider.'
                    : <>Chats using this key cost real money at <strong><Words>{companyLabel}</Words></strong>.</>}
                </p>
                {mode === 'add' && activeNeedsKey && (
                  <p className="keys-muted">
                    This page never asks for your API key. Enter it in your Mac’s password window next.
                  </p>
                )}
              </div>
            </div>

            <Refused what={mode === 'add' ? 'Key couldn’t be saved.' : 'Changes couldn’t be saved.'}>{refused}</Refused>
          </>
        )}
      </form>
    </Dialog>
  )
}
