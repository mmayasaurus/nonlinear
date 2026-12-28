// Runs random courses and says which rules broke.
//
//   node scripts/random/run.ts                         seeds 1 to 200, 120 steps each
//   node scripts/random/run.ts --seeds 1-5000 --steps 200
//   node scripts/random/run.ts --seed 4711 --trace     one course, each step said
//   node scripts/random/run.ts --seed 4711 --small     makes that course as small as it gets, and says it
//   node scripts/random/run.ts --no-closes --no-backups --no-new-keys --plain-then
//   node scripts/random/run.ts --always-new-key        as in the app: a window never finds a server again that was started anew
//   node scripts/random/run.ts --thrown-away           windows go without being asked, as when a page crashes
//   node scripts/random/run.ts --places                cards are dragged too
//   node scripts/random/run.ts --rule lost             only this rule counts
//   node scripts/random/run.ts --tally                 says how often a window took a server that was started anew for other data
//
// Run it in web/. It needs nothing but Node 22.18.

import './clock.ts'
import { run, tapeOf, usual, type Broken, type How, type Tally, type Tape } from './course.ts'

const given = process.argv.slice(2)
const flag = (name: string) => given.includes(`--${name}`)
const value = (name: string) => {
  const at = given.indexOf(`--${name}`)
  return at === -1 ? undefined : given[at + 1]
}

const how: How = {
  ...usual,
  closes: !flag('no-closes'),
  thrownAway: flag('thrown-away'),
  backups: !flag('no-backups'),
  newKeys: !flag('no-new-keys'),
  plainThen: flag('plain-then'),
  alwaysNewKey: flag('always-new-key'),
  places: flag('places'),
  trace: flag('trace'),
}
const steps = Number(value('steps') ?? 120)
const only = value('rule')
const one = value('seed')
const [from = 1, to = 200] = (one ?? value('seeds') ?? '1-200').split('-').map(Number)
const last = one === undefined ? to : from

const counts = (broken: Broken[]) => broken.filter(({ rule }) => only === undefined || rule === only)

async function smaller(tape: Tape, rule: string): Promise<Tape> {
  const quiet = { ...how, trace: false }
  const still = async (other: Tape) => (await run(other, quiet)).some((found) => found.rule === rule)
  let now = tape
  // First from the end, then piece by piece, smaller pieces each time.
  for (let size = Math.ceil(now.length / 2); size >= 1; size = Math.floor(size / 2)) {
    for (let at = now.length - size; at >= 0; at -= size) {
      const other = [...now.slice(0, Math.max(0, at)), ...now.slice(at + size)]
      if (other.length < now.length && (await still(other))) now = other
    }
  }
  return now
}

const given_tape = value('tape')
if (given_tape !== undefined) {
  for (const { rule, what } of await run(JSON.parse(given_tape) as Tape, { ...how, trace: true })) console.log(`  ${rule}: ${what}`)
  process.exit(0)
}
const found = new Map<string, number[]>()
const tally: Tally = { met: 0, held: 0, forNothing: 0 }
for (let seed = from; seed <= last; seed++) {
  const tape = tapeOf(seed, steps)
  const broken = counts(await run(tape, how, tally))
  for (const rule of new Set(broken.map((one) => one.rule))) found.set(rule, [...(found.get(rule) ?? []), seed])
  if (broken.length === 0) continue
  console.log(`seed ${String(seed)}, ${String(steps)} steps:`)
  for (const { rule, what } of broken) console.log(`  ${rule}: ${what}`)
  if (flag('small')) {
    const [first] = broken
    if (!first) continue
    const small = await smaller(tape, first.rule)
    console.log(`\nThe smallest course that still breaks "${first.rule}" has ${String(small.length)} steps:`)
    for (const { rule, what } of await run(small, { ...how, trace: true })) console.log(`  ${rule}: ${what}`)
    console.log(JSON.stringify(small.map((r) => r.map((n) => Number(n.toFixed(4))))))
  }
}
console.log(`\n${String(last - from + 1)} courses of ${String(steps)} steps.`)
if (flag('tally')) {
  console.log(
    `${String(tally.met)} times a window with something on its way lived through a start of the server. ` +
      `${String(tally.held)} times a window said that Nonlinear has other data, ${String(tally.forNothing)} of them for nothing.`,
  )
}
if (found.size === 0) console.log('No rule broke.')
for (const [rule, seeds] of found) console.log(`${rule}: ${String(seeds.length)} courses, the first ones: ${seeds.slice(0, 12).join(', ')}`)
process.exit(found.size === 0 ? 0 : 1)
