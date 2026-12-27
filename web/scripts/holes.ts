// Looks for known holes in the packages of package-lock.json, for `npm run holes`. npm asks
// its registry, and gets only the names and versions of the packages told for that.
// `npm audit` itself can let nothing through by name (docs.npmjs.com, npm audit), so a hole
// that nobody has mended yet would stop all work. Here one can be let through for a while, in
// known-holes.json. deny.toml does the same for the packages of Rust.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/** One that is let through until the end of a day. */
interface Known {
  id: string
  reason: string
  until: string
}
interface Advisory {
  name: string
  title: string
  url: string
  severity: string
  range: string
}
export interface Found {
  /** What has to be done. */
  problems: string[]
  /** What is only good to know. */
  notes: string[]
}

/** `today` is a day such as 2027-01-31. */
export function look(folder: string, today: string): Found {
  const known = letThrough(join(folder, 'known-holes.json'))
  if (!known) {
    return {
      problems: [
        'known-holes.json has to be a list. Each hole in it needs its "id", such as GHSA-aaaa-bbbb-cccc, ' +
          'a "reason", and the day "until" which it is let through, such as 2027-01-31.',
      ],
      notes: [],
    }
  }
  // It fails if there is a hole, too. What it says tells the two apart. And whoever has set npm
  // to ask nobody would hear that all is well.
  const asked = spawnSync('npm', ['audit', '--package-lock-only', '--json', '--audit', '--no-offline'], {
    cwd: folder,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  const advisories = read(asked.stdout)
  if (!advisories) {
    return {
      problems: [
        'npm couldn’t say whether there are known holes, so nobody knows. That is no hole by itself. Try again. ' +
          `It said:\n${(asked.error?.message ?? asked.stderr).trim()}`,
      ],
      notes: [],
    }
  }
  return judge(advisories, known, today)
}

/** The holes that a file lets through. Nothing if it is no such list, or isn't there. */
function letThrough(file: string): Known[] | null {
  try {
    const known: unknown = JSON.parse(readFileSync(file, 'utf8'))
    return Array.isArray(known) && known.every(isKnown) ? known : null
  } catch {
    return null
  }
}

/** What to say about the holes by their numbers. */
function judge(advisories: Map<string, Advisory>, known: Known[], today: string): Found {
  const found: Found = { problems: [], notes: [] }
  for (const [id, { name, title, url, severity, range }] of advisories) {
    const letThrough = known.find((one) => one.id === id)
    const what = `${name} (${range}) has a known hole, ${id}, ${severity}: ${title}. ${url}`
    if (!letThrough) {
      found.problems.push(
        `${what}\nTake a version without it. If there is none yet and it can't hurt us, let it through in ` +
          'known-holes.json, with the reason and a day.',
      )
    } else if (letThrough.until < today) {
      found.problems.push(
        `${what}\nIt was let through until ${letThrough.until}: ${letThrough.reason}\nLook whether it is mended ` +
          'by now.',
      )
    } else {
      found.notes.push(`Let through until ${letThrough.until}: ${what}\nWhy: ${letThrough.reason}`)
    }
  }
  for (const { id } of known.filter((one) => !advisories.has(one.id))) {
    found.notes.push(`${id} is in known-holes.json, and no package has it any more. Take it out there.`)
  }
  return found
}

/** Every hole by its number, out of what `npm audit --json` prints. Nothing if it is no such
    answer: if npm couldn't ask, it prints an error as JSON too. */
function read(printed: string | null): Map<string, Advisory> | null {
  let answer: unknown
  try {
    answer = JSON.parse(printed ?? '')
  } catch {
    return null
  }
  const { auditReportVersion, vulnerabilities } = (answer ?? {}) as Record<string, unknown>
  if (auditReportVersion !== 2 || typeof vulnerabilities !== 'object' || !vulnerabilities) return null
  const holes = new Map<string, Advisory>()
  for (const { via } of Object.values(vulnerabilities as Record<string, { via: (string | Advisory)[] }>)) {
    for (const one of via) {
      // A name alone means that it comes from that package, which stands there itself.
      if (typeof one === 'string') continue
      holes.set(one.url.split('/').at(-1) ?? one.url, one)
    }
  }
  return holes
}

function isKnown(one: unknown): one is Known {
  const { id, reason, until } = (one ?? {}) as Record<string, unknown>
  const says = (text: unknown) => typeof text === 'string' && text.trim() !== ''
  return says(id) && says(reason) && typeof until === 'string' && isDay(until)
}

/** Whether there is such a day: 2027-02-30 would be another one, or none. */
function isDay(text: string): boolean {
  const day = new Date(`${text}T00:00:00Z`)
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === text
}
