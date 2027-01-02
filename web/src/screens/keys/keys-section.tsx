import { useRef } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { StatusMark } from '../../icons/marks.tsx'
import { offToWrite } from '../../parts/away.ts'
import { Button, IconButton } from '../../parts/button.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuRule } from '../../parts/menu.tsx'
import { Refused } from '../../parts/refused.tsx'
import { SettingsLine } from '../../parts/settings.tsx'
import type { Company } from '../../wire/Company.ts'
import type { CompanyKeys } from '../../wire/CompanyKeys.ts'
import type { KeyRow } from '../../wire/KeyRow.ts'
import { Goes } from '../goes.tsx'
import { AccountNotices } from '../crew/account-notices.tsx'
import { HeardAt } from '../crew/heard.tsx'
import {
  companyNameOf,
  keyDescription,
  formatLimit,
  formatMoney,
  keyNeedsSecret,
  keyStateWords,
  limitPercent,
  serviceFormNames,
} from './money.ts'
import { KeyLink, limitNote } from './key-dialogs.tsx'
import './keys.css'

export interface KeysSectionProps {
  data: CompanyKeys | undefined
  isLoading?: boolean
  problem?: string | undefined
  off?: string | undefined
  /** Row ID currently waiting for an inline action (like entering/confirming a key). */
  pendingKeyId?: number | null | undefined
  /** Feedback from an inline key action (e.g. cancelled or refused native dialog). */
  inlineNote?: { keyId: number; text: string; isError?: boolean } | undefined
  onAdd: () => void
  onEdit: (row: KeyRow) => void
  onReplace: (row: KeyRow) => void
  onModels: (row: KeyRow) => void
  onRemove: (row: KeyRow) => void
  onEnterKey: (row: KeyRow) => void
  onConfirmNoKey: (row: KeyRow) => void
  onAllLimit: () => void
}

/** The "API keys" section rendered directly below plans on the AI accounts page. */
export function KeysSection({
  data,
  isLoading = false,
  problem,
  off,
  pendingKeyId = null,
  inlineNote,
  onAdd,
  onEdit,
  onReplace,
  onModels,
  onRemove,
  onEnterKey,
  onConfirmNoKey,
  onAllLimit,
}: KeysSectionProps) {
  const list = useNextLine()
  const active = (data?.keys ?? []).filter(({ state }) => state !== 'removed')
  const removed = (data?.keys ?? []).filter(({ state }) => state === 'removed')
  const hasPaused = active.some(({ state }) => state === 'paused')
  const hasSpending = (data?.spent ?? 0) > 0 || (data?.held ?? 0) > 0 || (data?.unknown ?? 0) > 0
  const showSummary = data !== undefined && (active.length > 0 || removed.length > 0 || data.month !== 'no' || hasSpending)
  const addOff = data === undefined ? problem ?? 'Loading API keys…' : offToWrite(off)

  return (
    <section className="keys-section" aria-labelledby="api-keys-heading" aria-busy={isLoading || undefined}>
      <div className="keys-head">
        <div>
          <h2 id="api-keys-heading">API keys and spending</h2>
          <p>
            API keys stay in your Mac’s Keychain and never appear on this page. Chats using a key cost real money at that company.
          </p>
        </div>
        {active.length > 0 && (
          <Button compactIcon data-setting="api-keys" icon="plus" onPress={onAdd} off={addOff}>
            Add a key…
          </Button>
        )}
      </div>

      <Refused what="API keys couldn’t be loaded.">{problem}</Refused>

      {data === undefined && problem === undefined && (
        <div className="keys-none" role="status">
          <Icon name="key" size={20} />
          <div>
            <strong>Loading API keys…</strong>
            <p>Checking saved keys and spending totals.</p>
          </div>
        </div>
      )}
      {data !== undefined && (
        <>
          {hasPaused && (
            <div className="keys-banner" role="alert">
              <Icon name="pause" size={19} />
              <div>
                <h3>Some API keys are paused after restoring from a backup</h3>
                <p>
                  Nonlinear’s totals exclude spending since that backup. Check each company’s billing page before turning a key back on.
                </p>
              </div>
            </div>
          )}

          {showSummary && (
            <AllKeysSummary data={data} activeCount={active.length} off={off} onChangeLimit={onAllLimit} />
          )}

          {active.length === 0 ? (
            <div className="keys-none">
              <Icon name="key" size={20} />
              <div>
                <strong>No API keys yet</strong>
                <p>Add a key to chat with models from a supported company or compatible service. You can set spending limits or choose No limit.</p>
              </div>
              <Button data-setting="api-keys" onPress={onAdd} off={addOff}>Add a key…</Button>
            </div>
          ) : (
            <ul ref={list} className="settings-list" aria-label="API keys">
              {active.map((row) => (
                <KeyRowLine
                  key={row.id}
                  row={row}
                  companies={data.companies}
                  off={off}
                  isPending={pendingKeyId === row.id}
                  note={inlineNote?.keyId === row.id ? inlineNote : undefined}
                  onEdit={() => { onEdit(row) }}
                  onReplace={() => { onReplace(row) }}
                  onModels={() => { onModels(row) }}
                  onRemove={() => { onRemove(row) }}
                  onEnterKey={() => { onEnterKey(row) }}
                  onConfirmNoKey={() => { onConfirmNoKey(row) }}
                />
              ))}
            </ul>
          )}

          {removed.length > 0 && (
            <div className="keys-removed">
              <h3>Removed keys (kept for spending history)</h3>
              <ul className="settings-list" aria-label="Removed API keys">
                {removed.map((row) => (
                  <RemovedKeyLine key={row.id} row={row} companies={data.companies} />
                ))}
              </ul>
            </div>
          )}

          {showSummary && (
            <p className="keys-foot">
              Spending totals are estimates from model prices and company reports, not your official bill.
            </p>
          )}
        </>
      )}
    </section>
  )
}

