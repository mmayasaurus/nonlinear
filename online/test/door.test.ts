import { SELF, env, reset, runInDurableObject } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import headersRaw from "../public/_headers?raw";
import redirectsRaw from "../public/_redirects?raw";
import assetsIgnoreRaw from "../public/.assetsignore?raw";
import worker from "../src/worker";
import wranglerRaw from "../wrangler.jsonc?raw";
import workerSrc from "../src/worker.ts?raw";
import boxesSrc from "../src/boxes.ts?raw";
import {
  HOME_HASH,
  HOME_KEY,
  bearer,
  hex64,
  mainStub,
  makeFrame,
  makeHead,
  measureRows,
  packBundle,
  sha256Hex,
  trackedStream,
  unpackBundle,
} from "./helpers";

const URL_BASE = "http://carrier.test";

const EXPECTED_APP_HEADERS: Record<string, string> = {
  "content-security-policy":
    "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; " +
    "style-src 'self' 'sha256-38RhXrc7EdReTKsOm23ZPOCUgniTUUcjky8QOOrQx6o='; " +
    "img-src 'self' blob: data:; media-src blob:; font-src 'self'; connect-src 'self'; " +
    "worker-src 'self'; manifest-src 'self'; frame-src 'none'; base-uri 'none'; " +
    "form-action 'none'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-robots-tag": "noindex",
  "permissions-policy": "camera=(self), microphone=(), geolocation=()",
};

async function openBox(
  place: string,
  doors: Array<{ hash: string; may: "take" | "put" | "both" }>,
  opts: { until?: number | null; app_at?: string | null } = {},
) {
  return SELF.fetch(`${URL_BASE}/v1/place/${place}`, {
    method: "PUT",
    headers: { ...bearer(HOME_KEY), "content-type": "application/json" },
    body: JSON.stringify({
      kind: "box",
      doors,
      until: opts.until ?? null,
      app_at: opts.app_at ?? null,
    }),
  });
}

async function snapshot(res: Response) {
  const headers = [...res.headers.entries()]
    .map(([k, v]) => [k.toLowerCase(), v] as const)
    .filter(([k]) => k !== "date" && !k.startsWith("cf-"))
    .sort(([a], [b]) => a.localeCompare(b));
  const body = new Uint8Array(await res.arrayBuffer());
  return { status: res.status, headers, body };
}

beforeEach(async () => {
  await reset();
});

