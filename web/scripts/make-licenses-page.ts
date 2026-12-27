// Writes the page "Licenses" of the Mac app. See licenses-page.ts, and scripts/build-app.sh for
// what it is given.
import { writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { make } from './licenses-page.ts'

const [to, rust, ships, ...about] = process.argv.slice(2)
if (to === undefined || rust === undefined || ships === undefined || about.length === 0) {
  console.error('Start scripts/build-app.sh instead. It knows what this needs.')
  process.exit(2)
}
const top = resolve(import.meta.dirname, '../..')
const { page, problems } = make({
  about,
  ships,
  rust,
  kept: join(top, 'crates/app/licenses'),
  web: join(top, 'web'),
  ours: join(top, 'LICENSE'),
})
if (problems.length > 0) {
  for (const problem of problems) console.error(problem)
  process.exit(1)
}
writeFileSync(to, page)