function AllKeysSummary({
  data,
  activeCount,
  off,
  onChangeLimit,
}: {
  data: CompanyKeys
  activeCount: number
  off: string | undefined
  onChangeLimit: () => void
}) {
  const pct = limitPercent(data.spent + data.held, data.month)
  const warn = pct !== null && pct >= 90
  const keysLabel = activeCount === 1 ? '1 active key' : `${String(activeCount)} active keys`

  return (
    <div className="keys-all">
      <div className="keys-all-top">
        <div>
          <div className="keys-all-figures">
            <strong className={warn ? 'keys-spend-warn' : undefined}>{formatMoney(data.spent)}</strong>
            <span>
              {data.month === 'no' ? 'spent this month · No all-keys limit' : `of ${formatLimit(data.month)} all-keys monthly limit`}
            </span>
            <span>· {keysLabel}</span>
            {data.held > 0 && <span>· {formatMoney(data.held)} reserved for requests in progress</span>}
            {data.unknown > 0 && (
              <span className="keys-unpriced">
                · {data.unknown} unpriced {data.unknown === 1 ? 'request' : 'requests'}
              </span>
            )}
          </div>
          <p className="keys-all-note">
            Shared calendar-month limit across all keys. {limitNote}
          </p>
        </div>
        <Button size="snug" onPress={onChangeLimit} off={off}>
          {data.month === 'no' ? 'Set a limit for all keys…' : 'Change limit…'}
        </Button>
      </div>
      {pct !== null && (
        <span className="keys-bar" role="img" aria-label={`${String(pct)} percent of all-keys monthly limit used`} data-warn={warn || undefined}>
          <span style={{ width: `${String(pct)}%` }} />
        </span>
      )}
    </div>
  )
}

interface KeyRowLineProps {
  row: KeyRow
  companies: readonly Company[]
  off: string | undefined
  isPending: boolean
  note: { text: string; isError?: boolean } | undefined
  onEdit: () => void
  onReplace: () => void
  onModels: () => void
  onRemove: () => void
  onEnterKey: () => void
  onConfirmNoKey: () => void
}

