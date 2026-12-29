import { SELF, env, reset, runInDurableObject } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { Boxes, errorResponse, isDayUsedUp, untilNextSave } from "../src/boxes";
import worker from "../src/worker";
import {
  HOME_HASH,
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
  hardStop,
  waitUntilWaiting,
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

async function callsToday(place: string): Promise<number> {
  const res = await SELF.fetch(`${URL_BASE}/v1/about`, { headers: bearer(HOME_KEY) });
  expect(res.status).toBe(200);
  const about = (await res.json()) as { requests_today?: Record<string, number> };
  return about.requests_today?.[place] ?? 0;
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
    const bomHead = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(goodJson)]);
    const bomFrame = new Uint8Array(2 + bomHead.length + 1);
    bomFrame[0] = (bomHead.length >> 8) & 0xff;
    bomFrame[1] = bomHead.length & 0xff;
    bomFrame.set(bomHead, 2);
    bomFrame[2 + bomHead.length] = 1;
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
      bomFrame,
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
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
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
    expect(put2.status).toBe(200);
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

    const openUnpaired = await openBox(
      unpaired,
      [{ hash: await sha256Hex(k1), may: "both" }],
      t0 + 10 * 60_000,
    );
    expect(openUnpaired.status).toBe(204);
    expect((await openBox(paired, [{ hash: await sha256Hex(k2), may: "both" }], null)).status).toBe(204);

    await setClock(t0 + 10 * 60_000 - 1);
    expect((await after(unpaired, k1)).status).toBe(200);

    await setClock(t0 + 10 * 60_000);
    expect((await after(unpaired, k1)).status).toBe(404);
    expect((await after(paired, k2)).status).toBe(200);
  });

  it("a_closed_box_stays_until_removed_or_until_and_empty_delete_removes_it", async () => {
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
    const bigClosedPut = await putMail(
      place,
      key,
      makeFrameOfSize(makeHead(place, "to_mac", 0, 3), PIECE + 1),
    );
    expect(bigClosedPut.status).toBe(404);
    expect((await openBox(place, [{ hash, may: "both" }])).status).toBe(400);

    for (const [s, n] of [[0, 0], [1, 9], [99, 99]] as const) {
      const got = unpackBundle(new Uint8Array(await (await after(place, key, s, n)).arrayBuffer())).frames;
      expect(got).toEqual([last]);
    }

    // Without until, a closed box stays even after 400 days.
    await setClock(t0 + 400 * DAY);
    const day400 = await after(place, key, 0, 0);
    expect(day400.status).toBe(200);
    expect(unpackBundle(new Uint8Array(await day400.arrayBuffer())).frames).toEqual([last]);

    // DELETE with another frame changes nothing.
    const otherLast = makeFrame(makeHead(place, "to_phone", 1, 10));
    const delWithFrame = await SELF.fetch(`${URL_BASE}/v1/place/${place}`, {
      method: "DELETE",
      headers: bearer(HOME_KEY),
      body: otherLast,
    });
    expect(delWithFrame.status).toBe(204);
    const stillLast = await after(place, key, 0, 0);
    expect(stillLast.status).toBe(200);
    expect(unpackBundle(new Uint8Array(await stillLast.arrayBuffer())).frames).toEqual([last]);

    // DELETE without a frame takes the closed box away, frees its bytes, and lets it reopen.
    const delEmpty = await SELF.fetch(`${URL_BASE}/v1/place/${place}`, {
      method: "DELETE",
      headers: bearer(HOME_KEY),
    });
    expect(delEmpty.status).toBe(204);
    expect((await after(place, key, 0, 0)).status).toBe(404);
    expect((await openBox(place, [{ hash, may: "both" }])).status).toBe(204);
    const reopened = await after(place, key, 0, 0);
    expect(reopened.status).toBe(200);
    expect(unpackBundle(new Uint8Array(await reopened.arrayBuffer())).frames).toEqual([]);

    // A closed box with its own until still expires at until.
    const timed = hex64(2);
    const timedKey = hex64(0x52);
    const timedHash = await sha256Hex(timedKey);
    const expiresAt = t0 + 400 * DAY + 60_000;
    expect((await openBox(timed, [{ hash: timedHash, may: "both" }], expiresAt)).status).toBe(204);
    const timedLast = makeFrame(makeHead(timed, "to_phone", 1, 1));
    expect(
      (
        await SELF.fetch(`${URL_BASE}/v1/place/${timed}`, {
          method: "DELETE",
          headers: bearer(HOME_KEY),
          body: timedLast,
        })
      ).status,
    ).toBe(204);
    await setClock(expiresAt - 1);
    const beforeEnd = await after(timed, timedKey, 0, 0);
    expect(beforeEnd.status).toBe(200);
    expect(unpackBundle(new Uint8Array(await beforeEnd.arrayBuffer())).frames).toEqual([timedLast]);
    await setClock(expiresAt);
    expect((await after(timed, timedKey, 0, 0)).status).toBe(404);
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
      racing.map(async (frame) => {
        const response = await putMail(place, key, frame);
        expect(response.status).toBe(200);
        return { f: frame, body: (await response.json()) as { taken: string } };
      }),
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
    expect(unpackBundle(new Uint8Array(await fast.arrayBuffer())).frames).toEqual([]);

    // Waiting request wakes immediately when a step arrives.
    const step = makeFrame(makeHead(place, "to_phone", 1, 1));
    const waiting = after(place, key, 0, 0, "?wait=60&looking=1");
    await waitUntilWaiting(place);
    expect((await exchange({}, [step])).status).toBe(200);
    const woke = await waiting;
    expect(woke.status).toBe(200);
    expect(unpackBundle(new Uint8Array(await woke.arrayBuffer())).frames).toEqual([step]);

    // Waiting request returns 404 immediately when door is removed.
    const waitingRemoved = after(place, key, 1, 1, "?wait=60");
    await waitUntilWaiting(place);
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
      expect(ex.status).toBe(200);
      const ex1 = unpackBundle<{ looking: string[] }>(new Uint8Array(await ex.arrayBuffer()));
      expect(ex1.first.looking).toEqual([place]);

      await setClock(t0 + 29_999);
      const ex2 = await exchange();
      expect(ex2.status).toBe(200);
      const ex2Body = unpackBundle<{ looking: string[] }>(new Uint8Array(await ex2.arrayBuffer()));
      expect(ex2Body.first.looking).toEqual([place]);

      await setClock(t0 + 30_000);
      const ex3 = await exchange();
      expect(ex3.status).toBe(200);
      const ex3Body = unpackBundle<{ looking: string[] }>(new Uint8Array(await ex3.arrayBuffer()));
      expect(ex3Body.first.looking).toEqual([]);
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
    await hardStop();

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

  it("door_is_checked_again_after_body_arrives", async () => {
    const place = hex64(1);
    const key = hex64(0xb1);
    const hash = await sha256Hex(key);
    expect((await openBox(place, [{ hash, may: "both" }])).status).toBe(204);

    const frame = makeFrame(makeHead(place, "to_mac", 0, 1), 64);
    const split = Math.floor(frame.length / 2);
    let firstPulled!: () => void;
    const firstChunkSent = new Promise<void>((r) => { firstPulled = r; });
    let allowSecond!: () => void;
    const secondReady = new Promise<void>((r) => { allowSecond = r; });
    let part = 0;
    const stream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        if (part === 0) {
          part = 1;
          controller.enqueue(frame.subarray(0, split));
          firstPulled();
        } else if (part === 1) {
          part = 2;
          await secondReady;
          controller.enqueue(frame.subarray(split));
        } else {
          controller.close();
        }
      },
    });

    const pendingPut = SELF.fetch(`${URL_BASE}/v1/place/${place}`, {
      method: "POST",
      headers: bearer(key),
      body: stream,
      duplex: "half",
    } as RequestInit);

    await firstChunkSent;
    expect((await openBox(place, [])).status).toBe(204);
    allowSecond();

    const res = await pendingPut;
    expect(res.status).toBe(404);
    await res.arrayBuffer();
    const got = unpackBundle(new Uint8Array(await (await exchange()).arrayBuffer())).frames;
    expect(got).toEqual([]);
  });

  it("fresh_mark_is_persisted_across_eviction", async () => {
    const place = hex64(1);
    const key = hex64(0xb2);
    expect((await openBox(place, [{ hash: await sha256Hex(key), may: "both" }])).status).toBe(204);

    const old1 = makeFrame(makeHead(place, "to_phone", 1, 1));
    const w1 = makeFrame(makeHead(place, "to_phone", 2, 1, { piece: [1, 2], fresh: true }));
    const w2 = makeFrame(makeHead(place, "to_phone", 2, 2, { piece: [2, 2], fresh: true }));
    const r1 = await exchange({}, [old1]);
    expect(r1.status).toBe(200);
    await r1.arrayBuffer();
    const r2 = await exchange({}, [w1, w2]);
    expect(r2.status).toBe(200);
    await r2.arrayBuffer();

    await hardStop();

    // After eviction, an old frame below the persisted fresh mark must still be ignored.
    const r3 = await exchange({}, [old1]);
    expect(r3.status).toBe(200);
    await r3.arrayBuffer();
    const got = unpackBundle(new Uint8Array(await (await after(place, key, 0, 0)).arrayBuffer())).frames;
    expect(got).toEqual([w1, w2]);
  });

  it("exchange_is_atomic_when_database_refuses_mid_transaction", async () => {
    const place = hex64(1);
    const key = hex64(0xb3);
    expect((await openBox(place, [{ hash: await sha256Hex(key), may: "both" }])).status).toBe(204);

    const m1 = makeFrame(makeHead(place, "to_mac", 0, 1));
    const rPut = await putMail(place, key, m1);
    expect(rPut.status).toBe(200);
    await rPut.arrayBuffer();

    // Refuse the second INSERT INTO frames inside the exchange transaction.
    await runInDurableObject(mainStub(), (_obj, state) => {
      const orig = state.storage.sql.exec.bind(state.storage.sql);
      let inserts = 0;
      state.storage.sql.exec = ((q: string, ...a: unknown[]) => {
        if (q.startsWith("INSERT INTO frames")) {
          inserts++;
          if (inserts === 2) throw new Error("simulated database fault");
        }
        return orig(q, ...a);
      }) as SqlStorage["exec"];
    });

    const step1 = makeFrame(makeHead(place, "to_phone", 1, 1));
    const step2 = makeFrame(makeHead(place, "to_phone", 1, 2));
    let failed = false;
    try {
      const res = await exchange({ taken: [{ place, series: 0, n: 1 }] }, [step1, step2]);
      if (res.status >= 500) failed = true;
      await res.arrayBuffer();
    } catch {
      failed = true;
    }
    expect(failed).toBe(true);

    // Inspect SQLite directly: neither taken nor step1 was committed.
    const dbState = await runInDurableObject(mainStub(), (_obj, state) => {
      const mailCount = state.storage.sql
        .exec<{ c: number }>("SELECT COUNT(*) AS c FROM frames WHERE place=? AND way=1", place)
        .one().c;
      const stepCount = state.storage.sql
        .exec<{ c: number }>("SELECT COUNT(*) AS c FROM frames WHERE place=? AND way=0", place)
        .one().c;
      const takenN = state.storage.sql
        .exec<{ taken_n: number }>("SELECT taken_n FROM boxes WHERE place=?", place)
        .one().taken_n;
      return { mailCount, stepCount, takenN };
    });
    expect(dbState).toEqual({ mailCount: 1, stepCount: 0, takenN: 0 });
  });

  it("stored_limit_refuses_mail_steps_and_close_frame", async () => {
    const place = hex64(1);
    const key = hex64(0xb4);
    expect((await openBox(place, [{ hash: await sha256Hex(key), may: "both" }])).status).toBe(204);

    // Put databaseSize 100 bytes below the 512 MiB limit by hand.
    await runInDurableObject(mainStub(), (obj) => {
      obj.databaseSize = () => 536_870_912 - 100;
    });

    const bigMail = makeFrame(makeHead(place, "to_mac", 0, 1), 200);
    const mailRes = await putMail(place, key, bigMail);
    expect(mailRes.status).toBe(507);
    expect(await mailRes.json()).toEqual({});

    const bigStep = makeFrame(makeHead(place, "to_phone", 1, 1), 200);
    const exRes = await exchange({}, [bigStep]);
    expect(exRes.status).toBe(200);
    const exBody = unpackBundle<{ not_taken: Array<{ frame: number; why: string }> }>(
      new Uint8Array(await exRes.arrayBuffer()),
    );
    expect(exBody.first.not_taken).toEqual([{ frame: 0, why: "full" }]);

    const bigLast = makeFrame(makeHead(place, "to_phone", 1, 2), 200);
    const delRes = await SELF.fetch(`${URL_BASE}/v1/place/${place}`, {
      method: "DELETE",
      headers: bearer(HOME_KEY),
      body: bigLast,
    });
    expect(delRes.status).toBe(507);
    expect(await delRes.json()).toEqual({});

    // Place stayed open after the 507 close refusal.
    expect((await after(place, key, 0, 0)).status).toBe(200);
  });

  const runBusyDayWithColdStarts = async (phoneCount: number) => {
    await reset();
    const t0 = 1_800_000_000_000;
    await setClock(t0);
    const phones: Array<{ place: string; hash: string }> = [];
    for (let i = 1; i <= phoneCount; i++) {
      const place = hex64(i);
      const hash = await sha256Hex(hex64(0x90 + i));
      expect((await openBox(place, [{ hash, may: "both" }])).status).toBe(204);
      phones.push({ place, hash });
    }
    return runInDurableObject(mainStub(), async (obj, state) => {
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

      let cur = obj;
      let now = t0;
      cur.now = () => now;
      let step = 0;

      const doExchange = async (frames: Uint8Array[]) => {
        const r = await cur.fetch(
          new Request(`${URL_BASE}/v1/exchange`, {
            method: "POST",
            headers: { "x-nl-hash": HOME_HASH, "x-nl-home": "1" },
            body: packBundle({}, frames),
          }),
        );
        expect(r.status).toBe(200);
        await r.arrayBuffer();
      };
      const doAfter = async (place: string, hash: string, n: number) => {
        const r = await cur.fetch(
          new Request(`${URL_BASE}/v1/place/${place}/after/1/${n}?looking=1`, {
            headers: { "x-nl-hash": hash, "x-nl-home": "0" },
          }),
        );
        expect(r.status).toBe(200);
        await r.arrayBuffer();
      };

      // 4 hours looking: object stays awake.
      for (let i = 0; i < 2880; i++) {
        now += 5000;
        step++;
        const fresh = step % 500 === 0;
        await doExchange(
          phones.map((p) => makeFrame(makeHead(p.place, "to_phone", 1, step, { fresh }), 64)),
        );
        for (const p of phones) await doAfter(p.place, p.hash, step - 1);
        if (i % 200 === 0) flush();
      }

      // 20 hours quiet (15s apart): object restarts cold before every quiet call.
      for (let i = 0; i < 4800; i++) {
        now += 15_000;
        cur = new Boxes(state, env);
        cur.now = () => now;
        if (i % 4 === 0) {
          step++;
          const fresh = step % 500 === 0;
          await doExchange(
            phones.map((p) => makeFrame(makeHead(p.place, "to_phone", 1, step, { fresh }), 64)),
          );
        } else {
          await doExchange([]);
        }
        if (i % 200 === 0) flush();
      }
      flush();
      state.storage.sql.exec = orig;
      return { rowsRead, rowsWritten };
    });
  };

  it("busy_day_with_cold_starts_stays_under_200k_rows_read_for_2_phones", async () => {
    const two = await runBusyDayWithColdStarts(2);
    expect(two.rowsRead).toBeLessThan(200_000);
    expect(two.rowsWritten).toBeLessThanOrEqual(17_760);
  });

  it("busy_day_with_cold_starts_stays_under_500k_rows_read_for_4_phones", async () => {
    const four = await runBusyDayWithColdStarts(4);
    expect(four.rowsRead).toBeLessThan(500_000);
  });

  it("stranger_waking_sleeping_object_reads_small_fixed_rows", async () => {
    const place = hex64(1);
    const key = hex64(0xc1);
    expect((await openBox(place, [{ hash: await sha256Hex(key), may: "both" }])).status).toBe(204);

    // Store 500 frames (400 steps + 100 mails) so a full-table scan would read >= 500 rows.
    const steps = Array.from({ length: 400 }, (_, i) =>
      makeFrame(makeHead(place, "to_phone", 1, i + 1), 64),
    );
    expect((await exchange({}, steps)).status).toBe(200);
    for (let i = 1; i <= 100; i++) {
      expect((await putMail(place, key, makeFrame(makeHead(place, "to_mac", 0, i), 64))).status).toBe(200);
    }

    const { rows } = await measureRows(async () => {
      await runInDurableObject(mainStub(), async (_obj, state) => {
        const freshObj = new Boxes(state, env);
        const res = await freshObj.fetch(
          new Request(`${URL_BASE}/v1/place/${place}/after/0/0`, {
            headers: { "x-nl-hash": await sha256Hex(hex64(0x99)), "x-nl-home": "0" },
          }),
        );
        expect(res.status).toBe(404);
      });
    });

    expect(rows.read).toBeLessThanOrEqual(10);
    expect(rows.written).toBe(0);
  });

  it("ephemeral_meta_survives_eviction_and_writes_at_most_once_a_minute", async () => {
    const t0 = 1_800_000_000_000;
    await setClock(t0);
    const place = hex64(1);
    const key = hex64(0xc2);
    const strangerKey = hex64(0x99);
    expect((await openBox(place, [{ hash: await sha256Hex(key), may: "both" }])).status).toBe(204);

    // Three strangers + one phone poll + advance 60s + home exchange.
    for (let i = 0; i < 3; i++) {
      const s = await after(place, strangerKey);
      expect(s.status).toBe(404);
      await s.arrayBuffer();
    }
    const p1 = await after(place, key);
    expect(p1.status).toBe(200);
    await p1.arrayBuffer();

    await setClock(t0 + 60_000);
    const ex1 = await exchange();
    expect(ex1.status).toBe(200);
    await ex1.arrayBuffer();

    await hardStop();

    // After eviction, home_at, strangers, and requests_today are still there.
    await setClock(t0 + 75_000);
    const p2 = await after(place, key);
    expect(p2.status).toBe(200);
    const p2Body = unpackBundle<{ home_at: number | null }>(new Uint8Array(await p2.arrayBuffer()));
    expect(p2Body.first.home_at).toBe(t0 + 60_000);

    const ex2 = await exchange();
    expect(ex2.status).toBe(200);
    const ex2Body = unpackBundle<{ strangers: number }>(new Uint8Array(await ex2.arrayBuffer()));
    expect(ex2Body.first.strangers).toBe(3);

    const aboutRes = await SELF.fetch(`${URL_BASE}/v1/about`, { headers: bearer(HOME_KEY) });
    expect(aboutRes.status).toBe(200);
    const about = (await aboutRes.json()) as { requests_today?: Record<string, number> };
    expect(about.requests_today?.[place]).toBe(2);

    // Rate-limited to at most once a minute across 5 minutes of frequent calls.
    const { rows } = await measureRows(async () => {
      for (let sec = 80; sec <= 380; sec += 10) {
        await setClock(t0 + sec * 1000);
        const r = await exchange();
        expect(r.status).toBe(200);
        await r.arrayBuffer();
      }
    });
    expect(rows.written).toBeLessThanOrEqual(5);

    // Strangers alone after > 60s never trigger a meta write.
    await setClock(t0 + 500_000);
    const { rows: strangerRows } = await measureRows(async () => {
      const r = await after(place, strangerKey);
      expect(r.status).toBe(404);
      await r.arrayBuffer();
    });
    expect(strangerRows.written).toBe(0);
  });

  it("counts_are_saved_after_every_hundred_calls", async () => {
    await setClock(1_800_000_000_000);
    const place = hex64(1);
    const key = hex64(0xc3);
    const hash = await sha256Hex(key);
    expect((await openBox(place, [{ hash, may: "both" }])).status).toBe(204);
    const { rows } = await measureRows(async () => {
      for (let i = 0; i < 250; i++) {
        expect((await after(place, hex64(0x99))).status).toBe(404);
        expect((await after(place, key)).status).toBe(200);
      }
    });
    expect(rows.written).toBe(5);

    // Nobody waited and the home made no call: what a hard stop loses is less than a hundred.
    await hardStop();
    const down = unpackBundle<{ strangers: number }>(
      new Uint8Array(await (await exchange()).arrayBuffer()),
    ).first;
    const today = await callsToday(place);
    expect(down.strangers).toBeLessThanOrEqual(250);
    expect(today).toBeLessThanOrEqual(250);
    expect(500 - down.strangers - today).toBeLessThan(100);
  });

  it("the_last_few_calls_are_saved_before_it_may_rest", async () => {
    await setClock(1_800_000_000_000);
    const place = hex64(1);
    const key = hex64(0xc4);
    const hash = await sha256Hex(key);
    expect((await openBox(place, [{ hash, may: "both" }])).status).toBe(204);
    await runInDurableObject(mainStub(), (obj) => {
      obj.saveDelay = () => 50;
    });
    for (let i = 0; i < 3; i++) {
      expect((await after(place, hex64(0x99))).status).toBe(404);
      expect((await after(place, key)).status).toBe(200);
    }
    // Nobody calls any more. A sleep can only come after the timer: the kit waits for a real one.
    const saved = () =>
      runInDurableObject(mainStub(), (_obj, state) =>
        state.storage.sql.exec<{ strangers: number; reqs: string }>("SELECT * FROM meta").toArray(),
      );
    await expect
      .poll(saved, { timeout: 20_000 })
      .toMatchObject([{ strangers: 3, reqs: JSON.stringify({ [place]: 3 }) }]);
    await hardStop();
    expect(await callsToday(place)).toBe(3);
    const down = await (await exchange()).arrayBuffer();
    expect(unpackBundle<{ strangers: number }>(new Uint8Array(down)).first.strangers).toBe(3);
  });

  it("a_single_look_keeps_it_awake_for_its_thirty_seconds", async () => {
    const t0 = 1_800_000_000_000;
    await setClock(t0);
    const place = hex64(1);
    const key = hex64(0xc7);
    const hash = await sha256Hex(key);
    expect((await openBox(place, [{ hash, may: "both" }])).status).toBe(204);
    // A minute after the last save the look is saved at once, so no other timer runs.
    await setClock(t0 + 62_000);
    const timers = () =>
      runInDurableObject(mainStub(), (obj) => {
        const { saveTimer, lookTimer } = obj as unknown as Record<string, unknown>;
        return { save: saveTimer !== null, look: lookTimer !== null };
      });
    const delays: unknown[] = [];
    const real = globalThis.setTimeout;
    globalThis.setTimeout = ((run: () => void, ms?: number) => {
      delays.push(ms);
      return real(run, ms);
    }) as typeof setTimeout;
    try {
      expect((await after(place, key, 0, 0, "?looking=1")).status).toBe(200);
    } finally {
      globalThis.setTimeout = real;
    }
    expect(await timers()).toEqual({ save: false, look: true });
    expect(delays).toContain(30_000);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(await timers()).toEqual({ save: false, look: true });
  });

  it("a_message_that_is_cut_off_is_not_kept", async () => {
    const place = hex64(1);
    const key = hex64(0xc8);
    const hash = await sha256Hex(key);
    expect((await openBox(place, [{ hash, may: "both" }])).status).toBe(204);
    const mail = makeFrameOfSize(makeHead(place, "to_mac", 0, 1), 50_000);
    // The whole head arrives, and a part of what is sealed. Then the connection breaks.
    const cutOff = await runInDurableObject(mainStub(), async (obj) => {
      let sent = false;
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          if (sent) {
            controller.error(new Error("the connection broke"));
          } else {
            controller.enqueue(mail.slice(0, 20_000));
            sent = true;
          }
        },
      });
      const answer = await obj.fetch(
        new Request(`${URL_BASE}/v1/place/${place}`, {
          method: "POST",
          headers: { "x-nl-hash": hash, "x-nl-home": "0" },
          body,
        }),
      );
      return { status: answer.status, text: await answer.text() };
    });
    expect(cutOff.status).toBe(400);
    expect(cutOff.text).toBe('{"why":"Not all of it arrived. Send it again."}');
    const kept = async () =>
      unpackBundle(new Uint8Array(await (await exchange()).arrayBuffer())).frames;
    expect(await kept()).toEqual([]);
    expect(await (await putMail(place, key, mail)).json()).toEqual({ taken: "new" });
    expect(await kept()).toEqual([mail]);
  });

  it("saving_counts_has_a_bound_that_strangers_cant_pass", async () => {
    const t0 = 1_800_000_000_000;
    // By the timer: never sooner than a minute after the last save, whatever the clock says.
    expect(untilNextSave(-Infinity, t0)).toBe(5_000);
    expect(untilNextSave(t0 - 11_000, t0)).toBe(49_000);
    expect(untilNextSave(t0 - 58_000, t0)).toBe(5_000);
    expect(untilNextSave(t0 + DAY, t0)).toBe(60_000);

    // By the hundred: a thousand times a day at most, also over a sleep, and anew the next day.
    await setClock(t0);
    const place = hex64(1);
    expect((await openBox(place, [])).status).toBe(204);
    const strangers = (count: number) =>
      measureRows(async () => {
        for (let i = 0; i < count; i++) {
          expect((await after(place, hex64(0x99))).status).toBe(404);
        }
      });
    await runInDurableObject(mainStub(), (obj) => {
      obj.daySaves = 998;
    });
    expect((await strangers(100)).rows.written).toBe(1);
    await hardStop();
    await setClock(t0);
    expect((await strangers(500)).rows.written).toBe(1);
    await setClock(t0 + DAY);
    expect((await strangers(300)).rows.written).toBeGreaterThanOrEqual(2);
  });

  it("the_time_of_the_homes_last_call_is_never_a_minute_behind", async () => {
    const t0 = 1_800_000_000_000;
    const place = hex64(1);
    const key = hex64(0xc5);
    const hash = await sha256Hex(key);
    await setClock(t0);
    expect((await openBox(place, [{ hash, may: "both" }])).status).toBe(204);
    // A phone's call takes each save, and the object sleeps before every call.
    let behind = 0;
    for (let minute = 1; minute <= 3; minute++) {
      const at = t0 + minute * 61_000;
      await hardStop();
      await setClock(at);
      expect((await after(place, key)).status).toBe(200);
      await hardStop();
      await setClock(at + 30_000);
      expect((await exchange()).status).toBe(200);
      await hardStop();
      await setClock(at + 45_000);
      const got = unpackBundle<{ home_at: number }>(
        new Uint8Array(await (await after(place, key)).arrayBuffer()),
      );
      behind = Math.max(behind, at + 30_000 - got.first.home_at);
    }
    expect(behind).toBeLessThan(60_000);
  });

  // Names by chance are spread out, but nothing says that they are. Only four full pieces fit into
  // one answer.
  it.each([
    { names: "spread out", places: ["1", "4", "7", "a", "d"].map((c) => c.padEnd(64, "0")) },
    { names: "side by side", places: [1, 2, 3, 4, 5].map(hex64) },
  ])("every_place_gets_its_turn_also_if_it_sleeps_each_time, $names", async ({ places }) => {
    const key = hex64(0xc6);
    const hash = await sha256Hex(key);
    for (const place of places) {
      expect((await openBox(place, [{ hash, may: "both" }])).status).toBe(204);
      for (const n of [1, 2]) {
        const mail = makeFrameOfSize(makeHead(place, "to_mac", 0, n), PIECE);
        expect((await putMail(place, key, mail)).status).toBe(200);
      }
    }
    const served = new Set<string>();
    // Each start misses the last place with a chance of about one in five.
    for (let i = 0; i < 15 && served.size < places.length; i++) {
      await hardStop();
      const { frames } = unpackBundle(new Uint8Array(await (await exchange()).arrayBuffer()));
      expect(frames.length).toBe(4);
      for (const frame of frames) {
        const head = new TextDecoder().decode(frame.subarray(2, 2 + frame[0]! * 256 + frame[1]!));
        served.add((JSON.parse(head) as { mailbox: string }).mailbox);
      }
    }
    expect([...served].sort()).toEqual(places);
  });

  it("database_and_object_faults_return_429_or_503_with_carrier_headers", async () => {
    const t0 = 1_800_000_000_000;
    const expectedUntil = (Math.floor(t0 / DAY) + 1) * DAY;
    await setClock(t0);
    const place = hex64(1);
    const key = hex64(0xc3);
    expect((await openBox(place, [{ hash: await sha256Hex(key), may: "both" }])).status).toBe(204);

    // 1. Inside DO: generic DB fault naming a secret place -> 503 without fault details.
    await runInDurableObject(mainStub(), (_obj, state) => {
      const orig = state.storage.sql.exec.bind(state.storage.sql);
      state.storage.sql.exec = ((q: string, ...a: unknown[]) => {
        if (q.startsWith("INSERT INTO frames")) {
          throw new Error(`SQLITE_IOERR on ${place} secret-detail`);
        }
        return orig(q, ...a);
      }) as SqlStorage["exec"];
    });
    const res503 = await putMail(place, key, makeFrame(makeHead(place, "to_mac", 0, 1)));
    expect(res503.status).toBe(503);
    expect(res503.headers.get("nonlinear")).toBe("1");
    expect(res503.headers.get("cache-control")).toBe("no-store");
    // Nothing about what went wrong or where.
    expect(await res503.text()).toBe("{}");

    // 2. Inside DO: daily limit fault -> 429 with next midnight UTC.
    await runInDurableObject(mainStub(), (_obj, state) => {
      const orig = state.storage.sql.exec.bind(state.storage.sql);
      state.storage.sql.exec = ((q: string, ...a: unknown[]) => {
        if (q.startsWith("INSERT INTO frames")) {
          throw new Error("Exceeded allowed rows written in Durable Objects free tier.");
        }
        return orig(q, ...a);
      }) as SqlStorage["exec"];
    });
    const res429 = await putMail(place, key, makeFrame(makeHead(place, "to_mac", 0, 1)));
    expect(res429.status).toBe(429);
    expect(res429.headers.get("nonlinear")).toBe("1");
    expect(res429.headers.get("cache-control")).toBe("no-store");
    expect(await res429.json()).toEqual({ until: expectedUntil });

    // 3. Around DO call in Worker: generic error -> 503, daily limit error -> 429.
    const makeFakeEnv = (err: Error) => ({
      MAC_DOOR: HOME_HASH,
      BOXES: {
        idFromName: () => ({} as DurableObjectId),
        get: () => ({ fetch: async () => { throw err; } }),
      } as unknown as DurableObjectNamespace<Boxes>,
    });

    const w503 = await worker.fetch(
      new Request(`${URL_BASE}/v1/about`, { headers: bearer(HOME_KEY) }),
      makeFakeEnv(new Error(`DO crashed on ${place}`)),
    );
    expect(w503.status).toBe(503);
    expect(w503.headers.get("nonlinear")).toBe("1");
    expect(w503.headers.get("cache-control")).toBe("no-store");
    expect(await w503.text()).toBe("{}");

    const w429 = await worker.fetch(
      new Request(`${URL_BASE}/v1/about`, { headers: bearer(HOME_KEY) }),
      makeFakeEnv(new Error("Exceeded allowed volume of requests in Durable Objects free tier.")),
    );
    expect(w429.status).toBe(429);
    expect(w429.headers.get("nonlinear")).toBe("1");
    expect(w429.headers.get("cache-control")).toBe("no-store");
    const wBody429 = (await w429.json()) as { until?: number };
    expect(wBody429.until === undefined || typeof wBody429.until === "number").toBe(true);
  });

  it("omits_until_on_429_fault_in_first_three_hours_after_midnight_utc", async () => {
    const midnightUtc = Math.floor(1_800_000_000_000 / DAY) * DAY;
    const usedUp = new Error("Exceeded allowed rows read in Durable Objects free tier.");

    // At 00:00, 00:05, and 02:59:59.999 UTC, until is omitted so callers retry within an hour.
    for (const offsetMs of [0, 5 * 60_000, 3 * 3_600_000 - 1]) {
      const res = errorResponse(usedUp, midnightUtc + offsetMs);
      expect(res.status).toBe(429);
      expect(await res.json()).toEqual({});
    }

    // At 03:00:00 UTC and later, until names the next midnight UTC.
    const atThreeHours = errorResponse(usedUp, midnightUtc + 3 * 3_600_000);
    expect(atThreeHours.status).toBe(429);
    expect(await atThreeHours.json()).toEqual({ until: midnightUtc + DAY });

    // End-to-end inside the DO five minutes after midnight UTC.
    await setClock(midnightUtc + 5 * 60_000);
    const place = hex64(1);
    const key = hex64(0xd1);
    expect((await openBox(place, [{ hash: await sha256Hex(key), may: "both" }])).status).toBe(204);
    await runInDurableObject(mainStub(), (_obj, state) => {
      const orig = state.storage.sql.exec.bind(state.storage.sql);
      state.storage.sql.exec = ((q: string, ...a: unknown[]) => {
        if (q.startsWith("INSERT INTO frames")) {
          throw new Error("Exceeded allowed rows written in Durable Objects free tier.");
        }
        return orig(q, ...a);
      }) as SqlStorage["exec"];
    });
    const res = await putMail(place, key, makeFrame(makeHead(place, "to_mac", 0, 1)));
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({});
  });

  it("fault_keeps_higher_counts_and_meta_write_fault_does_not_fail_done_work", async () => {
    const t0 = 1_800_000_000_000;
    await setClock(t0);
    const place = hex64(1);
    const key = hex64(0xd2);
    const strangerKey = hex64(0x99);
    expect((await openBox(place, [{ hash: await sha256Hex(key), may: "both" }])).status).toBe(204);

    // Within the same minute (no meta write yet): 5 strangers, 2 phone polls, advance 45s.
    for (let i = 0; i < 5; i++) {
      const s = await after(place, strangerKey);
      expect(s.status).toBe(404);
      await s.arrayBuffer();
    }
    for (let i = 0; i < 2; i++) {
      const p = await after(place, key);
      expect(p.status).toBe(200);
      await p.arrayBuffer();
    }
    await setClock(t0 + 45_000);

    // Fault inside an exchange transaction triggers reloadAfterFault.
    await runInDurableObject(mainStub(), (_obj, state) => {
      const orig = state.storage.sql.exec.bind(state.storage.sql);
      state.storage.sql.exec = ((q: string, ...a: unknown[]) => {
        if (q.startsWith("INSERT INTO frames")) {
          state.storage.sql.exec = orig;
          throw new Error("transient fault");
        }
        return orig(q, ...a);
      }) as SqlStorage["exec"];
    });
    const failed = await exchange({}, [makeFrame(makeHead(place, "to_phone", 1, 1))]);
    expect(failed.status).toBe(503);
    await failed.arrayBuffer();

    // Higher counts from before the fault must survive reloadAfterFault.
    const checkEx = await exchange();
    expect(checkEx.status).toBe(200);
    const exBody = unpackBundle<{ strangers: number }>(new Uint8Array(await checkEx.arrayBuffer()));
    expect(exBody.first.strangers).toBe(5);

    const checkAfter = await after(place, key);
    expect(checkAfter.status).toBe(200);
    const afterBody = unpackBundle<{ home_at: number | null }>(
      new Uint8Array(await checkAfter.arrayBuffer()),
    );
    expect(afterBody.first.home_at).toBe(t0 + 45_000);

    const aboutRes = await SELF.fetch(`${URL_BASE}/v1/about`, { headers: bearer(HOME_KEY) });
    expect(aboutRes.status).toBe(200);
    const about = (await aboutRes.json()) as { requests_today?: Record<string, number> };
    expect(about.requests_today?.[place]).toBe(3);

    // Now advance past 60s and make only the meta write fail on a mail put.
    await setClock(t0 + 70_000);
    await runInDurableObject(mainStub(), (_obj, state) => {
      const orig = state.storage.sql.exec.bind(state.storage.sql);
      state.storage.sql.exec = ((q: string, ...a: unknown[]) => {
        if (q.startsWith("INSERT OR REPLACE INTO meta")) {
          state.storage.sql.exec = orig;
          throw new Error("meta write fault");
        }
        return orig(q, ...a);
      }) as SqlStorage["exec"];
    });
    const mail = makeFrame(makeHead(place, "to_mac", 0, 1));
    const putRes = await putMail(place, key, mail);
    expect(putRes.status).toBe(200);
    expect(await putRes.json()).toEqual({ taken: "new" });

    // The very next call writes the meta row (no need to wait another minute).
    const { rows } = await measureRows(async () => {
      const okEx = await exchange();
      expect(okEx.status).toBe(200);
      const got = unpackBundle(new Uint8Array(await okEx.arrayBuffer())).frames;
      expect(got).toEqual([mail]);
    });
    expect(rows.written).toBe(1);

    // After eviction, that saved meta row is loaded cleanly.
    await hardStop();
    const afterRestart = await exchange();
    expect(afterRestart.status).toBe(200);
    const restartBody = unpackBundle<{ strangers: number }>(
      new Uint8Array(await afterRestart.arrayBuffer()),
    );
    expect(restartBody.first.strangers).toBe(5);
  });

  it("door_fault_429_and_503_carry_cors_headers_when_app_at_is_known", async () => {
    const app = "https://app.example";
    const place = hex64(1);
    const key = hex64(0xd3);
    const hash = await sha256Hex(key);
    const openRes = await SELF.fetch(`${URL_BASE}/v1/place/${place}`, {
      method: "PUT",
      headers: { ...bearer(HOME_KEY), "content-type": "application/json" },
      body: JSON.stringify({ kind: "box", doors: [{ hash, may: "both" }], app_at: app }),
    });
    expect(openRes.status).toBe(204);

    // 503 from a DB fault on POST at a door carries ACAO and expose-headers.
    await runInDurableObject(mainStub(), (_obj, state) => {
      const orig = state.storage.sql.exec.bind(state.storage.sql);
      state.storage.sql.exec = ((q: string, ...a: unknown[]) => {
        if (q.startsWith("INSERT INTO frames")) {
          state.storage.sql.exec = orig;
          throw new Error("disk fault");
        }
        return orig(q, ...a);
      }) as SqlStorage["exec"];
    });
    const res503 = await SELF.fetch(`${URL_BASE}/v1/place/${place}`, {
      method: "POST",
      headers: { ...bearer(key), origin: app },
      body: makeFrame(makeHead(place, "to_mac", 0, 1)),
    });
    expect(res503.status).toBe(503);
    expect(res503.headers.get("access-control-allow-origin")).toBe(app);
    expect(res503.headers.get("access-control-expose-headers")).toBe("nonlinear");
    expect(res503.headers.get("nonlinear")).toBe("1");
    expect(await res503.text()).toBe("{}");

    // 429 from a daily-limit fault on GET after at a door carries ACAO too.
    await runInDurableObject(mainStub(), (obj, state) => {
      // Force top = null so selectFramesAfter queries SQLite.
      obj.load();
      const orig = state.storage.sql.exec.bind(state.storage.sql);
      state.storage.sql.exec = ((q: string, ...a: unknown[]) => {
        if (q.startsWith("SELECT series, n, bytes FROM frames")) {
          state.storage.sql.exec = orig;
          throw new Error("Exceeded allowed rows read in Durable Objects free tier.");
        }
        return orig(q, ...a);
      }) as SqlStorage["exec"];
    });
    const res429 = await SELF.fetch(`${URL_BASE}/v1/place/${place}/after/0/0`, {
      headers: { ...bearer(key), origin: app },
    });
    expect(res429.status).toBe(429);
    expect(res429.headers.get("access-control-allow-origin")).toBe(app);
    expect(res429.headers.get("access-control-expose-headers")).toBe("nonlinear");
    expect(res429.headers.get("nonlinear")).toBe("1");
  });

  it("more_pages_all_twelve_600kb_pieces_across_restarts", async () => {
    const place = hex64(1);
    const key = hex64(0xd4);
    expect((await openBox(place, [{ hash: await sha256Hex(key), may: "both" }])).status).toBe(204);

    // 12 pieces of 600,000 bytes (4 fit in one 4 * 614,400 answer, so 3 pages of 4).
    const allFrames = Array.from({ length: 12 }, (_, idx) =>
      makeFrameOfSize(makeHead(place, "to_phone", 1, idx + 1), 600_000, (idx + 1) & 0xff),
    );
    for (let start = 0; start < 12; start += 4) {
      const res = await exchange({}, allFrames.slice(start, start + 4));
      expect(res.status).toBe(200);
      await res.arrayBuffer();
    }

    // Pass 1: one cold start, then page through while awake (catches setting box.top when more=true).
    await hardStop();
    const awakeReceived: Uint8Array[] = [];
    const awakeMore: boolean[] = [];
    for (let afterN = 0, page = 0; page < 4; page++) {
      const res = await after(place, key, afterN === 0 ? 0 : 1, afterN);
      expect(res.status).toBe(200);
      const { first, frames } = unpackBundle<{ more: boolean }>(
        new Uint8Array(await res.arrayBuffer()),
      );
      awakeMore.push(first.more);
      awakeReceived.push(...frames);
      afterN += frames.length;
    }
    expect(awakeMore).toEqual([true, true, false, false]);
    expect(awakeReceived.length).toBe(12);

    // Pass 2: evict before every question so each page comes from a cold start.
    const received: Uint8Array[] = [];
    const seenMore: boolean[] = [];
    for (let afterN = 0, page = 0; page < 4; page++) {
      await hardStop();
      const res = await after(place, key, afterN === 0 ? 0 : 1, afterN);
      expect(res.status).toBe(200);
      const { first, frames } = unpackBundle<{ more: boolean }>(
        new Uint8Array(await res.arrayBuffer()),
      );
      seenMore.push(first.more);
      received.push(...frames);
      afterN += frames.length;
    }

    expect(seenMore).toEqual([true, true, false, false]);
    expect(received.length).toBe(12);
    for (let i = 0; i < 12; i++) {
      expect(awakeReceived[i]).toEqual(allFrames[i]);
      expect(received[i]).toEqual(allFrames[i]);
    }
  });

  it("only_cloudflares_own_words_mean_that_the_day_is_used_up", () => {
    const used = ["rows read", "rows written", "volume of requests", "duration"];
    for (const what of used) {
      expect(isDayUsedUp(new Error(`Exceeded allowed ${what} in Durable Objects free tier.`))).toBe(true);
    }
    const others = ["Durable Object is overloaded.", "D1 daily limit 1027", "Exceeded allowed memory", ""];
    for (const words of others) {
      expect(isDayUsedUp(new Error(words))).toBe(false);
    }
  });

  it("memory_matches_tables_after_fault_in_exchange", async () => {
    const place = hex64(1);
    const key = hex64(0xc4);
    expect((await openBox(place, [{ hash: await sha256Hex(key), may: "both" }])).status).toBe(204);

    // Helper: fail the next INSERT INTO frames once, then restore normal exec.
    const failOnceOnInsert = async (onInsertNumber: number) => {
      await runInDurableObject(mainStub(), (_obj, state) => {
        const orig = state.storage.sql.exec.bind(state.storage.sql);
        let count = 0;
        state.storage.sql.exec = ((q: string, ...a: unknown[]) => {
          if (q.startsWith("INSERT INTO frames")) {
            count++;
            if (count === onInsertNumber) {
              state.storage.sql.exec = orig;
              throw new Error("transient fault");
            }
          }
          return orig(q, ...a);
        }) as SqlStorage["exec"];
      });
    };

    // Case 1: send_again + failing step must NOT hide mail 14 in memory.
    const m14 = makeFrame(makeHead(place, "to_mac", 0, 14));
    expect((await putMail(place, key, m14)).status).toBe(200);
    await failOnceOnInsert(1);
    const f1 = await exchange(
      { send_again: [{ place, series: 0, n: 14 }] },
      [makeFrame(makeHead(place, "to_phone", 1, 1))],
    );
    expect(f1.status).toBe(503);
    expect(await f1.json()).toEqual({});
    const afterF1 = unpackBundle(new Uint8Array(await (await exchange()).arrayBuffer())).frames;
    expect(afterF1).toEqual([m14]);

    // Case 2: taken + failing step must NOT advance memory taken past DB.
    const m15 = makeFrame(makeHead(place, "to_mac", 0, 15));
    expect((await putMail(place, key, m15)).status).toBe(200);
    await failOnceOnInsert(1);
    const f2 = await exchange(
      { taken: [{ place, series: 0, n: 15 }] },
      [makeFrame(makeHead(place, "to_phone", 1, 2))],
    );
    expect(f2.status).toBe(503);
    expect(await f2.json()).toEqual({});
    // Repeating taken: 15 must now actually clear mail 14 and 15.
    const okTaken = await exchange({ taken: [{ place, series: 0, n: 15 }] });
    expect(okTaken.status).toBe(200);
    expect(unpackBundle(new Uint8Array(await okTaken.arrayBuffer())).frames).toEqual([]);
    const verifyEmpty = await exchange();
    expect(verifyEmpty.status).toBe(200);
    expect(unpackBundle(new Uint8Array(await verifyEmpty.arrayBuffer())).frames).toEqual([]);

    // Case 3: fresh whole + failing later step must NOT advance memory fresh past DB.
    const oldStep = makeFrame(makeHead(place, "to_phone", 1, 1));
    expect((await exchange({}, [oldStep])).status).toBe(200);
    const freshStep = makeFrame(makeHead(place, "to_phone", 2, 1, { fresh: true }));
    const failingStep = makeFrame(makeHead(place, "to_phone", 2, 2));
    await failOnceOnInsert(2);
    const f3 = await exchange({}, [freshStep, failingStep]);
    expect(f3.status).toBe(503);
    expect(await f3.json()).toEqual({});
    // Retrying the fresh whole must clear oldStep and persist fresh = (2, 1).
    const okFresh = await exchange({}, [freshStep]);
    expect(okFresh.status).toBe(200);
    await okFresh.arrayBuffer();
    const got = unpackBundle(new Uint8Array(await (await after(place, key, 0, 0)).arrayBuffer())).frames;
    expect(got).toEqual([freshStep]);
  });

  it("a_trickling_body_is_refused_after_timeout", async () => {
    const place = hex64(1);
    const key = hex64(0xc5);
    const strangerKey = hex64(0x99);
    expect((await openBox(place, [{ hash: await sha256Hex(key), may: "both" }])).status).toBe(204);

    await runInDurableObject(mainStub(), (obj) => {
      (obj as unknown as { bodyTimeoutMs: number }).bodyTimeoutMs = 150;
    });

    const tricklingStream = () =>
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array([1, 2, 3]));
        },
      });

    // Stranger trickling body -> same 404 after timeout instead of hanging.
    const tStart1 = Date.now();
    const resStranger = await SELF.fetch(`${URL_BASE}/v1/place/${place}`, {
      method: "POST",
      headers: bearer(strangerKey),
      body: tricklingStream(),
      duplex: "half",
    } as RequestInit);
    expect(resStranger.status).toBe(404);
    expect(await resStranger.text()).toBe("");
    expect(Date.now() - tStart1).toBeLessThan(20_000);

    // Authenticated trickling body -> 400 after timeout with plain English reason.
    const tStart2 = Date.now();
    const resAuth = await SELF.fetch(`${URL_BASE}/v1/place/${place}`, {
      method: "POST",
      headers: bearer(key),
      body: tricklingStream(),
      duplex: "half",
    } as RequestInit);
    expect(resAuth.status).toBe(400);
    expect(resAuth.headers.get("nonlinear")).toBe("1");
    expect(resAuth.headers.get("cache-control")).toBe("no-store");
    expect(await resAuth.json()).toEqual({ why: "It took too long to arrive. Send it again." });
    expect(Date.now() - tStart2).toBeLessThan(20_000);

    // Also verify Worker-side trickling body refusal finishes within the timeout.
    const { setWorkerBodyTimeoutMs } = await import("../src/boxes");
    setWorkerBodyTimeoutMs(150);
    try {
      const tStart3 = Date.now();
      const resWorker = await worker.fetch(
        new Request(`${URL_BASE}/v1/nothing`, {
          method: "POST",
          body: tricklingStream(),
          duplex: "half",
        } as RequestInit),
        env,
      );
      expect(resWorker.status).toBe(404);
      expect(await resWorker.text()).toBe("");
      expect(Date.now() - tStart3).toBeLessThan(20_000);
    } finally {
      setWorkerBodyTimeoutMs(60_000);
    }
  });

  it("mail_frame_count_is_capped_at_4096", async () => {
    const place = hex64(1);
    const key = hex64(0xc6);
    expect((await openBox(place, [{ hash: await sha256Hex(key), may: "both" }])).status).toBe(204);

    // Seed 4,096 small mail frames directly into SQLite (well under 6 MiB).
    const firstMail = makeFrame(makeHead(place, "to_mac", 0, 1), 8);
    await runInDurableObject(mainStub(), (_obj, state) => {
      state.storage.transactionSync(() => {
        for (let n = 1; n <= 4096; n++) {
          const f = n === 1 ? firstMail : makeFrame(makeHead(place, "to_mac", 0, n), 8);
          state.storage.sql.exec("INSERT INTO frames VALUES(?,1,0,?,0,?,1000)", place, n, f);
        }
      });
    });
    await hardStop();

    // 4,097th frame is refused with 507 {} and writes 0 rows.
    const { result: resFull, rows } = await measureRows(() =>
      putMail(place, key, makeFrame(makeHead(place, "to_mac", 0, 4097), 8)),
    );
    expect(resFull.status).toBe(507);
    expect(await resFull.json()).toEqual({});
    expect(rows.written).toBe(0);

    // Duplicate mark still gets "before".
    const dup = await putMail(place, key, firstMail);
    expect(dup.status).toBe(200);
    expect(await dup.json()).toEqual({ taken: "before" });

    // After freeing 1 mail frame, 4,097th fits.
    expect((await exchange({ taken: [{ place, series: 0, n: 1 }] })).status).toBe(200);
    const ok = await putMail(place, key, makeFrame(makeHead(place, "to_mac", 0, 4097), 8));
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ taken: "new" });
  });

  it("aborted_wait_ends_immediately_and_updates_looking", async () => {
    const t0 = 1_800_000_000_000;
    await setClock(t0);
    const place = hex64(1);
    const key = hex64(0xc7);
    const hash = await sha256Hex(key);
    expect((await openBox(place, [{ hash, may: "both" }])).status).toBe(204);

    await runInDurableObject(mainStub(), async (obj) => {
      const controller = new AbortController();
      const started = Date.now();
      const pending = obj.fetch(
        new Request(`${URL_BASE}/v1/place/${place}/after/0/0?wait=60&looking=1`, {
          headers: { "x-nl-hash": hash, "x-nl-home": "0" },
          signal: controller.signal,
        }),
      );
      // Wait for waiter to register inside this DO.
      await Promise.resolve();
      await Promise.resolve();
      controller.abort();
      const res = await pending;
      expect(res.status).toBe(200);
      expect(Date.now() - started).toBeLessThan(20_000);
    });

    // Looking expires 30s after the abort, not 90s.
    await setClock(t0 + 30_000);
    const ex = await exchange();
    expect(ex.status).toBe(200);
    const exBody = unpackBundle<{ looking: string[] }>(new Uint8Array(await ex.arrayBuffer()));
    expect(exBody.first.looking).toEqual([]);
  });

  const pausedStream = (bytes: Uint8Array) => {
    const split = Math.max(1, Math.floor(bytes.length / 2));
    let sentFirst!: () => void;
    const firstPulled = new Promise<void>((resolve) => {
      sentFirst = resolve;
    });
    let allowRest!: () => void;
    const restReady = new Promise<void>((resolve) => {
      allowRest = resolve;
    });
    let step = 0;
    const stream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        if (step === 0) {
          step = 1;
          controller.enqueue(bytes.subarray(0, split));
          sentFirst();
        } else if (step === 1) {
          step = 2;
          await restReady;
          controller.enqueue(bytes.subarray(split));
        } else {
          controller.close();
        }
      },
    });
    return { stream, firstPulled, allowRest };
  };

  const causeDoubleFault = async (place: string, failBoxReads: number) => {
    await runInDurableObject(mainStub(), (_obj, state) => {
      const orig = state.storage.sql.exec.bind(state.storage.sql);
      let failedInsert = false;
      let readsLeft = failBoxReads;
      state.storage.sql.exec = ((q: string, ...a: unknown[]) => {
        if (!failedInsert && q.startsWith("INSERT INTO frames")) {
          failedInsert = true;
          throw new Error("write fault");
        }
        if (failedInsert && readsLeft > 0 && q === "SELECT * FROM boxes") {
          readsLeft--;
          if (readsLeft === 0) {
            state.storage.sql.exec = orig;
          }
          throw new Error("read fault");
        }
        return orig(q, ...a);
      }) as SqlStorage["exec"];
    });
    const faulted = await exchange({}, [makeFrame(makeHead(place, "to_phone", 9, 1))]);
    expect(faulted.status).toBe(503);
    await faulted.arrayBuffer();
  };

  it("in_flight_delete_reloads_after_double_fault", async () => {
    const place = hex64(1);
    const key = hex64(0xe1);
    const hash = await sha256Hex(key);
    expect((await openBox(place, [{ hash, may: "both" }])).status).toBe(204);
    const last = makeFrame(makeHead(place, "to_phone", 1, 9));

    const downBody = pausedStream(last);
    const delDown = SELF.fetch(`${URL_BASE}/v1/place/${place}`, {
      method: "DELETE",
      headers: bearer(HOME_KEY),
      body: downBody.stream,
      duplex: "half",
    } as RequestInit);
    await downBody.firstPulled;
    await causeDoubleFault(place, 2);
    downBody.allowRest();
    const resDown = await delDown;
    expect(resDown.status).toBe(503);
    await resDown.arrayBuffer();

    const okBody = pausedStream(last);
    const delOk = SELF.fetch(`${URL_BASE}/v1/place/${place}`, {
      method: "DELETE",
      headers: bearer(HOME_KEY),
      body: okBody.stream,
      duplex: "half",
    } as RequestInit);
    await okBody.firstPulled;
    await causeDoubleFault(place, 1);
    okBody.allowRest();
    const resOk = await delOk;
    expect(resOk.status).toBe(204);
    await resOk.arrayBuffer();
    const mailAfterClose = await putMail(place, key, makeFrame(makeHead(place, "to_mac", 0, 1)));
    expect(mailAfterClose.status).toBe(404);
  });

  it("in_flight_exchange_reloads_after_double_fault", async () => {
    const place = hex64(2);
    const key = hex64(0xe2);
    const hash = await sha256Hex(key);
    expect((await openBox(place, [{ hash, may: "both" }])).status).toBe(204);
    const mail1 = makeFrame(makeHead(place, "to_mac", 0, 1));
    expect((await putMail(place, key, mail1)).status).toBe(200);
    const step1 = makeFrame(makeHead(place, "to_phone", 1, 1));
    const payload = packBundle({ taken: [{ place, series: 0, n: 1 }] }, [step1]);

    const downBody = pausedStream(payload);
    const exDown = SELF.fetch(`${URL_BASE}/v1/exchange`, {
      method: "POST",
      headers: bearer(HOME_KEY),
      body: downBody.stream,
      duplex: "half",
    } as RequestInit);
    await downBody.firstPulled;
    await causeDoubleFault(place, 2);
    downBody.allowRest();
    const resDown = await exDown;
    expect(resDown.status).toBe(503);
    await resDown.arrayBuffer();

    const okBody = pausedStream(payload);
    const exOk = SELF.fetch(`${URL_BASE}/v1/exchange`, {
      method: "POST",
      headers: bearer(HOME_KEY),
      body: okBody.stream,
      duplex: "half",
    } as RequestInit);
    await okBody.firstPulled;
    await causeDoubleFault(place, 1);
    okBody.allowRest();
    const resOk = await exOk;
    expect(resOk.status).toBe(200);
    const exBody = unpackBundle<{ not_taken: unknown[] }>(
      new Uint8Array(await resOk.arrayBuffer()),
    );
    expect(exBody.first.not_taken).toEqual([]);
    expect(exBody.frames).toEqual([]);
    const stepRes = await after(place, key);
    expect(stepRes.status).toBe(200);
    const gotSteps = unpackBundle(new Uint8Array(await stepRes.arrayBuffer())).frames;
    expect(gotSteps).toEqual([step1]);
  });

  it("in_flight_phone_mail_reloads_after_double_fault", async () => {
    const place = hex64(3);
    const key = hex64(0xe3);
    const hash = await sha256Hex(key);
    expect((await openBox(place, [{ hash, may: "both" }])).status).toBe(204);
    const mail1 = makeFrame(makeHead(place, "to_mac", 0, 1));

    const downBody = pausedStream(mail1);
    const putDown = SELF.fetch(`${URL_BASE}/v1/place/${place}`, {
      method: "POST",
      headers: bearer(key),
      body: downBody.stream,
      duplex: "half",
    } as RequestInit);
    await downBody.firstPulled;
    await causeDoubleFault(place, 2);
    downBody.allowRest();
    const resDown = await putDown;
    expect(resDown.status).toBe(503);
    await resDown.arrayBuffer();

    const okBody = pausedStream(mail1);
    const putOk = SELF.fetch(`${URL_BASE}/v1/place/${place}`, {
      method: "POST",
      headers: bearer(key),
      body: okBody.stream,
      duplex: "half",
    } as RequestInit);
    await okBody.firstPulled;
    await causeDoubleFault(place, 1);
    okBody.allowRest();
    const resOk = await putOk;
    expect(resOk.status).toBe(200);
    expect(await resOk.json()).toEqual({ taken: "new" });
  });

  it("in_flight_phone_wait_reloads_after_double_fault", async () => {
    const place = hex64(4);
    const key = hex64(0xe4);
    const hash = await sha256Hex(key);
    expect((await openBox(place, [{ hash, may: "both" }])).status).toBe(204);

    const waitDown = after(place, key, 0, 0, "?wait=1");
    await waitUntilWaiting(place);
    await causeDoubleFault(place, 2);
    const resDown = await waitDown;
    expect(resDown.status).toBe(503);
    await resDown.arrayBuffer();

    const waitOk = after(place, key, 0, 0, "?wait=1");
    await waitUntilWaiting(place);
    await causeDoubleFault(place, 1);
    const resOk = await waitOk;
    expect(resOk.status).toBe(200);
    await resOk.arrayBuffer();
  });

  it("counts_survive_when_reload_after_fault_also_fails", async () => {
    const t0 = 1_800_000_000_000;
    await setClock(t0);
    const place = hex64(1);
    const key = hex64(0xe5);
    const strangerKey = hex64(0x99);
    const hash = await sha256Hex(key);
    expect((await openBox(place, [{ hash, may: "both" }])).status).toBe(204);

    for (let i = 0; i < 5; i++) {
      const s = await after(place, strangerKey);
      expect(s.status).toBe(404);
      await s.arrayBuffer();
    }
    for (let i = 0; i < 2; i++) {
      const p = await after(place, key);
      expect(p.status).toBe(200);
      await p.arrayBuffer();
    }
    await setClock(t0 + 45_000);

    // Fail both the exchange write and the SELECT * FROM boxes inside reloadAfterFault.
    await runInDurableObject(mainStub(), (_obj, state) => {
      const orig = state.storage.sql.exec.bind(state.storage.sql);
      let failedWrite = false;
      state.storage.sql.exec = ((q: string, ...a: unknown[]) => {
        if (!failedWrite && q.startsWith("INSERT INTO frames")) {
          failedWrite = true;
          throw new Error("write fault");
        }
        if (failedWrite && q === "SELECT * FROM boxes") {
          state.storage.sql.exec = orig;
          throw new Error("reload read fault");
        }
        return orig(q, ...a);
      }) as SqlStorage["exec"];
    });
    const failed = await exchange({}, [makeFrame(makeHead(place, "to_phone", 1, 1))]);
    expect(failed.status).toBe(503);
    await failed.arrayBuffer();

    // Once storage recovers on the next call, higher counts must still be there.
    const ex = await exchange();
    expect(ex.status).toBe(200);
    const exBody = unpackBundle<{ strangers: number }>(new Uint8Array(await ex.arrayBuffer()));
    expect(exBody.first.strangers).toBe(5);

    const poll = await after(place, key);
    expect(poll.status).toBe(200);
    const pollBody = unpackBundle<{ home_at: number | null }>(
      new Uint8Array(await poll.arrayBuffer()),
    );
    expect(pollBody.first.home_at).toBe(t0 + 45_000);

    const aboutRes = await SELF.fetch(`${URL_BASE}/v1/about`, { headers: bearer(HOME_KEY) });
    expect(aboutRes.status).toBe(200);
    const about = (await aboutRes.json()) as { requests_today?: Record<string, number> };
    expect(about.requests_today?.[place]).toBe(3);
  });

  it("fault_just_after_midnight_keeps_new_day_counts", async () => {
    const midnightUtc = Math.floor(1_800_000_000_000 / DAY) * DAY;
    const place = hex64(1);
    const key = hex64(0xe6);
    const hash = await sha256Hex(key);

    // Day 1: open box, record 5 door polls, and flush Day 1's meta row 20s before midnight.
    await setClock(midnightUtc - 90_000);
    expect((await openBox(place, [{ hash, may: "both" }])).status).toBe(204);
    for (let i = 0; i < 5; i++) {
      const p = await after(place, key);
      expect(p.status).toBe(200);
      await p.arrayBuffer();
    }
    await setClock(midnightUtc - 20_000);
    const flushDay1 = await exchange();
    expect(flushDay1.status).toBe(200);
    await flushDay1.arrayBuffer();

    // Day 2, 5s after midnight (before meta can flush again): 1 poll, then an exchange fault.
    await setClock(midnightUtc + 5_000);
    const day2Poll = await after(place, key);
    expect(day2Poll.status).toBe(200);
    await day2Poll.arrayBuffer();

    await runInDurableObject(mainStub(), (_obj, state) => {
      const orig = state.storage.sql.exec.bind(state.storage.sql);
      state.storage.sql.exec = ((q: string, ...a: unknown[]) => {
        if (q.startsWith("INSERT INTO frames")) {
          state.storage.sql.exec = orig;
          throw new Error("after-midnight fault");
        }
        return orig(q, ...a);
      }) as SqlStorage["exec"];
    });
    const failed = await exchange({}, [makeFrame(makeHead(place, "to_phone", 1, 1))]);
    expect(failed.status).toBe(503);
    await failed.arrayBuffer();

    // Day 2 counts stay (1 door poll, not yesterday's 5) and advance to 2 on next door poll.
    const about1Res = await SELF.fetch(`${URL_BASE}/v1/about`, { headers: bearer(HOME_KEY) });
    expect(about1Res.status).toBe(200);
    const about1 = (await about1Res.json()) as { requests_today?: Record<string, number> };
    expect(about1.requests_today?.[place]).toBe(1);

    await setClock(midnightUtc + 50_000);
    const day2Poll2 = await after(place, key);
    expect(day2Poll2.status).toBe(200);
    await day2Poll2.arrayBuffer();

    // Persists across eviction with Day 2's count (2), not Day 1's (5).
    await hardStop();
    await setClock(midnightUtc + 60_000);
    const about2Res = await SELF.fetch(`${URL_BASE}/v1/about`, { headers: bearer(HOME_KEY) });
    expect(about2Res.status).toBe(200);
    const about2 = (await about2Res.json()) as { requests_today?: Record<string, number> };
    expect(about2.requests_today?.[place]).toBe(2);
  });

  it("database_size_shrinks_after_deleting_frames", async () => {
    const place1 = hex64(1);
    const place2 = hex64(2);
    const key1 = hex64(0xf1);
    const key2 = hex64(0xf2);
    const hash1 = await sha256Hex(key1);
    const hash2 = await sha256Hex(key2);
    expect((await openBox(place1, [{ hash: hash1, may: "both" }])).status).toBe(204);
    expect((await openBox(place2, [{ hash: hash2, may: "both" }])).status).toBe(204);

    const readDbSize = () =>
      runInDurableObject(mainStub(), (_obj, state) => state.storage.sql.databaseSize);

    const before = await readDbSize();

    // Fill ~10 MB across 20 frames of 500,000 bytes (10 in each box).
    for (let batch = 0; batch < 5; batch++) {
      const batchFrames: Uint8Array[] = [];
      for (let i = 0; i < 2; i++) {
        const n = batch * 2 + i + 1;
        batchFrames.push(makeFrameOfSize(makeHead(place1, "to_phone", 1, n), 500_000, n));
        batchFrames.push(makeFrameOfSize(makeHead(place2, "to_phone", 1, n), 500_000, n));
      }
      const res = await exchange({}, batchFrames);
      expect(res.status).toBe(200);
      await res.arrayBuffer();
    }

    const filled = await readDbSize();
    expect(filled).toBeGreaterThan(10_000_000);

    // Clear place1 via empty DELETE while place2 still holds ~5 MB.
    const delRes = await SELF.fetch(`${URL_BASE}/v1/place/${place1}`, {
      method: "DELETE",
      headers: bearer(HOME_KEY),
    });
    expect(delRes.status).toBe(204);
    await delRes.arrayBuffer();
    const afterHalf = await readDbSize();

    // Replace place2 with a tiny fresh whole.
    const tinyFresh = makeFrame(makeHead(place2, "to_phone", 2, 1, { fresh: true }), 64);
    const freshRes = await exchange({}, [tinyFresh]);
    expect(freshRes.status).toBe(200);
    await freshRes.arrayBuffer();
    const afterFresh = await readDbSize();

    // Fill ~5 MB of mail to the home and release it via taken in exchange.
    for (let n = 1; n <= 10; n++) {
      const mailFrame = makeFrameOfSize(makeHead(place2, "to_mac", 0, n), 500_000, n);
      const mailRes = await putMail(place2, key2, mailFrame);
      expect(mailRes.status).toBe(200);
      await mailRes.arrayBuffer();
    }
    const filledMail = await readDbSize();
    const takeRes = await exchange({ taken: [{ place: place2, series: 0, n: 10 }] });
    expect(takeRes.status).toBe(200);
    await takeRes.arrayBuffer();
    const afterTaken = await readDbSize();

    expect(before).toBeLessThan(65_536);
    expect(afterHalf).toBeLessThan(5_500_000);
    expect(afterFresh).toBeLessThan(65_536);
    expect(filledMail).toBeGreaterThan(5_000_000);
    expect(afterTaken).toBeLessThan(65_536);
  });
});
