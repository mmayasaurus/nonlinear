import type { ChatPage } from '../wire/ChatPage.ts'
import type { Company } from '../wire/Company.ts'
import type { CompanyKeys } from '../wire/CompanyKeys.ts'
import type { KeyModel } from '../wire/KeyModel.ts'
import type { KeyModels } from '../wire/KeyModels.ts'
import type { KeyRow } from '../wire/KeyRow.ts'
import type { ModelView } from '../wire/ModelView.ts'
import type { KeyModelPrices } from '../screens/keys/chat-keys.ts'
import { priceLookupKey } from '../screens/keys/chat-keys.ts'

// Made-up data for the API keys gallery. Uses no real company or person names.

const MINUTE = 60_000
const now = Date.now()
const ago = (minutes: number) => now - minutes * MINUTE

export const sampleCompanies: readonly Company[] = [
  { id: 'co-a', name: 'Company A', hosts: false, custom: false, lists_models: true, keys_url: null },
  { id: 'co-b', name: 'Company B', hosts: false, custom: false, lists_models: true, keys_url: null },
  { id: 'openrouter', name: 'Router Service', hosts: true, custom: false, lists_models: true, keys_url: null },
  { id: 'custom', name: 'Another service', hosts: false, custom: true, lists_models: false, keys_url: null },
]

export const sampleKeyRows: readonly KeyRow[] = [
  {
    id: 1,
    ends_in: '1234',
    settings: {
      name: 'Work key',
      company: 'co-a',
      limits: { day: { cents: 2500 }, month: { cents: 20_000 }, month_day: 14 },
      retry_seconds: 60,
      service: null,
      hosts: null,
    },
    state: 'saved',
    models_at: ago(5),
    changed_at: ago(120),
    today: 6_200_000,
    spent: 31_400_000,
    held: 0,
    unknown: 0,
    today_unknown: 0, day_ends: ago(-1440), month_ends: ago(-43200),
    left_there: null,
  },
  {
    id: 2,
    ends_in: '5678',
    settings: {
      name: 'Fast key',
      company: 'co-b',
      limits: { day: 'no', month: { cents: 5_000 }, month_day: 31 },
      retry_seconds: 60,
      service: null,
      hosts: null,
    },
    state: 'saved',
    models_at: null,
    changed_at: ago(60),
    today: 2_300_000,
    spent: 46_200_000,
    held: 500_000,
    unknown: 0,
    today_unknown: 0, day_ends: ago(-1440), month_ends: ago(-43200),
    left_there: null,
  },
  {
    id: 3,
    settings: {
      name: 'Router personal',
      company: 'openrouter',
      limits: { day: 'no', month: 'no', month_day: 31 },
      retry_seconds: 60,
      service: null,
      hosts: { which: 'no_training', only: [], order: [], allow_fallbacks: true },
    },
    state: 'saved',
    models_at: ago(5),
    changed_at: ago(30),
    today: 4_100_000,
    spent: 12_400_000,
    held: 0,
    unknown: 3,
    today_unknown: 0, day_ends: ago(-1440), month_ends: ago(-43200),
    left_there: [34_800_000, ago(4)],
  },
  {
    id: 4,
    settings: {
      name: 'Local endpoint',
      company: 'custom',
      limits: { day: 'no', month: 'no', month_day: 31 },
      retry_seconds: 0,
      service: {
        address: 'http://127.0.0.1:9000/v1',
        form: 'chat',
        needs_key: false,
        price: { input: 500_000, output: 2_000_000 },
      },
      hosts: null,
    },
    state: 'waiting',
    models_at: null,
    changed_at: ago(15),
    today: 0,
    spent: 0,
    held: 0,
    unknown: 0,
    today_unknown: 0, day_ends: ago(-1440), month_ends: ago(-43200),
    left_there: null,
  },
  {
    id: 5,
    settings: {
      name: 'Old test key',
      company: 'co-a',
      limits: { day: { cents: 500 }, month: { cents: 2_000 }, month_day: 31 },
      retry_seconds: 60,
      service: null,
      hosts: null,
    },
    state: 'removed',
    models_at: null,
    changed_at: ago(400),
    today: 0,
    spent: 8_500_000,
    held: 0,
    unknown: 0,
    today_unknown: 0, day_ends: ago(-1440), month_ends: ago(-43200),
    left_there: null,
  },
]

export const sampleCompanyKeys: CompanyKeys = {
  companies: [...sampleCompanies],
  keys: [...sampleKeyRows],
  month: { cents: 15_000 },
  changed_at: ago(30),
  spent: 98_500_000,
  held: 500_000,
  unknown: 3,
}