function KeyRowLine({
  row,
  companies,
  off,
  isPending,
  note,
  onEdit,
  onReplace,
  onModels,
  onRemove,
  onEnterKey,
  onConfirmNoKey,
}: KeyRowLineProps) {
  const company = companyNameOf(row.settings.company, companies)
  const needsKey = keyNeedsSecret(row)
  const { words: stateText, tone } = keyStateWords(row.state, needsKey)
  const { day, month, month_day: monthDay } = row.settings.limits
  const monthPct = limitPercent(row.spent + row.held, month)
  const monthWarn = monthPct !== null && monthPct >= 90
  const dayPct = limitPercent(row.today, day)
  const dayWarn = dayPct !== null && dayPct >= 90

  const mark =
    row.state === 'saved' ? (
      <StatusMark kind="done" silent />
    ) : row.state === 'paused' ? (
      <Icon name="pause" size={19} color="prog" />
    ) : (
      <Icon name="key" size={19} color="prog" />
    )

  const menu = useRef<HTMLButtonElement>(null)
  const primaryAction =
    row.state === 'waiting' ? (
      needsKey ? (
        <Button look="primary" size="snug" isPending={isPending} off={off} onPress={onEnterKey}>
          Enter key…
        </Button>
      ) : (
        <Button look="primary" size="snug" isPending={isPending} off={off} onPress={onConfirmNoKey}>
          Confirm
        </Button>
      )
    ) : row.state === 'paused' ? (
      needsKey ? (
        <Button size="snug" isPending={isPending} off={off} onPress={onEnterKey}>
          Re-enter key…
        </Button>
      ) : (
        <Button size="snug" isPending={isPending} off={off} onPress={onConfirmNoKey}>
          Use again
        </Button>
      )
    ) : null

  return (
    <SettingsLine
      id={`key-${String(row.id)}`}
      name={row.settings.name}
      mark={mark}
      beside={<span className="keys-company"><Words>{keyDescription(row, companies)}</Words></span>}
      state={stateText}
      tone={tone}
      action={
        <div className="keys-row-actions">
          {primaryAction && <Goes to={menu}>{primaryAction}</Goes>}
          <Menu
            label={row.settings.name}
            width={220}
            button={<IconButton ref={menu} icon="more" label={`More about ${row.settings.name}`} size={32} iconSize={18} />}
          >
            <MenuItem icon="write" off={off} onAction={onEdit}>Edit…</MenuItem>
            {needsKey && <MenuItem icon="key" off={off} onAction={onReplace}>Replace the key…</MenuItem>}
            <MenuItem icon="list" off={off} onAction={onModels}>Models…</MenuItem>
            <MenuRule />
            <MenuItem icon="trash" off={off} onAction={onRemove}>Remove…</MenuItem>
          </Menu>
        </div>
      }
    >
      {row.settings.service && (
        <p className="keys-address">
          <Words>{row.settings.service.address}</Words> · {serviceFormNames[row.settings.service.form]}
        </p>
      )}

      <AccountNotices api={row} />
      <div className="keys-meta">
        <div className="keys-spend-line">
          <KeyLink row={row} companies={companies} billing />
          {row.state === 'paused' && <Button size="snug" look="text" onPress={onEdit} off={off}>Review settings…</Button>}
          {monthPct !== null && (
            <span className="keys-spend-bar">
              <span className="keys-bar" role="img" aria-label={`${String(monthPct)} percent of monthly limit used`} data-warn={monthWarn || undefined}>
                <span style={{ width: `${String(monthPct)}%` }} />
              </span>
            </span>
          )}
          <span className={monthWarn ? 'keys-spend-warn' : undefined}>
            <strong>{formatMoney(row.spent)}</strong>
            {month === 'no' ? ' this month' : ` of ${formatLimit(month)} this month`}
          </span>
          <span className={dayWarn ? 'keys-spend-warn' : 'keys-muted'}>
            · {formatMoney(row.today)}
            {day === 'no' ? ' today' : ` of ${formatLimit(day)} today`}
          </span>
          {row.held > 0 && <span className="keys-muted">· {formatMoney(row.held)} reserved for requests in progress</span>}
          {row.unknown > 0 && (
            <span className="keys-unpriced">
              · {row.unknown} unpriced {row.unknown === 1 ? 'request' : 'requests'}
            </span>
          )}
        </div>

        <p className="keys-muted">
          Limits: {formatLimit(day)} / day · {formatLimit(month)} / month ({monthDay === 31 ? 'calendar month' : `resets after day ${String(monthDay)}`})
        </p>

        {row.left_there !== null && (
          <p className="keys-muted">
            <strong>{formatMoney(row.left_there[0])}</strong> left at <Words>{company}</Words> · checked <HeardAt at={row.left_there[1]} />
          </p>
        )}

        {note && (
          <p className={note.isError ? 'keys-spend-warn' : 'keys-muted'} role={note.isError ? 'alert' : 'status'}>
            <Words>{note.text}</Words>
          </p>
        )}
      </div>
    </SettingsLine>
  )
}

function RemovedKeyLine({ row, companies }: { row: KeyRow; companies: readonly Company[] }) {
  return (
    <SettingsLine
      id={`key-${String(row.id)}`}
      name={row.settings.name}
      mark={<Icon name="key" size={18} color="mut" />}
      beside={<span className="keys-company"><Words>{keyDescription(row, companies)}</Words></span>}
      state="Removed"
    >
      <div className="keys-meta">
        <p className="keys-muted">
          {formatMoney(row.spent)} this month · {formatMoney(row.today)} today
          {row.unknown > 0 && ` · ${String(row.unknown)} unpriced ${row.unknown === 1 ? 'request' : 'requests'}`}
        </p>
      </div>
    </SettingsLine>
  )
}
