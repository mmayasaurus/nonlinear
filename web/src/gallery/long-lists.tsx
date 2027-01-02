import { useRef, useState } from 'react'
import { Button } from '../parts/button.tsx'
import { LongList } from '../parts/long-list.tsx'
import { Menu, MenuItem, MenuSection } from '../parts/menu.tsx'
import { Picker } from '../parts/picker.tsx'
import { cycleChoices, TickSections } from '../screens/issues/choices.tsx'
import { TrashQuestion } from '../screens/issues/trash-question.tsx'
import { usualLook, useLook } from '../theme/look.ts'
import { known, many } from './made-up.ts'

const rows = Array.from({ length: 500 }, (_, i) => i + 1)
/** A plan for years: cycles 1 to 5 are over. */
const team = known.teams.map((one) => ({ ...one, cycle_choices: Array.from({ length: 1250 }, (_, i): [number, number, boolean] => [i + 2001, i + 1, i < 5]) }))[0]
const cycles = cycleChoices(team)
const issues = many(12).map((row) => ({ ...row, claim: null }))

export function LongLists() {
  useLook({ ...usualLook, mode: 'light' })
  const [chosen, setChosen] = useState<number[]>([])
  const [size, setSize] = useState(5)
  const [cycle, setCycle] = useState<number | null>(null)
  const [ticked, setTicked] = useState<readonly string[]>([])
  const [asking, setAsking] = useState(false)
  const anchor = useRef<HTMLButtonElement>(null)
  const close = () => { setAsking(false) }
  return (
    <main className="gallery" tabIndex={-1}>
      <h1>Gallery of long lists</h1>
      {[5, 13, 500].map((count) => {
        const length = count === 5 ? size : count
        const label = `${String(length)} lines`
        return (
          <section key={count} aria-label={label}>
            <h2>{label}</h2>
            <LongList label={label} rows={rows.slice(0, length)} keep={(id) => id === 500}>
              {(shown) => <ul>{shown.map((id) => (
                <li key={id} data-key={id}>
                  Line {id}{id === 500 && ' needs an answer'}
                  {count === 5 && id === 5 && <Button onPress={() => { setSize((n) => n + 1) }}>Add a line</Button>}
                </li>
              ))}</ul>}
            </LongList>
          </section>
        )
      })}
      <Menu label="Choices" button={<Button>Choose from 13</Button>}>
        <MenuSection title="Available" several value={chosen} onChange={setChosen}>
          {rows.slice(0, 13).map((id) => <MenuItem key={id} id={id} note={id === 13 ? 'Last one' : undefined}>Choice {id}</MenuItem>)}
        </MenuSection>
      </Menu>
      <Picker label="Cycle" none="No cycle yet" choices={cycles} value={cycle} onChange={setCycle} />
      <Menu label="Cycles to show" button={<Button>Cycles to show</Button>} search="Find a cycle">
        <TickSections label="Cycle" choices={cycles.map((one) => ({ ...one, id: String(one.id), values: [one.id], icon: 'cycle' }))} value={ticked}
          onChange={(id, isOn) => { setTicked((now) => isOn ? [...now, id] : now.filter((one) => one !== id)) }} />
      </Menu>
      <Button ref={anchor} onPress={() => { setAsking(true) }}>Review 12 issues</Button>
      <TrashQuestion rows={issues} known={known} anchor={anchor} returnTo={() => anchor.current} isOpen={asking} onYes={close} onClose={close} />
    </main>
  )
}
