// Checks the license of every package in package-lock.json against licenses.json.
// What ships inside the app has to be on the list. What only helps to build or to
// test has to be on it too, or be named there with its license and the reason.
// Run `npm ci` and `npm run build` first. Exit codes: 0 all is well, 1 it isn't.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import satisfies from 'spdx-satisfies'

interface Rules {
  ships: string[]
  tools: { names: string[]; license: string; reason: string }[]
}
interface Manifest {
  name?: string
  version?: string
  license?: unknown
  licenses?: unknown
}
interface Lock {
  packages: Record<string, Manifest & { dev?: boolean }>
}

/** What is wrong, one sentence for each. Nothing if all is well. */
export function check(folder: string): string[] {
  const read = (name: string): unknown => JSON.parse(readFileSync(join(folder, name), 'utf8'))
  const { ships, tools } = read('licenses.json') as Rules
  const lock = read('package-lock.json') as Lock
  const built = 'dist/.vite/licenses.json'
  if (!existsSync(join(folder, built))) {
    return ['The page isn\'t built yet. Run `npm run build`, then try again.']
  }
  const page = read(built) as Manifest[]

  const problems: string[] = []
  const shipped = new Set<string>()
  const needed = new Set<string>()

  for (const [path, entry] of Object.entries(lock.packages)) {
    if (path === '') continue // our own page
    const name = entry.name ?? path.replace(/^.*node_modules\//, '')
    const which = `${name}@${entry.version ?? '?'}`
    if (!entry.dev) shipped.add(which)

    // The lock file leaves out what is written the old way, and nothing checks what it
    // says. So the package itself is asked too, unless it is for another kind of computer.
    const manifest = join(path, 'package.json')
    const isHere = existsSync(join(folder, manifest))
    const said = new Set([...named(entry), ...(isHere ? named(read(manifest) as Manifest) : [])])
    if (said.size === 0) {
      const next = isHere ? 'Use another package, or ask the owner.' : 'Run `npm ci`, then try again.'
      problems.push(`${which} doesn't say what its license is. ${next}`)
      continue
    }
    if ([...said].every((license) => isOn(ships, license))) continue

    const says = [...said].join(' and ')
    if (!entry.dev) {
      problems.push(
        `${which} ships inside the app, and its license (${says}) isn't on the list. ` +
          'Use another package, or ask the owner.',
      )
    } else if (tools.some((tool) => tool.names.includes(name) && tool.license === says)) {
      needed.add(`${name} ${says}`)
    } else {
      problems.push(
        `${which} only helps to build or to test, but its license (${says}) isn't on the list. ` +
          'Name it under "tools" in licenses.json, with its license and the reason.',
      )
    }
  }

  for (const { names, license, reason } of tools) {
    if (reason.trim() === '') {
      problems.push(
        `licenses.json gives no reason for ${names.join(', ')}. Write down what it is for.`,
      )
    }
    for (const name of names) {
      if (needed.has(`${name} ${license}`)) continue
      problems.push(
        `licenses.json names ${name} as a tool with the license ${license}, ` +
          'and there is no such tool. Take the name off the list.',
      )
    }
  }

  for (const { name = '?', version = '?' } of page) {
    if (shipped.has(`${name}@${version}`)) continue
    problems.push(
      `${name}@${version} is part of the page, but package.json doesn't have it under ` +
        '"dependencies". Move it there.',
    )
  }
  return problems
}

/** Every license that a package names. The old ways are an object, or a list of them. */
function named({ license, licenses }: Manifest): string[] {
  return [license, licenses]
    .flat()
    .filter((one) => one !== undefined)
    .map((one: unknown) => {
      if (typeof one === 'string') return one
      const type = (one as { type?: unknown } | null)?.type
      return typeof type === 'string' ? type : 'one without a name'
    })
}

function isOn(list: string[], license: string): boolean {
  try {
    return satisfies(license, list)
  } catch {
    return false // not written the way that SPDX says
  }
}

if (import.meta.main) {
  const problems = check(join(import.meta.dirname, '..'))
  for (const problem of problems) console.error(problem)
  if (problems.length > 0) process.exitCode = 1
}
