import { SELF, evictDurableObject, reset, runInDurableObject } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import {
  HOME_KEY,
  bearer,
  hex64,
  mainStub,
  makeFrame,
  makeFrameOfSize,
  makeHead,
  makeRawFrame,
  measureRows,
  packBundle,
  setClock,
  sha256Hex,
  unpackBundle,
} from "./helpers";

const URL_BASE = "http://carrier.test";
const PIECE = 614_400;
const WAITING = 6_291_456;
const DAY = 86_400_000;

async function openBox(
  place: string,
  doors: Array<{ hash: string; may: "take" | "put" | "both" }>,
  until: number | null = null,
) {
  const res = await SELF.fetch(`${URL_BASE}/v1/place/${place}`, {
    method: "PUT",
    headers: { ...bearer(HOME_KEY), "content-type": "application/json" },
    body: JSON.stringify({ kind: "box", doors, until, app_at: null }),
  });
  return res;
}

async function exchange(
  up: {
    taken?: Array<{ place: string; series: number; n: number }>;
    send_again?: Array<{ place: string; series: number; n: number }>;
  } = {},
  frames: Uint8Array[] = [],
) {
  const res = await SELF.fetch(`${URL_BASE}/v1/exchange`, {
    method: "POST",
    headers: bearer(HOME_KEY),
    body: packBundle(up, frames),
  });
  return res;
}

async function after(
  place: string,
  key: string,
  series = 0,
  n = 0,
  query = "",
) {
  return SELF.fetch(`${URL_BASE}/v1/place/${place}/after/${series}/${n}${query}`, {
    headers: bearer(key),
  });
}

async function putMail(place: string, key: string, frame: Uint8Array) {
  return SELF.fetch(`${URL_BASE}/v1/place/${place}`, {
    method: "POST",
    headers: bearer(key),
    body: frame,
  });
}

beforeEach(async () => {
  await reset();
});