describe("door: auth, 404 shape, CORS, about, headers and hygiene", () => {
  it("a_stranger_learns_nothing", async () => {
    const one = hex64(1);
    const other = hex64(2);
    const nowhere = hex64(3);
    const key1 = hex64(0x11);
    const key2 = hex64(0x12);
    const stranger = hex64(0x99);

    expect((await openBox(one, [{ hash: await sha256Hex(key1), may: "both" }])).status).toBe(204);
    expect((await openBox(other, [{ hash: await sha256Hex(key2), may: "both" }])).status).toBe(204);

    // Put a step so we can prove no frame is read on stranger refusals.
    const step = makeFrame(makeHead(one, "to_phone", 1, 1));
    const putStep = await SELF.fetch(`${URL_BASE}/v1/exchange`, {
      method: "POST",
      headers: bearer(HOME_KEY),
      body: packBundle({}, [step]),
    });
    expect(putStep.status).toBe(200);

    const mail = makeFrame(makeHead(one, "to_mac", 0, 1));
    const keys = [
      undefined,
      `Bearer ${stranger}`,
      `Bearer ${key2}`,
      "Bearer short",
      `Basic ${key1}`,
    ];
    const cases: Array<[string, string, Uint8Array | undefined]> = [
      ["GET", `/v1/place/${one}/after/0/0`, undefined],
      ["GET", `/v1/place/${nowhere}/after/0/0`, undefined],
      ["GET", `/v1/place/${one}/after/+5/0`, undefined],
      ["GET", `/v1/place/${one}/after/00/07`, undefined],
      ["GET", `/v1/place/${one}/after/0/9007199254740992`, undefined],
      ["GET", `/v1/place/bad/after/0/0`, undefined],
      ["POST", `/v1/place/${one}`, mail],
      ["POST", `/v1/place/${nowhere}`, mail],
      ["PUT", `/v1/place/${one}`, new TextEncoder().encode("{}")],
      ["DELETE", `/v1/place/${one}`, undefined],
      ["PATCH", `/v1/place/${one}`, undefined],
      ["OPTIONS", `/v1/place/${one}`, undefined],
      ["POST", "/v1/exchange", packBundle({})],
      ["GET", "/v1/about", undefined],
      ["GET", "/v1/nothing", undefined],
    ];

    const first = await snapshot(await SELF.fetch(`${URL_BASE}/v1/nothing`));
    expect(first.status).toBe(404);
    expect(first.body.length).toBe(0);
    expect(Object.fromEntries(first.headers)).toEqual({
      "cache-control": "no-store",
      nonlinear: "1",
    });

    const { rows } = await measureRows(async () => {
      for (const [method, path, body] of cases) {
        for (const auth of keys) {
          if (auth === `Bearer ${key2}` && path === "/v1/about") continue;
          const headers: Record<string, string> = {};
          if (auth) headers.authorization = auth;
          const init: RequestInit = { method, headers };
          if (body && method !== "GET" && method !== "HEAD") init.body = body;
          const res = await SELF.fetch(`${URL_BASE}${path}`, init);
          expect(await snapshot(res), `${method} ${path} ${auth ?? "none"}`).toEqual(first);
        }
      }
    });
    expect(rows.read).toBe(0);
    expect(rows.written).toBe(0);
  });

  it("a_stranger_costs_no_row", async () => {
    const place = hex64(1);
    const doorKey = hex64(0x11);
    const strangerKey = hex64(0x99);
    expect((await openBox(place, [{ hash: await sha256Hex(doorKey), may: "both" }])).status).toBe(204);

    const beforeRes = await SELF.fetch(`${URL_BASE}/v1/exchange`, {
      method: "POST",
      headers: bearer(HOME_KEY),
      body: packBundle({}),
    });
    const before = unpackBundle<{ strangers: number }>(
      new Uint8Array(await beforeRes.arrayBuffer()),
    ).first.strangers;

    const { rows } = await measureRows(async () => {
      const checks = [
        SELF.fetch(`${URL_BASE}/v1/place/${place}/after/0/0`, { headers: bearer(strangerKey) }),
        SELF.fetch(`${URL_BASE}/v1/place/${place}`, {
          method: "POST",
          headers: bearer(strangerKey),
          body: makeFrame(makeHead(place, "to_mac", 0, 1)),
        }),
        SELF.fetch(`${URL_BASE}/v1/place/${hex64(999)}/after/0/0`, { headers: bearer(doorKey) }),
        SELF.fetch(`${URL_BASE}/v1/about`, { headers: bearer(strangerKey) }),
        SELF.fetch(`${URL_BASE}/v1/place/${place}/after/0/0`),
        SELF.fetch(`${URL_BASE}/v1/exchange`, {
          method: "POST",
          headers: bearer(strangerKey),
          body: packBundle({}),
        }),
      ];
      for (const p of checks) {
        const res = await p;
        expect(res.status).toBe(404);
      }
    });

    expect(rows.read).toBe(0);
    expect(rows.written).toBe(0);

    const afterRes = await SELF.fetch(`${URL_BASE}/v1/exchange`, {
      method: "POST",
      headers: bearer(HOME_KEY),
      body: packBundle({}),
    });
    const after = unpackBundle<{ strangers: number }>(
      new Uint8Array(await afterRes.arrayBuffer()),
    ).first.strangers;
    expect(after - before).toBeGreaterThanOrEqual(4);
  });

  it("a_phone_cant_use_the_macs_addresses", async () => {
    const place = hex64(1);
    const phoneKey = hex64(0x21);
    expect((await openBox(place, [{ hash: await sha256Hex(phoneKey), may: "both" }])).status).toBe(204);

    for (const [method, path, body] of [
      ["PUT", `/v1/place/${hex64(2)}`, JSON.stringify({ kind: "box", doors: [] })],
      ["PUT", `/v1/place/${place}`, JSON.stringify({ kind: "box", doors: [] })],
      ["DELETE", `/v1/place/${place}`, undefined],
      ["POST", "/v1/exchange", packBundle({})],
    ] as const) {
      const init: RequestInit = { method, headers: bearer(phoneKey) };
      if (body !== undefined) init.body = body;
      const res = await SELF.fetch(`${URL_BASE}${path}`, init);
      expect(res.status, `${method} ${path}`).toBe(404);
    }

    // And the Mac's key cannot use a door unless listed in doors.
    const macTake = await SELF.fetch(`${URL_BASE}/v1/place/${place}/after/0/0`, {
      headers: bearer(HOME_KEY),
    });
    expect(macTake.status).toBe(404);
  });

  it("a_door_that_may_take_cant_put_and_the_other_way_round", async () => {
    const pTake = hex64(1);
    const pPut = hex64(2);
    const kTake = hex64(0x31);
    const kPut = hex64(0x32);
    expect((await openBox(pTake, [{ hash: await sha256Hex(kTake), may: "take" }])).status).toBe(204);
    expect((await openBox(pPut, [{ hash: await sha256Hex(kPut), may: "put" }])).status).toBe(204);

    const badPut = await SELF.fetch(`${URL_BASE}/v1/place/${pTake}`, {
      method: "POST",
      headers: bearer(kTake),
      body: makeFrame(makeHead(pTake, "to_mac", 0, 1)),
    });
    expect(badPut.status).toBe(404);

    const badTake = await SELF.fetch(`${URL_BASE}/v1/place/${pPut}/after/0/0`, {
      headers: bearer(kPut),
    });
    expect(badTake.status).toBe(404);

    const okTake = await SELF.fetch(`${URL_BASE}/v1/place/${pTake}/after/0/0`, {
      headers: bearer(kTake),
    });
    expect(okTake.status).toBe(200);
    expect(
      (
        await SELF.fetch(`${URL_BASE}/v1/place/${pPut}`, {
          method: "POST",
          headers: bearer(kPut),
          body: makeFrame(makeHead(pPut, "to_mac", 0, 1)),
        })
      ).status,
    ).toBe(200);
  });

  it("a_page_from_app_at_gets_through_and_any_other_origin_gets_404", async () => {
    const app = "https://app.example";
    const place = hex64(1);
    const phoneKey = hex64(0x41);
    const phoneHash = await sha256Hex(phoneKey);
    expect((await openBox(place, [{ hash: phoneHash, may: "both" }])).status).toBe(204);

    // Invalid app_at refused with 400.
    for (const bad of ["*", "null", "https://", "https://app.example/", "https://a@b", "app.example"]) {
      const r = await openBox(place, [{ hash: phoneHash, may: "both" }], { app_at: bad });
      expect(r.status, bad).toBe(400);
    }

    // No app_at yet: Origin refused.
    expect(
      (
        await SELF.fetch(`${URL_BASE}/v1/place/${place}/after/0/0`, {
          headers: { ...bearer(phoneKey), origin: app },
        })
      ).status,
    ).toBe(404);

    expect((await openBox(place, [{ hash: phoneHash, may: "both" }], { app_at: app })).status).toBe(204);

    // Preflight for GET and POST.
    for (const [path, reqMethod] of [
      [`/v1/place/${place}/after/0/0`, "GET"],
      [`/v1/place/${place}`, "POST"],
    ] as const) {
      const pre = await SELF.fetch(`${URL_BASE}${path}`, {
        method: "OPTIONS",
        headers: { origin: app, "access-control-request-method": reqMethod },
      });
      expect(pre.status).toBe(204);
      expect(pre.headers.get("access-control-allow-origin")).toBe(app);
      expect(pre.headers.get("access-control-allow-methods")).toBe("GET, POST");
      expect(pre.headers.get("access-control-allow-headers")).toBe("Authorization, Content-Type");
      expect(pre.headers.get("access-control-allow-credentials")).toBeNull();
      expect(pre.headers.get("nonlinear")).toBe("1");
      expect(pre.headers.get("cache-control")).toBe("no-store");
    }

    // Preflight for DELETE refused.
    expect(
      (
        await SELF.fetch(`${URL_BASE}/v1/place/${place}`, {
          method: "OPTIONS",
          headers: { origin: app, "access-control-request-method": "DELETE" },
        })
      ).status,
    ).toBe(404);

    // Door GET, POST, and 400 from app_at all carry CORS headers.
    const got = await SELF.fetch(`${URL_BASE}/v1/place/${place}/after/0/0`, {
      headers: { ...bearer(phoneKey), origin: app },
    });
    expect(got.status).toBe(200);
    expect(got.headers.get("access-control-allow-origin")).toBe(app);
    expect(got.headers.get("access-control-expose-headers")).toBe("nonlinear");

    const bad = await SELF.fetch(`${URL_BASE}/v1/place/${place}`, {
      method: "POST",
      headers: { ...bearer(phoneKey), origin: app },
      body: "not a frame",
    });
    expect(bad.status).toBe(400);
    expect(bad.headers.get("access-control-allow-origin")).toBe(app);

    // Same-origin (own host) allowed on door without ACAO.
    const own = await SELF.fetch(`${URL_BASE}/v1/place/${place}/after/0/0`, {
      headers: { ...bearer(phoneKey), origin: URL_BASE, host: "carrier.test" },
    });
    expect(own.status).toBe(200);
    expect(own.headers.get("access-control-allow-origin")).toBeNull();

    // Any other origin or any origin on home calls gets 404.
    const badOrigins = [
      "https://app.example.net",
      "http://app.example",
      "https://APP.example",
      "null",
      "*",
    ];
    for (const badOrigin of badOrigins) {
      expect(
        (
          await SELF.fetch(`${URL_BASE}/v1/place/${place}/after/0/0`, {
            headers: { ...bearer(phoneKey), origin: badOrigin },
          })
        ).status,
      ).toBe(404);
    }
    for (const [method, path] of [
      ["GET", "/v1/about"],
      ["POST", "/v1/exchange"],
      ["DELETE", `/v1/place/${place}`],
    ] as const) {
      expect(
        (
          await SELF.fetch(`${URL_BASE}${path}`, {
            method,
            headers: { ...bearer(HOME_KEY), origin: app },
          })
        ).status,
      ).toBe(404);
    }
  });

  it("about_reports_box_app_wait_limits_and_home_only_counts", async () => {
    const place = hex64(1);
    const doorKey = hex64(0x51);
    expect((await openBox(place, [{ hash: await sha256Hex(doorKey), may: "both" }])).status).toBe(204);

    // Door call + door about count toward place's requests_today.
    const doorCall = await SELF.fetch(`${URL_BASE}/v1/place/${place}/after/0/0`, {
      headers: bearer(doorKey),
    });
    expect(doorCall.status).toBe(200);
    const doorAboutRes = await SELF.fetch(`${URL_BASE}/v1/about`, { headers: bearer(doorKey) });
    expect(doorAboutRes.status).toBe(200);
    const doorAbout = (await doorAboutRes.json()) as Record<string, unknown>;
    expect(doorAbout.requests_today).toBeUndefined();

    const homeAboutRes = await SELF.fetch(`${URL_BASE}/v1/about`, { headers: bearer(HOME_KEY) });
    expect(homeAboutRes.status).toBe(200);
    expect(homeAboutRes.headers.get("nonlinear")).toBe("1");
    expect(homeAboutRes.headers.get("cache-control")).toBe("no-store");
    const about = (await homeAboutRes.json()) as {
      speaks: number[];
      program: string;
      parts: string[];
      requests_today?: Record<string, number>;
      limits: {
        piece: number;
        frames: number;
        waiting: number;
        places: number;
        lines: null;
        stored: number;
        allowance: Array<{ of: string; most: number; used: number | null; ends_at: number }>;
      };
    };
    expect(about.speaks).toEqual([1]);
    expect(about.parts).toEqual(["box", "app", "wait"]);
    expect(about.parts).not.toContain("log");
    expect(about.parts).not.toContain("line");
    expect(about.parts).not.toContain("room");
    expect(about.requests_today?.[place]).toBe(2);
    expect(about.limits.piece).toBe(614_400);
    expect(about.limits.frames).toBe(4096);
    expect(about.limits.waiting).toBe(6_291_456);
    expect(about.limits.places).toBe(1000);
    expect(about.limits.lines).toBeNull();
    expect(about.limits.stored).toBeGreaterThanOrEqual(64 * 1024 * 1024);
    expect(about.limits.allowance.map((a) => [a.of, a.most])).toEqual([
      ["requests", 100_000],
      ["rows", 100_000],
    ]);
  });

  it("logs_rooms_and_lines_are_refused_and_their_fields_passed_over", async () => {
    const place = hex64(1);
    const key = hex64(0x61);
    const hash = await sha256Hex(key);
    const put = (kind: string, door: object) =>
      SELF.fetch(`${URL_BASE}/v1/place/${place}`, {
        method: "PUT",
        headers: bearer(HOME_KEY),
        body: JSON.stringify({ kind, doors: [{ hash, may: "both", ...door }] }),
      });
    for (const kind of ["log", "room"]) {
      const refused = await put(kind, {});
      expect(refused.status, kind).toBe(400);
      expect(await refused.json(), kind).toEqual({ why: "This carrier has only boxes." });
    }

    // What a home may say to a carrier with logs and rooms does no harm to a box.
    const more = { most: 5, person: hex64(9), first: { series: 1, n: 2 } };
    expect((await put("box", more)).status).toBe(204);
    const step = makeFrame(makeHead(place, "to_phone", 1, 1));
    const exchanged = await SELF.fetch(`${URL_BASE}/v1/exchange`, {
      method: "POST",
      headers: bearer(HOME_KEY),
      body: packBundle({ live: { per_second: 20, per_day: null } }, [step]),
    });
    expect(exchanged.status).toBe(200);
    const down = unpackBundle(new Uint8Array(await exchanged.arrayBuffer()));
    expect(down.first.not_taken).toEqual([]);
    const after = await SELF.fetch(`${URL_BASE}/v1/place/${place}/after/0/0`, {
      headers: bearer(key),
    });
    expect(after.status).toBe(200);
    expect(unpackBundle(new Uint8Array(await after.arrayBuffer())).frames).toEqual([step]);

    // The address of a line gives the 404 that everybody gets, to somebody with a key too.
    const nowhere = await snapshot(await SELF.fetch(`${URL_BASE}/v1/nothing`));
    for (const headers of [{}, bearer(key), bearer(HOME_KEY)]) {
      const line = await SELF.fetch(`${URL_BASE}/v1/line`, {
        headers: { ...headers, upgrade: "websocket" },
      });
      expect(line.webSocket ?? null).toBeNull();
      expect(await snapshot(line)).toEqual(nowhere);
    }
    expect(nowhere.status).toBe(404);
  });

  it("a_wrong_call_at_a_file_gets_the_404_that_everybody_gets", async () => {
    const nowhere = await snapshot(await SELF.fetch(`${URL_BASE}/v1/nothing`));
    // It stands for Cloudflare's part, which says yes to everything here. The kit has real files.
    const asked: string[] = [];
    const files = {
      fetch: async (request: Request) => {
        asked.push(`${request.method} ${new URL(request.url).pathname}`);
        return new URL(request.url).pathname === "/moved"
          ? new Response(null, { status: 307, headers: { location: "/" } })
          : new Response("file");
      },
    } as unknown as Fetcher;
    const call = (method: string, path: string) =>
      worker.fetch(new Request(`${URL_BASE}${path}`, { method }) as never, {
        ...env,
        ASSETS: files,
      });
    for (const [method, path] of [
      ["POST", "/"],
      ["PUT", "/logo.svg"],
      ["DELETE", "/"],
      ["OPTIONS", "/"],
      ["GET", "/logo%2Esvg"],
      ["GET", "/assets//index-a1.js"],
      ["GET", "/.hidden"],
      ["GET", "/a/.b/c"],
    ] as const) {
      expect(await snapshot(await call(method, path)), `${method} ${path}`).toEqual(nowhere);
    }
    expect(asked).toEqual([]);
    expect(await snapshot(await call("GET", "/moved"))).toEqual(nowhere);
    for (const [method, path] of [
      ["GET", "/"],
      ["HEAD", "/logo.svg"],
      ["GET", "/logo.svg?v=1"],
    ] as const) {
      expect((await call(method, path)).status, `${method} ${path}`).toBe(200);
    }
  });

  it("headers_of_the_apps_files_match_carry_1_and_policy", () => {
    const lines = headersRaw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith("#"));
    expect(lines[0]).toBe("/*");
    const parsed: Record<string, string> = {};
    for (const line of lines.slice(1)) {
      const idx = line.indexOf(":");
      expect(idx).toBeGreaterThan(0);
      parsed[line.slice(0, idx).trim().toLowerCase()] = line.slice(idx + 1).trim();
    }
    expect(parsed).toEqual(EXPECTED_APP_HEADERS);
    expect(redirectsRaw.trim()).toBe("/ /index.html 200");
    expect(assetsIgnoreRaw.trim()).toBe(".*");
  });

  it("wrangler_config_disables_logs_previews_metrics_and_requires_mac_door", () => {
    const cfg = JSON.parse(wranglerRaw) as {
      observability: { enabled: boolean };
      preview_urls: boolean;
      send_metrics: boolean;
      dependencies_instrumentation: { enabled: boolean };
      secrets: { required: string[] };
      assets: {
        run_worker_first: boolean;
        binding: string;
        html_handling: string;
        not_found_handling: string;
      };
      migrations: Array<{ new_sqlite_classes: string[] }>;
    };
    expect(cfg.observability.enabled).toBe(false);
    expect(cfg.preview_urls).toBe(false);
    expect(cfg.send_metrics).toBe(false);
    expect(cfg.dependencies_instrumentation.enabled).toBe(false);
    expect(cfg.secrets.required).toEqual(["MAC_DOOR"]);
    expect(cfg.assets.run_worker_first).toBe(true);
    expect(cfg.assets.binding).toBe("ASSETS");
    expect(cfg.assets.html_handling).toBe("none");
    expect(cfg.assets.not_found_handling).toBe("none");
    expect(cfg.migrations[0]?.new_sqlite_classes).toEqual(["Boxes"]);
  });

  it("nothing_in_src_calls_another_address_or_uses_console", () => {
    const all = workerSrc + "\n" + boxesSrc;
    expect(all).not.toMatch(/\bconsole\b/);
    // No global fetch(...), only method declarations (`async fetch(`) or binding `.fetch(`.
    const withoutDecl = all.replace(/\basync\s+fetch\s*\(/g, "");
    expect(withoutDecl).not.toMatch(/(?<![.\w])fetch\s*\(/);
    expect(withoutDecl).not.toMatch(/\bnew\s+WebSocket\b/);
    // Allow only the plain-English example in the app_at refusal message, never any real address.
    const withoutExample = all.replaceAll("https://app.example", "");
    expect(withoutExample).not.toMatch(/https?:\/\/[a-z0-9]/i);
    // Only runtime builtins and local modules may be imported by deployed source.
    const imports = [...all.matchAll(/\bfrom\s+["']([^"']+)["']/g)].map((m) => m[1] ?? "");
    for (const spec of imports) {
      expect(spec === "cloudflare:workers" || spec.startsWith("./"), spec).toBe(true);
    }
  });

  it("a_strangers_forged_internal_headers_are_ignored", async () => {
    const place = hex64(1);
    const doorKey = hex64(0x61);
    const doorHash = await sha256Hex(doorKey);
    const strangerKey = hex64(0x99);
    expect((await openBox(place, [{ hash: doorHash, may: "both" }])).status).toBe(204);
    expect(
      (await SELF.fetch(`${URL_BASE}/v1/place/${place}/after/0/0`, { headers: bearer(doorKey) })).status,
    ).toBe(200);

    // Stranger forging x-nl-home: 1 and x-nl-hash cannot read home's /v1/about.
    const forgedAbout = await SELF.fetch(`${URL_BASE}/v1/about`, {
      headers: { ...bearer(strangerKey), "x-nl-home": "1", "x-nl-hash": HOME_HASH },
    });
    expect(forgedAbout.status).toBe(404);

    // Door key forging x-nl-home: 1 does not receive requests_today.
    const doorForgedAbout = await SELF.fetch(`${URL_BASE}/v1/about`, {
      headers: { ...bearer(doorKey), "x-nl-home": "1" },
    });
    expect(doorForgedAbout.status).toBe(200);
    const doorAboutBody = (await doorForgedAbout.json()) as Record<string, unknown>;
    expect(doorAboutBody.requests_today).toBeUndefined();

    // Stranger forging x-nl-hash for a real door cannot read the place or exchange.
    const forgedDoor = await SELF.fetch(`${URL_BASE}/v1/place/${place}/after/0/0`, {
      headers: { ...bearer(strangerKey), "x-nl-hash": doorHash, "x-nl-home": "1" },
    });
    expect(forgedDoor.status).toBe(404);

    const forgedExchange = await SELF.fetch(`${URL_BASE}/v1/exchange`, {
      method: "POST",
      headers: { ...bearer(strangerKey), "x-nl-hash": HOME_HASH, "x-nl-home": "1" },
      body: packBundle({}),
    });
    expect(forgedExchange.status).toBe(404);
  });

  it("refusals_drain_the_request_body_up_to_patience", async () => {
    const place = hex64(1);
    const doorKey = hex64(0x71);
    const strangerKey = hex64(0x99);
    expect((await openBox(place, [{ hash: await sha256Hex(doorKey), may: "both" }])).status).toBe(204);

    const size = 65_536;
    type DrainCase = {
      label: string;
      path: string;
      headers: Record<string, string>;
      bytes: number;
      status: number;
    };
    const cases: DrainCase[] = [
      { label: "worker 404 bad path", path: "/v1/nothing", headers: {}, bytes: size, status: 404 },
      {
        label: "worker 404 wrong home key",
        path: "/v1/exchange",
        headers: bearer(strangerKey),
        bytes: size,
        status: 404,
      },
      {
        label: "do 404 stranger at door",
        path: `/v1/place/${place}`,
        headers: bearer(strangerKey),
        bytes: size,
        status: 404,
      },
      {
        label: "do 413 oversized mail",
        path: `/v1/place/${place}`,
        headers: bearer(doorKey),
        bytes: 614_401,
        status: 413,
      },
    ];
    for (const c of cases) {
      const tracked = trackedStream(c.bytes);
      const res = await SELF.fetch(`${URL_BASE}${c.path}`, {
        method: "POST",
        headers: c.headers,
        body: tracked.stream,
        duplex: "half",
      } as RequestInit);
      expect(res.status, c.label).toBe(c.status);
      await res.arrayBuffer();
      expect(tracked.bytesRead(), c.label).toBe(c.bytes);
      expect(tracked.isFinished(), c.label).toBe(true);
    }

    // 429 on used-up day drains the body too.
    const t0 = 1_800_000_000_000;
    const end = (Math.floor(t0 / 86_400_000) + 1) * 86_400_000;
    await runInDurableObject(mainStub(), (obj) => {
      obj.now = () => t0;
      (obj as unknown as { dayEnd: number; dayReqs: number }).dayEnd = end;
      (obj as unknown as { dayEnd: number; dayReqs: number }).dayReqs = 100_000;
    });
    const tracked429 = trackedStream(size);
    const res429 = await SELF.fetch(`${URL_BASE}/v1/place/${place}`, {
      method: "POST",
      headers: bearer(doorKey),
      body: tracked429.stream,
      duplex: "half",
    } as RequestInit);
    expect(res429.status).toBe(429);
    await res429.arrayBuffer();
    expect(tracked429.bytesRead()).toBe(size);
    expect(tracked429.isFinished()).toBe(true);
  });
});