export const sampleCompanyKeysEmpty: CompanyKeys = {
  companies: [...sampleCompanies],
  keys: [],
  month: 'no',
  changed_at: ago(30),
  spent: 0,
  held: 0,
  unknown: 0,
}

export const sampleCompanyKeysPaused: CompanyKeys = {
  ...sampleCompanyKeys,
  keys: sampleKeyRows
    .filter((one) => one.state !== 'removed')
    .map((one) => ({ ...one, state: 'paused' as const })),
}

export const sampleModels: KeyModels = {
  as_of: ago(5),
  problem: null,
  models: [
    { name: 'model-a', title: 'Model Alpha', reads: 200_000, pictures: true, tools: true, price: { input: 600_000, output: 2_400_000 }, fees: [], variable_price: false, is_from: false },
    { name: 'model-free', title: 'Model Free', reads: 128_000, pictures: false, tools: true, price: { input: 0, output: 0 }, fees: [], variable_price: false, is_from: false },
    { name: 'model-from', title: 'Model Multi-Host', reads: 1_000_000, pictures: true, tools: true, price: { input: 1_250_000, output: 10_000_000 }, fees: ['image'], variable_price: false, is_from: true },
    { name: 'model-unpriced', title: 'Model Unpriced', reads: 64_000, pictures: null, tools: null, price: null, fees: [], variable_price: false, is_from: false },
    { name: 'model-router', title: 'Auto Router', reads: null, pictures: null, tools: null, price: null, fees: [], variable_price: true, is_from: true },
  ],
}

export const sampleModelsWithError: KeyModels = {
  ...sampleModels,
  problem: 'Couldn’t reach the service. Showing the cached list.',
}

export const sampleModels420: KeyModels = {
  as_of: ago(2),
  problem: null,
  models: Array.from({ length: 420 }, (_, i): KeyModel => ({
    name: `vendor-${String((i % 12) + 1)}/model-${String(i + 1).padStart(3, '0')}`,
    title: `Model ${String(i + 1)}`,
    reads: i % 5 === 0 ? 1_000_000 : 128_000,
    pictures: i % 3 === 0 ? true : i % 3 === 1 ? false : null,
    tools: i % 2 === 0 ? true : null,
    price: i % 10 === 0 ? { input: 0, output: 0 } : i % 7 === 0 ? null : { input: (i + 1) * 10_000, output: (i + 1) * 30_000 },
    fees: [], variable_price: false, is_from: i % 4 === 0,
  })),
}

export const sampleKeyModelViews: readonly ModelView[] = [
  { id: 101, name: 'model-a', place: { key: { id: 1 } }, can: [], usual: {}, note: 'Work key' },
  { id: 102, name: 'model-free', place: { key: { id: 3 } }, can: [], usual: {}, note: 'Router personal' },
  { id: 104, name: 'model-from', place: { key: { id: 3 } }, can: [], usual: {}, note: 'Router personal' },
  { id: 105, name: 'model-router', place: { key: { id: 3 } }, can: [], usual: {}, note: 'Router personal' },
  { id: 103, name: 'model-unpriced', place: { key: { id: 2 } }, can: [], usual: {}, note: 'Fast key' },
]

export const sampleKeyPrices: KeyModelPrices = new Map(
  sampleModels.models.map((model) => [priceLookupKey(model.name === 'model-a' ? 1 : 3, model.name), { ...model, as_of: sampleModels.as_of }]),
)

export const sampleKeyChat: ChatPage = {
  chat: { id: 501, name: 'Release checklist', place: { key: { id: 1 } }, model: 'model-a', used_at: ago(1), state: 'quiet', found: null, has_open_ask: false },
  tuning: {},
  instructions: '',
  more: false,
  limit: null,
  said: [
    { id: 1, by: 'owner', words: 'List three things to check before shipping.', files: [], state: 'whole', model: null, at: ago(2) },
    {
      id: 2,
      by: 'model',
      words: '1. Verify spending limits.\n2. Confirm Keychain storage.\n3. Check that no secret appears in logs.',
      files: [],
      state: 'whole',
      model: 'model-a',
      at: ago(1),
      bill: { key_id: 1, input: 140, output: 42, cost: { reported: 18_500 } },
    },
  ],
}

export const sampleKeyChatAtLimit: ChatPage = {
  ...sampleKeyChat,
  chat: {
    ...sampleKeyChat.chat,
    id: 502,
    place: { key: { id: 2 } },
    state: { waits: { limit: { until: now + 3_600_000 } } },
  },
}

export const sampleKeyChatPaused: ChatPage = {
  ...sampleKeyChat,
  chat: {
    ...sampleKeyChat.chat,
    id: 503,
    place: { key: { id: 1 } },
    state: 'quiet',
  },
}