describe("boxes: limits, fresh, opacity, retention, concurrency, wait and rows", () => {
  it("piece_head_and_waiting_limits_refuse_before_writing", async () => {
    const place = hex64(1);
    const other = hex64(2);
    const key = hex64(0x11);
    expect((await openBox(place, [{ hash: await sha256Hex(key), may: "both" }])).status).toBe(204);

    // Exact piece limit succeeds; 1 byte over gets 413 with { most: 614400 } and writes 0 rows.
    const exact = makeFrameOfSize(makeHead(place, "to_mac", 0, 1), PIECE);
    expect(exact.length).toBe(PIECE);
    expect((await putMail(place, key, exact)).status).toBe(200);

    const { result: tooBig, rows: bigRows } = await measureRows(() =>
      putMail(place, key, makeFrameOfSize(makeHead(place, "to_mac", 0, 2), PIECE + 1)),
    );
    expect(tooBig.status).toBe(413);
    expect(await tooBig.json()).toEqual({ most: PIECE });
    expect(bigRows.written).toBe(0);

    // Bad heads get 400 and write 0 rows.
    const goodJson = JSON.stringify(makeHead(place, "to_mac", 0, 7));
    const badFrames = [
      makeFrame(makeHead(other, "to_mac", 0, 1)),
      makeFrame(makeHead(place, "to_phone", 1, 1)),
      makeFrame(makeHead(place, "to_all", 1, 1)),
      makeFrame(makeHead(place, "to_mac", 0, 0)),
      makeFrame(makeHead(place, "to_mac", -1, 1)),
      makeRawFrame(goodJson.replace("[1,1]", "[3,2]")),
      makeRawFrame(goodJson.replace("[1,1]", "[1,65536]")),
      makeRawFrame(goodJson.replace("{", `{"n":4,`)),
      makeRawFrame(goodJson.replace('"n":7', '"n":7.0')),
      makeRawFrame(goodJson.replace(',"fresh":false', "")),
      makeRawFrame(goodJson.replace(',"piece":[1,1]', "")),
      makeRawFrame(goodJson.replace("{", `{${" ".repeat(1000)}`)),
      new Uint8Array([0, 200, 123]),
      new Uint8Array([]),
    ];
    const { rows: badRows } = await measureRows(async () => {
      for (const f of badFrames) {
        const res = await putMail(place, key, f);
        expect(res.status).toBe(400);
      }
    });
    expect(badRows.written).toBe(0);

    // Fill waiting up to 6,291,456 bytes (10 * 614,400 = 6,144,000 <= 6,291,456; 11th overflows).
    // Also store a full to_phone step first to prove steps don't count against waiting.
    const step = makeFrameOfSize(makeHead(place, "to_phone", 1, 1), PIECE);
    expect((await exchange({}, [step])).status).toBe(200);

    for (let n = 2; n <= 10; n++) {
      const res = await putMail(place, key, makeFrameOfSize(makeHead(place, "to_mac", 0, n), PIECE));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ taken: "new" });
    }
    // 11th overflows waiting -> 507 {} and writes 0 rows.
    const { result: fullRes, rows: fullRows } = await measureRows(() =>
      putMail(place, key, makeFrameOfSize(makeHead(place, "to_mac", 0, 11), PIECE)),
    );
    expect(fullRes.status).toBe(507);
    expect(await fullRes.json()).toEqual({});
    expect(fullRows.written).toBe(0);

    // A duplicate mark already in a full box still returns "before".
    const dup = await putMail(place, key, exact);
    expect(dup.status).toBe(200);
    expect(await dup.json()).toEqual({ taken: "before" });

    // Oversized exchange (4 * PIECE + 1) refuses with 413 { most: 4 * PIECE } before taking mail.
    const bigSteps = [2, 3, 4, 5].map((n) => makeFrameOfSize(makeHead(place, "to_phone", 1, n), PIECE));
    bigSteps[3] = new Uint8Array([...bigSteps[3]!, 0]);
    const bigEx = await exchange({ taken: [{ place, series: 0, n: 10 }] }, bigSteps);
    expect(bigEx.status).toBe(413);
    expect(await bigEx.json()).toEqual({ most: 4 * PIECE });

    // Mail 1 is still there because the oversized exchange changed nothing.
    const check = await exchange();
    expect(check.status).toBe(200);
    const { first, frames } = unpackBundle<{ more: boolean }>(new Uint8Array(await check.arrayBuffer()));
    expect(frames.length).toBeGreaterThan(0);
    expect(first.more).toBe(true);
    expect(WAITING).toBe(6_291_456);
  });

  it("fresh_clears_older_frames_only_once_all_pieces_are_there_and_fresh", async () => {
    const place = hex64(1);
    const key = hex64(0x12);
    expect((await openBox(place, [{ hash: await sha256Hex(key), may: "both" }])).status).toBe(204);

    const old1 = makeFrame(makeHead(place, "to_phone", 1, 1));
    const old2 = makeFrame(makeHead(place, "to_phone", 1, 2));
    expect((await exchange({}, [old1, old2])).status).toBe(200);

    // Whole where piece 1 is NOT fresh -> never clears old frames.
    const notFresh1 = makeFrame(makeHead(place, "to_phone", 2, 1, { piece: [1, 2], fresh: false }));
    const fresh2 = makeFrame(makeHead(place, "to_phone", 2, 2, { piece: [2, 2], fresh: true }));
    expect((await exchange({}, [notFresh1, fresh2])).status).toBe(200);
    let got = unpackBundle(new Uint8Array(await (await after(place, key)).arrayBuffer())).frames;
    expect(got).toEqual([old1, old2, notFresh1, fresh2]);

    // Out-of-order 3-piece fresh whole: pieces 3, 1, then 2.
    const w = [1, 2, 3].map((p) =>
      makeFrame(makeHead(place, "to_phone", 3, p, { piece: [p as 1 | 2 | 3, 3], fresh: true })),
    );
    expect((await exchange({}, [w[2]!])).status).toBe(200);
    got = unpackBundle(new Uint8Array(await (await after(place, key)).arrayBuffer())).frames;
    expect(got.length).toBe(5); // still has old frames

    expect((await exchange({}, [w[0]!])).status).toBe(200);
    got = unpackBundle(new Uint8Array(await (await after(place, key)).arrayBuffer())).frames;
    expect(got.length).toBe(6); // still missing piece 2

    expect((await exchange({}, [w[1]!])).status).toBe(200);
    got = unpackBundle(new Uint8Array(await (await after(place, key)).arrayBuffer())).frames;
    expect(got).toEqual(w); // all older frames cleared now!

    // Sending an old frame again is silently ignored.
    const res = await exchange({}, [old1]);
    expect(res.status).toBe(200);
    const { first } = unpackBundle<{ not_taken: unknown[] }>(new Uint8Array(await res.arrayBuffer()));
    expect(first.not_taken).toEqual([]);
    got = unpackBundle(new Uint8Array(await (await after(place, key)).arrayBuffer())).frames;
    expect(got).toEqual(w);

    // Mail marked fresh is passed over (never deletes older mail).
    const m1 = makeFrame(makeHead(place, "to_mac", 0, 1));
    const m2 = makeFrame(makeHead(place, "to_mac", 0, 2, { fresh: true }));
    expect((await putMail(place, key, m1)).status).toBe(200);
    expect((await putMail(place, key, m2)).status).toBe(200);
    const mail = unpackBundle(new Uint8Array(await (await exchange()).arrayBuffer())).frames;
    expect(mail).toEqual([m1, m2]);
  });

  it("nothing_stored_or_answered_tells_an_answer_from_a_file_or_cancelled", async () => {
    const p1 = hex64(1);
    const p2 = hex64(2);
    const k1 = hex64(0x21);
    const k2 = hex64(0x22);
    expect((await openBox(p1, [{ hash: await sha256Hex(k1), may: "both" }])).status).toBe(204);
    expect((await openBox(p2, [{ hash: await sha256Hex(k2), may: "both" }])).status).toBe(204);

    // Extra head fields are kept byte-for-byte.
    const extraHead = JSON.stringify(makeHead(p1, "to_mac", 0, 1)).replace("{", '{"extra":"kept",');
    const odd = makeRawFrame(extraHead, new Uint8Array([0, 255, 13, 10]));
    expect((await putMail(p1, k1, odd)).status).toBe(200);
    const exOdd = unpackBundle(new Uint8Array(await (await exchange()).arrayBuffer())).frames;
    expect(exOdd).toEqual([odd]);

    // Same size, completely different sealed payloads (0x00 vs 0xff).
    const s1 = makeFrame(makeHead(p1, "to_phone", 1, 1), 4096, 0x00);
    const s2 = makeFrame(makeHead(p2, "to_phone", 1, 1), 4096, 0xff);
    expect((await exchange({}, [s1, s2])).status).toBe(200);

    const r1 = await after(p1, k1);
    const r2 = await after(p2, k2);
    const b1 = unpackBundle<{ now: number; home_at: number | null; more: boolean }>(
      new Uint8Array(await r1.arrayBuffer()),
    );
    const b2 = unpackBundle<{ now: number; home_at: number | null; more: boolean }>(
      new Uint8Array(await r2.arrayBuffer()),
    );
    expect(b1.first.more).toBe(b2.first.more);
    expect(b1.frames[0]).toEqual(s1);
    expect(b2.frames[0]).toEqual(s2);

    // Inspect SQLite schema: no kind/type column in frames or boxes.
    const cols = await runInDurableObject(mainStub(), (_obj, state) => {
      const f = state.storage.sql
        .exec<{ name: string }>("PRAGMA table_info(frames)")
        .toArray()
        .map((r) => r.name);
      const b = state.storage.sql
        .exec<{ name: string }>("PRAGMA table_info(boxes)")
        .toArray()
        .map((r) => r.name);
      return { f, b };
    });
    expect(cols.f).toEqual(["place", "way", "series", "n", "fresh", "bytes", "at"]);
    expect(cols.b).toEqual([
      "place",
      "doors",
      "until",
      "closed",
      "app_at",
      "taken_series",
      "taken_n",
      "fresh_series",
      "fresh_n",
    ]);
  });

  it("mail_stays_until_taken_or_send_again_also_for_a_year", async () => {
    const t0 = 1_800_000_000_000;
    await setClock(t0);
    const place = hex64(1);
    const key = hex64(0x31);
    expect((await openBox(place, [{ hash: await sha256Hex(key), may: "both" }])).status).toBe(204);

    const m1 = makeFrame(makeHead(place, "to_mac", 0, 1));
    const m2 = makeFrame(makeHead(place, "to_mac", 0, 2));
    expect((await putMail(place, key, m1)).status).toBe(200);
    expect((await putMail(place, key, m2)).status).toBe(200);

    // Advance 366 days: both mail frames are still there.
    await setClock(t0 + 366 * DAY);
    let got = unpackBundle(new Uint8Array(await (await exchange()).arrayBuffer())).frames;
    expect(got).toEqual([m1, m2]);

    // send_again releases only m2 without advancing taken.
    got = unpackBundle(
      new Uint8Array(
        await (await exchange({ send_again: [{ place, series: 0, n: 2 }] })).arrayBuffer(),
      ),
    ).frames;
    expect(got).toEqual([m1]);

    // m2 can come again as "new".
    const m2Again = makeFrame(makeHead(place, "to_mac", 0, 2), 32, 0x99);
    const put2 = await putMail(place, key, m2Again);
    expect(await put2.json()).toEqual({ taken: "new" });

    // taken up to 2 drops both and rejects repeats with "before".
    got = unpackBundle(
      new Uint8Array(await (await exchange({ taken: [{ place, series: 0, n: 2 }] })).arrayBuffer()),
    ).frames;
    expect(got).toEqual([]);
    expect(await (await putMail(place, key, m1)).json()).toEqual({ taken: "before" });
    expect(await (await putMail(place, key, m2Again)).json()).toEqual({ taken: "before" });
  });

  it("an_unpaired_box_is_gone_after_10_minutes", async () => {
    const t0 = 1_800_000_000_000;
    await setClock(t0);
    const unpaired = hex64(1);
    const paired = hex64(2);
    const k1 = hex64(0x41);
    const k2 = hex64(0x42);

    expect((await openBox(unpaired, [{ hash: await sha256Hex(k1), may: "both" }], t0 + 10 * 60_000)).status).toBe(204);
    expect((await openBox(paired, [{ hash: await sha256Hex(k2), may: "both" }], null)).status).toBe(204);

    await setClock(t0 + 10 * 60_000 - 1);
    expect((await after(unpaired, k1)).status).toBe(200);

    await setClock(t0 + 10 * 60_000);
    expect((await after(unpaired, k1)).status).toBe(404);
    expect((await after(paired, k2)).status).toBe(200);
  });

  it("a_closed_box_takes_no_mail_gives_only_its_last_frame_and_is_gone_after_30_days", async () => {
    const t0 = 1_800_000_000_000;
    await setClock(t0);
    const place = hex64(1);
    const key = hex64(0x51);
    const hash = await sha256Hex(key);
    expect((await openBox(place, [{ hash, may: "both" }])).status).toBe(204);
    expect((await exchange({}, [makeFrame(makeHead(place, "to_phone", 1, 1))])).status).toBe(200);
    expect((await putMail(place, key, makeFrame(makeHead(place, "to_mac", 0, 1)))).status).toBe(200);

    const last = makeFrame(makeHead(place, "to_phone", 1, 9));
    const del = await SELF.fetch(`${URL_BASE}/v1/place/${place}`, {
      method: "DELETE",
      headers: bearer(HOME_KEY),
      body: last,
    });
    expect(del.status).toBe(204);

    // Closed box rejects mail (even oversized), rejects PUT with 400, gives only last frame.
    expect((await putMail(place, key, makeFrame(makeHead(place, "to_mac", 0, 2)))).status).toBe(404);
    expect((await putMail(place, key, makeFrameOfSize(makeHead(place, "to_mac", 0, 3), PIECE + 1))).status).toBe(404);
    expect((await openBox(place, [{ hash, may: "both" }])).status).toBe(400);

    for (const [s, n] of [[0, 0], [1, 9], [99, 99]] as const) {
      const got = unpackBundle(new Uint8Array(await (await after(place, key, s, n)).arrayBuffer())).frames;
      expect(got).toEqual([last]);
    }

    // Still there right before 30 days, gone at 30 days.
    await setClock(t0 + 30 * DAY - 1);
    expect((await after(place, key, 0, 0)).status).toBe(200);
    await setClock(t0 + 30 * DAY);
    expect((await after(place, key, 0, 0)).status).toBe(404);
  });

  it("fifty_mails_and_fifty_exchanges_at_once_lose_none", async () => {
    const place = hex64(1);
    const key = hex64(0x61);
    expect((await openBox(place, [{ hash: await sha256Hex(key), may: "both" }])).status).toBe(204);

    const mails = Array.from({ length: 50 }, (_, i) => makeFrame(makeHead(place, "to_mac", 0, i + 1)));
    const steps = Array.from({ length: 50 }, (_, i) => makeFrame(makeHead(place, "to_phone", 1, i + 1)));

    const results = await Promise.all([
      ...mails.map((m) => putMail(place, key, m)),
      ...steps.map((s) => exchange({}, [s])),
    ]);
    for (const r of results) expect(r.status).toBe(200);

    const gotMail = unpackBundle(new Uint8Array(await (await exchange()).arrayBuffer())).frames;
    expect(gotMail).toEqual(mails);
    const gotSteps = unpackBundle(new Uint8Array(await (await after(place, key)).arrayBuffer())).frames;
    expect(gotSteps).toEqual(steps);

    // 20 concurrent puts of the same mark yield exactly 1 "new" and 19 "before".
    const racing = Array.from({ length: 20 }, (_, i) =>
      makeFrame(makeHead(place, "to_mac", 0, 51), 32, i + 1),
    );
    const raced = await Promise.all(
      racing.map(async (f) => ({ f, body: (await (await putMail(place, key, f)).json()) as { taken: string } })),
    );
    const winners = raced.filter((r) => r.body.taken === "new");
    expect(winners.length).toBe(1);
    expect(raced.filter((r) => r.body.taken === "before").length).toBe(19);
    const allMail = unpackBundle(
      new Uint8Array(await (await exchange({ taken: [{ place, series: 0, n: 50 }] })).arrayBuffer()),
    ).frames;
    expect(allMail).toEqual([winners[0]!.f]);
  });

  it("wait_wakes_on_frame_close_and_door_removal", async () => {
    const place = hex64(1);
    const key = hex64(0x71);
    expect((await openBox(place, [{ hash: await sha256Hex(key), may: "both" }])).status).toBe(204);

    // Invalid wait counts as 0 (returns immediately).
    const fast = await after(place, key, 0, 0, "?wait=abc");
    expect(fast.status).toBe(200);

    // Waiting request wakes immediately when a step arrives.
    const step = makeFrame(makeHead(place, "to_phone", 1, 1));
    const waiting = after(place, key, 0, 0, "?wait=10&looking=1");
    await new Promise((r) => setTimeout(r, 30));
    expect((await exchange({}, [step])).status).toBe(200);
    const woke = await waiting;
    expect(woke.status).toBe(200);
    expect(unpackBundle(new Uint8Array(await woke.arrayBuffer())).frames).toEqual([step]);

    // Waiting request returns 404 immediately when door is removed.
    const waitingRemoved = after(place, key, 1, 1, "?wait=10");
    await new Promise((r) => setTimeout(r, 30));
    expect((await openBox(place, [])).status).toBe(204);
    expect((await waitingRemoved).status).toBe(404);
  });

  it("who_is_looking_costs_no_row", async () => {
    const t0 = 1_800_000_000_000;
    await setClock(t0);
    const place = hex64(1);
    const k1 = hex64(0x81);
    const k2 = hex64(0x82);
    expect(
      (
        await openBox(place, [
          { hash: await sha256Hex(k1), may: "take" },
          { hash: await sha256Hex(k2), may: "take" },
        ])
      ).status,
    ).toBe(204);

    const { rows } = await measureRows(async () => {
      expect((await after(place, k1, 0, 0, "?looking=1")).status).toBe(200);
      expect((await after(place, k2, 0, 0, "?looking=0")).status).toBe(200);
      const ex = await exchange();
      expect(unpackBundle<{ looking: string[] }>(new Uint8Array(await ex.arrayBuffer())).first.looking).toEqual([
        place,
      ]);

      await setClock(t0 + 29_999);
      const ex2 = await exchange();
      expect(unpackBundle<{ looking: string[] }>(new Uint8Array(await ex2.arrayBuffer())).first.looking).toEqual([
        place,
      ]);

      await setClock(t0 + 30_000);
      const ex3 = await exchange();
      expect(unpackBundle<{ looking: string[] }>(new Uint8Array(await ex3.arrayBuffer())).first.looking).toEqual([]);
    });

    expect(rows.read).toBe(0);
    expect(rows.written).toBe(0);
  });

  it("a_day_of_the_busy_pattern_counts_at_most_the_plan_table", async () => {
    // Two phones, each looked at 4 hours at the same time, something changing all day.
    // 4h looking: 2,880 Mac exchanges (every 5s, sending 1 step to each phone) + 2 * 2,880 phone polls.
    // 20h idle: 4,800 Mac exchanges (every 15s; 1,200 of them send 1 step to each phone, 3,600 send none).
    // Every 500 steps, the next step is a fresh whole clearing older frames.
    const t0 = 1_800_000_000_000;
    await setClock(t0);
    const p1 = hex64(1);
    const p2 = hex64(2);
    const k1 = hex64(0x91);
    const k2 = hex64(0x92);
    const h1 = await sha256Hex(k1);
    const h2 = await sha256Hex(k2);
    expect((await openBox(p1, [{ hash: h1, may: "both" }])).status).toBe(204);
    expect((await openBox(p2, [{ hash: h2, may: "both" }])).status).toBe(204);

    // Measure inside the DO to keep the full 13,440-request simulation fast while running
    // the exact DO fetch handler and real SQLite engine for every single request.
    const measured = await runInDurableObject(mainStub(), async (obj, state) => {
      const orig = state.storage.sql.exec.bind(state.storage.sql);
      let rowsRead = 0;
      let rowsWritten = 0;
      const cursors: Array<{ rowsRead: number; rowsWritten: number }> = [];
      state.storage.sql.exec = ((q: string, ...a: unknown[]) => {
        const c = orig(q, ...a);
        cursors.push(c);
        return c;
      }) as SqlStorage["exec"];

      const flush = () => {
        for (const c of cursors) {
          rowsRead += c.rowsRead;
          rowsWritten += c.rowsWritten;
        }
        cursors.length = 0;
      };

      const doExchange = async (frames: Uint8Array[]) => {
        const r = await obj.fetch(
          new Request(`${URL_BASE}/v1/exchange`, {
            method: "POST",
            headers: { "x-nl-hash": await sha256Hex(HOME_KEY), "x-nl-home": "1" },
            body: packBundle({}, frames),
          }),
        );
        expect(r.status).toBe(200);
        await r.arrayBuffer();
      };
      const doAfter = async (place: string, hash: string, n: number) => {
        const r = await obj.fetch(
          new Request(`${URL_BASE}/v1/place/${place}/after/1/${n}?looking=1`, {
            headers: { "x-nl-hash": hash, "x-nl-home": "0" },
          }),
        );
        expect(r.status).toBe(200);
        await r.arrayBuffer();
      };

      let requests = 0;
      let step = 0;
      let now = t0;
      obj.now = () => now;

      // 4 hours looking: 2,880 rounds of 5s.
      for (let i = 0; i < 2880; i++) {
        now += 5000;
        step++;
        const fresh = step % 500 === 0;
        await doExchange([
          makeFrame(makeHead(p1, "to_phone", 1, step, { fresh }), 64),
          makeFrame(makeHead(p2, "to_phone", 1, step, { fresh }), 64),
        ]);
        requests++;
        await doAfter(p1, h1, step - 1);
        await doAfter(p2, h2, step - 1);
        requests += 2;
        if (i % 200 === 0) flush();
      }

      // 20 hours not looking: 4,800 Mac exchanges (1 every 15s), 1 step every 60s (every 4th).
      for (let i = 0; i < 4800; i++) {
        now += 15_000;
        if (i % 4 === 0) {
          step++;
          const fresh = step % 500 === 0;
          await doExchange([
            makeFrame(makeHead(p1, "to_phone", 1, step, { fresh }), 64),
            makeFrame(makeHead(p2, "to_phone", 1, step, { fresh }), 64),
          ]);
        } else {
          await doExchange([]);
        }
        requests++;
        if (i % 200 === 0) flush();
      }
      flush();
      state.storage.sql.exec = orig;
      return { requests, rowsRead, rowsWritten, stepsPerPhone: step };
    });

    expect(measured.requests).toBe(13_440);
    expect(measured.stepsPerPhone).toBe(4_080);
    // Plan table ceilings: 17,760 rows written, 134,400 rows read, 100,000 requests.
    expect(measured.rowsWritten).toBeLessThanOrEqual(17_760);
    expect(measured.rowsRead).toBeLessThanOrEqual(134_400);
  });

  it("persists_across_eviction_and_enforces_daily_allowance", async () => {
    const place = hex64(1);
    const key = hex64(0xa1);
    expect((await openBox(place, [{ hash: await sha256Hex(key), may: "both" }])).status).toBe(204);

    const m1 = makeFrame(makeHead(place, "to_mac", 0, 1));
    const m2 = makeFrame(makeHead(place, "to_mac", 0, 2));
    const m4 = makeFrame(makeHead(place, "to_mac", 0, 4));
    const s1 = makeFrame(makeHead(place, "to_phone", 1, 1));
    const r1 = await putMail(place, key, m1);
    expect(r1.status).toBe(200);
    await r1.arrayBuffer();
    const r2 = await putMail(place, key, m2);
    expect(r2.status).toBe(200);
    await r2.arrayBuffer();
    const r4 = await putMail(place, key, m4);
    expect(r4.status).toBe(200);
    await r4.arrayBuffer();
    const rEx = await exchange(
      {
        taken: [{ place, series: 0, n: 1 }],
        send_again: [{ place, series: 0, n: 4 }],
      },
      [s1],
    );
    expect(rEx.status).toBe(200);
    await rEx.arrayBuffer();

    // Evict DO (simulates hard restart; memory wiped, SQLite kept).
    await evictDurableObject(mainStub());

    expect(unpackBundle(new Uint8Array(await (await exchange()).arrayBuffer())).frames).toEqual([m2]);
    expect(unpackBundle(new Uint8Array(await (await after(place, key)).arrayBuffer())).frames).toEqual([s1]);
    expect(await (await putMail(place, key, m1)).json()).toEqual({ taken: "before" });
    expect(await (await putMail(place, key, m4)).json()).toEqual({ taken: "new" });

    // Exhaust day allowance (100,000) and check 429 + home escape hatch + midnight reset.
    const t0 = 1_800_000_000_000;
    const end = (Math.floor(t0 / DAY) + 1) * DAY;
    await runInDurableObject(mainStub(), (obj) => {
      obj.now = () => t0;
      (obj as unknown as { dayEnd: number; dayReqs: number }).dayEnd = end;
      (obj as unknown as { dayEnd: number; dayReqs: number }).dayReqs = 100_000;
    });

    const ex429 = await exchange();
    expect(ex429.status).toBe(429);
    expect(await ex429.json()).toEqual({ until: end });
    const door429 = await after(place, key);
    expect(door429.status).toBe(429);
    expect(await door429.json()).toEqual({ until: end });

    // Home can still call about, PUT, DELETE to find and shut a busy door.
    expect((await SELF.fetch(`${URL_BASE}/v1/about`, { headers: bearer(HOME_KEY) })).status).toBe(200);
    expect((await openBox(place, [])).status).toBe(204);

    // After midnight UTC, allowance resets.
    await setClock(end);
    expect((await exchange()).status).toBe(200);
  });
});
