// Checks that no source or test line in online/ is longer than 110 characters.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const MAX_LENGTH = 110;
const root = resolve(import.meta.dirname, "..");
const targets = [
  resolve(root, "vitest.config.ts"),
  ...listFiles(resolve(root, "src")),
  ...listFiles(resolve(root, "test")),
  ...listFiles(resolve(root, "no-sharp")),
];

function listFiles(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...listFiles(full));
    } else if (/\.(ts|js|mjs)$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files.sort();
}

let violations = 0;
for (const file of targets) {
  const lines = readFileSync(file, "utf8").split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].length > MAX_LENGTH) {
      console.error(`${relative(root, file)}:${i + 1} (${lines[i].length} > ${MAX_LENGTH})`);
      violations++;
    }
  }
}

if (violations > 0) {
  process.exitCode = 1;
}
