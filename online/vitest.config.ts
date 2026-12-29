import { defineConfig } from "vitest/config";
import { cloudflareTest } from "@cloudflare/vitest-plugin";

// SHA-256 of the test home key ("a".repeat(64)) used across online/test/.
export const TEST_HOME_KEY = "a".repeat(64);
export const TEST_HOME_HASH =
  "ffe054fe7ae0cb6dc65c3af9b61d5209f439851db43d0ba5997337df154668eb";

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        bindings: {
          MAC_DOOR: TEST_HOME_HASH,
        },
      },
    }),
  ],
  test: {
    include: ["test/**/*.test.ts"],
    // The usual 5 seconds are too few when the computer is busy. No test waits this long by itself.
    testTimeout: 60_000,
    hookTimeout: 60_000,
    globalSetup: ["./test/no-cf-fetch.mjs"],
  },
});
