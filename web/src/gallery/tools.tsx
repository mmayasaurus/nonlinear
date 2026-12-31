import { useState } from 'react'
import { Answers, ToolsPage } from '../screens/tools/tools.tsx'
import type { SeenOn } from '../wire/SeenOn.ts'
import type { ToolInventory } from '../wire/ToolInventory.ts'
import { accounts, members } from './crew-samples.ts'

const first: SeenOn = {
  account: 0, name: 'Notes', state: 'on', at: { program: { file: 'notes-list' } }, from: null,
  plugin: null, in_folder: false, has_secret: true, version: null,
}
const second: SeenOn = { ...first, account: 2, at: { program: { file: 'read-notes' } }, has_secret: false }

export function ToolsInSettings({ isEmpty = false }: { isEmpty?: boolean }) {
  const [tab, setTab] = useState<'tools' | 'skills'>('tools')
  const [at, setAt] = useState(() => Date.now())
  const [same, setSame] = useState<boolean | null>(null)
  const inventory: ToolInventory = {
    at,
    accounts: accounts.map(({ label, program }) => ({
      label, program, unknown: [],
      agents: members.flatMap(({ crew }) => crew.account === label ? [crew.name] : []),
    })),
    questions: [{ first, second, pair: { one: 'a', other: 'b', same } }],
    rows: [
      { id: 'a', name: first.name, kind: 'tool', on: same ? [first, second] : [first], missing: same ? [1, 3, 4] : [1, 2, 3, 4] },
      { id: 'c', name: 'Proofread', kind: 'skill', on: [{ ...second, name: 'Proofread', at: 'folder' }], missing: [0, 1, 3, 4] },
    ],
  }
  if (!same) inventory.rows.push({ id: 'b', name: second.name, kind: 'tool', on: [second], missing: [0, 1, 3, 4] })
  return (
    <ToolsPage
      inventory={isEmpty ? { at, accounts: [], rows: [], questions: [] } : inventory} accountsHref="/crew/accounts" tab={tab} onTab={setTab} off={undefined} problem={undefined}
      checking={false} onCheck={() => { setAt(Date.now()) }}
      answers={({ pair }) => <Answers pair={pair} refused={undefined} saving={false} off={undefined} onAnswer={setSame} />}
    />
  )
}
