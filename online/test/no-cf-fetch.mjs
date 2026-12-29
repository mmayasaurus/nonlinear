import { existsSync } from "node:fs";
import { resolve } from "node:path";

const onlineDir = resolve(import.meta.dirname, "..");
const cfPaths = [
  resolve(onlineDir, "node_modules", ".mf", "cf.json"),
  resolve(onlineDir, ".wrangler", "cache", "cf.json"),
];

export function setup() {
  if ((process.env.CLOUDFLARE_CF_FETCH_ENABLED ?? "").toLowerCase() !== "false") {
    throw new Error(
      "CLOUDFLARE_CF_FETCH_ENABLED must be set to false so tests never contact Cloudflare.",
    );
  }
  return () => {
    for (const file of cfPaths) {
      if (existsSync(file)) {
        throw new Error(`Found ${file} after test run; a request to Cloudflare may have been made.`);
      }
    }
  };
}
