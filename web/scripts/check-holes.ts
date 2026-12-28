// Prints what holes.ts finds, for `npm run holes`. It looks at web/, or at the folder that it
// is given. Exit codes: 0 all is well, 1 it isn't.
import { join } from 'node:path'
import { look } from './holes.ts'

const today = new Date().toISOString().slice(0, 10)
const { problems, notes } = look(process.argv[2] ?? join(import.meta.dirname, '..'), today)
for (const line of [...notes, ...problems]) console.error(line)
if (problems.length > 0) process.exitCode = 1
