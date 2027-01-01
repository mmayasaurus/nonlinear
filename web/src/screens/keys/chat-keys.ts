import { hasWords } from '../../parts/plain.ts'
import type { ChatPlace } from '../../wire/ChatPlace.ts'
import type { CompanyKeys } from '../../wire/CompanyKeys.ts'
import type { KeyRow } from '../../wire/KeyRow.ts'
import type { KeyModel } from '../../wire/KeyModel.ts'
import type { ModelView } from '../../wire/ModelView.ts'
import { companyNameOf, formatModelPrice } from './money.ts'

export type KeyModelPriceInfo = Pick<KeyModel, 'price' | 'is_from' | 'variable_price' | 'fees'> & { as_of: number | null }
/** Keyed by `"<keyId>:<modelName>"`. */
export type KeyModelPrices = ReadonlyMap<string, KeyModelPriceInfo>

export const priceLookupKey = (keyId: number, modelName: string) => `${String(keyId)}:${modelName}`

export function keyRowOf(place: ChatPlace, companyKeys?: CompanyKeys): KeyRow | undefined {
  if (!('key' in place)) return undefined
  return companyKeys?.keys.find((one) => one.id === place.key.id)
}

export function keyLabelOf(place: ChatPlace, keys?: readonly KeyRow[]): string {
  if (!('key' in place)) return ''
  return keys?.find((one) => one.id === place.key.id)?.settings.name ?? 'API key'
}

export interface KeyPickerModel {
  model: ModelView
  keyRow: KeyRow | undefined
  keyName: string
  companyName: string
  price: ReturnType<typeof formatModelPrice>
  listed: boolean
}

export interface KeyPickerBrowse {
  id: string
  row: KeyRow
  companyName: string
}

export interface KeyPickerOff {
  id: string
  row: KeyRow
  companyName: string
  why: 'waiting' | 'paused'
}

export interface KeyPickerSection {
  models: KeyPickerModel[]
  browse: KeyPickerBrowse[]
  off: KeyPickerOff[]
}

export const browseKeyId = (keyId: number) => `browse-key ${String(keyId)}`
export const offKeyId = (keyId: number) => `off-key ${String(keyId)}`

/** Builds the "API keys" picker section: saved key models with prices, browse/type lines, and paused/waiting keys. */
export function keyPickerSection(
  models: readonly ModelView[],
  companyKeys: CompanyKeys | undefined,
  prices: KeyModelPrices | undefined,
  typed: string,
): KeyPickerSection {
  const companies = companyKeys?.companies ?? []
  const rows = companyKeys?.keys ?? []
  const byId = new Map(rows.map((one) => [one.id, one]))

  const savedRows = rows.filter((one) => one.state === 'saved')
  const pickedModels: KeyPickerModel[] = []

  for (const model of models) {
    if (!('key' in model.place)) continue
    const keyId = model.place.key.id
    const row = byId.get(keyId)
    if (row && row.state !== 'saved') continue
    const keyName = row?.settings.name ?? 'API key'
    const companyName = row ? companyNameOf(row.settings.company, companies) : ''
    const searchable = `${model.name} ${keyName} ${companyName} api key`
    if (!hasWords(searchable, typed)) continue

    const cached = prices?.get(priceLookupKey(keyId, model.name))
    const listed = cached && cached.as_of === row?.models_at ? cached : undefined
    const price = row?.settings.service
      ? formatModelPrice(row.settings.service.price)
      : formatModelPrice(listed?.price ?? null, listed?.is_from, listed?.variable_price, listed?.fees)
    pickedModels.push({ model, keyRow: row, keyName, companyName, price, listed: !!listed })
  }

  const browse: KeyPickerBrowse[] = savedRows
    .map((row) => ({
      id: browseKeyId(row.id),
      row,
      companyName: companyNameOf(row.settings.company, companies),
    }))
    .filter(({ row, companyName }) => hasWords(`${row.settings.name} ${companyName} api key model`, typed))

  const off: KeyPickerOff[] = rows
    .filter((row): row is KeyRow & { state: 'waiting' | 'paused' } => row.state === 'waiting' || row.state === 'paused')
    .map((row) => ({
      id: offKeyId(row.id),
      row,
      companyName: companyNameOf(row.settings.company, companies),
      why: row.state,
    }))
    .filter(({ row, companyName }) => hasWords(`${row.settings.name} ${companyName} api key`, typed))

  return { models: pickedModels, browse, off }
}
