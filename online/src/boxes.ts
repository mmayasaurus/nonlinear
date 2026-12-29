import { DurableObject } from "cloudflare:workers";

export interface Env {
  BOXES: DurableObjectNamespace<Boxes>;
  /** The fingerprint (SHA-256, 64 hex digits) of the home's key, never the key itself. */
  MAC_DOOR: string;
}

type DoorPermission = "take" | "put" | "both";
type Door = {
  hash: string;
  may: DoorPermission;
};
type Mark = [number, number];
type FrameHead = {
  mailbox: string;
  way: "to_phone" | "to_mac" | "to_all";
  series: number;
  n: number;
  piece: [number, number];
  fresh: boolean;
};
type LookingEntry = {
  active: number;
  ended: number;
};
type BoxState = {
  doors: Door[];
  until: number | null;
  closed: number | null;
  appAt: string | null;
  taken: Mark;
  fresh: Mark;
  top: Mark | null;
  mailLoaded: boolean;
  mailBytes: number;
  mailCount: number;
  looking: Map<string, LookingEntry>;
};
type BoxRow = {
  place: string;
  doors: ArrayBuffer;
  until: number | null;
  closed: number | null;
  app_at: string | null;
  taken_series: number;
  taken_n: number;
  fresh_series: number;
  fresh_n: number;
};
type MetaRow = {
  home_at: number | null;
  strangers: number;
  day_end: number;
  day_reqs: number;
  reqs: string;
  saved_at: number;
  day_saves: number;
};

const MAX_PIECE_BYTES = 614_400;
const MAX_WAITING_BYTES = 6_291_456;
const MAX_FRAMES = 4096;
const MAX_PLACES = 1000;
const MAX_STORED_BYTES = 536_870_912;
const MAX_BESIDE_BYTES = 1_048_576;
const MAX_TOGETHER_BYTES = 4 * MAX_PIECE_BYTES;
const MAX_PATIENCE_BYTES = MAX_TOGETHER_BYTES + MAX_BESIDE_BYTES;
const LOOKING_WINDOW_MS = 30_000;
const DAY_MS = 86_400_000;
const AFTER_MIDNIGHT_GRACE_MS = 3 * 3_600_000;
const META_FLUSH_INTERVAL_MS = 60_000;
const LEAST_SAVE_DELAY_MS = 5_000;
// So many saves a day come from the count of calls, however many calls strangers make. Those by time
// are on top: at most one a minute, and one more a minute for the home's last call.
const CALLS_PER_SAVE = 100;
const CALL_SAVES_PER_DAY = 1_000;
const BODY_TIMEOUT_MS = 60_000;
const MAX_WAIT_SECONDS = 60;
const MAX_SAFE_NUMBER = 9_007_199_254_740_991;
const REQUESTS_PER_DAY = 100_000;
const ROWS_PER_DAY = 100_000;

const HEX_64 = /^[0-9a-f]{64}$/;
const PLAIN_NUMBER = /^(?:0|[1-9][0-9]*)$/;
const DIGITS_ONLY = /^[0-9]+$/;
const ORIGIN_PATTERN = /^https?:\/\/([A-Za-z0-9.\-:\[\]]{1,299})$/;
const JSON_TOKENS = /"(?:\\.|[^"\\])*"|[{}\[\],:]|[^\s{}\[\],:]+/g;

// What Cloudflare says when the free allowance of a day is used up, for example "Exceeded allowed
// rows read in Durable Objects free tier." No page of theirs documents it. It stands word for word
// in reports from 2026 on community.cloudflare.com, for rows read, rows written, requests and time.
const DAY_USED_UP = /\bexceeded allowed\b.*\bdurable objects free tier\b/i;

const textEncoder = new TextEncoder();
// ignoreBOM: true keeps UTF-8 BOM bytes so JSON.parse rejects BOM-prefixed heads with 400.
const textDecoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const BASE_HEADERS: Record<string, string> = {
  nonlinear: "1",
  "cache-control": "no-store",
};

const CREATE_SCHEMA_SQL = [
  "CREATE TABLE IF NOT EXISTS boxes (",
  "  place TEXT PRIMARY KEY,",
  "  doors BLOB NOT NULL,",
  "  until INTEGER,",
  "  closed INTEGER,",
  "  app_at TEXT,",
  "  taken_series INTEGER NOT NULL,",
  "  taken_n INTEGER NOT NULL,",
  "  fresh_series INTEGER NOT NULL,",
  "  fresh_n INTEGER NOT NULL",
  ") WITHOUT ROWID;",
  "CREATE TABLE IF NOT EXISTS frames (",
  "  place TEXT NOT NULL,",
  "  way INTEGER NOT NULL,",
  "  series INTEGER NOT NULL,",
  "  n INTEGER NOT NULL,",
  "  fresh INTEGER NOT NULL,",
  "  bytes BLOB NOT NULL,",
  "  at INTEGER NOT NULL,",
  "  PRIMARY KEY (place, way, series, n)",
  ") WITHOUT ROWID;",
  "CREATE TABLE IF NOT EXISTS meta (",
  "  id INTEGER PRIMARY KEY,",
  "  home_at INTEGER,",
  "  strangers INTEGER NOT NULL,",
  "  day_end INTEGER NOT NULL,",
  "  day_reqs INTEGER NOT NULL,",
  "  reqs TEXT NOT NULL,",
  "  saved_at INTEGER NOT NULL,",
  "  day_saves INTEGER NOT NULL",
  ") WITHOUT ROWID",
].join("\n");

let workerBodyTimeoutMs = BODY_TIMEOUT_MS;

export function setWorkerBodyTimeoutMs(ms: number): void {
  workerBodyTimeoutMs = ms;
}

export function getWorkerBodyTimeoutMs(): number {
  return workerBodyTimeoutMs;
}

export function isHex64(value: unknown): value is string {
  return typeof value === "string" && HEX_64.test(value);
}

export function parseWholeNumber(text: string): number | null {
  if (!PLAIN_NUMBER.test(text)) {
    return null;
  }
  const value = Number(text);
  return value <= MAX_SAFE_NUMBER ? value : null;
}

/** Compares two 64-character hex strings without short-circuiting on the first mismatch. */
export function equalHash64(first: string, second: string): boolean {
  if (first.length !== 64 || second.length !== 64) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < 64; i++) {
    diff |= first.charCodeAt(i) ^ second.charCodeAt(i);
  }
  return diff === 0;
}

function isSafeInt(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function compareMarks(left: Mark, right: Mark): number {
  if (left[0] !== right[0]) {
    return left[0] - right[0];
  }
  return left[1] - right[1];
}

function nextMidnightUtc(now: number): number {
  return (Math.floor(now / DAY_MS) + 1) * DAY_MS;
}

/** How long the object stays awake to save its counts: at most one such save a minute. */
export function untilNextSave(savedAt: number, now: number): number {
  const left = savedAt + META_FLUSH_INTERVAL_MS - now;
  return Math.min(META_FLUSH_INTERVAL_MS, Math.max(LEAST_SAVE_DELAY_MS, left));
}

/** One of the numbers from 0 up to but not including `count`, each equally often. */
function anyBelow(count: number): number {
  const [chance] = crypto.getRandomValues(new Uint32Array(1));
  return Math.floor((chance! / 2 ** 32) * count);
}

export function empty404(): Response {
  return new Response(null, { status: 404, headers: BASE_HEADERS });
}

function empty204(extraHeaders?: Record<string, string>): Response {
  const headers = extraHeaders ? { ...BASE_HEADERS, ...extraHeaders } : BASE_HEADERS;
  return new Response(null, { status: 204, headers });
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...BASE_HEADERS, "content-type": "application/json" },
  });
}

function badRequest(why: string): Response {
  return jsonResponse({ why }, 400);
}

function binaryResponse(body: Uint8Array): Response {
  return new Response(body, {
    status: 200,
    headers: { ...BASE_HEADERS, "content-type": "application/octet-stream" },
  });
}

function applyCors(response: Response, allowedOrigin: string | null): Response {
  // Never reveal CORS headers on a 404 refusal.
  if (!allowedOrigin || response.status === 404) {
    return response;
  }
  const headers = new Headers(response.headers);
  headers.set("access-control-allow-origin", allowedOrigin);
  headers.set("access-control-expose-headers", "nonlinear");
  return new Response(response.body, { status: response.status, headers });
}

/** Whether this fault means that the free allowance of the day is used up. */
export function isDayUsedUp(error: unknown): boolean {
  let text = "";
  if (error instanceof Error) {
    text = error.message;
  } else if (typeof error === "string") {
    text = error;
  }
  return DAY_USED_UP.test(text);
}

/** Turns runtime or database errors into a carrier 429 or 503 without leaking fault details. */
export function errorResponse(error: unknown, now: number): Response {
  if (isDayUsedUp(error)) {
    const sinceMidnightUtc = ((now % DAY_MS) + DAY_MS) % DAY_MS;
    // Cloudflare's block can linger past midnight UTC; omit until for three hours so callers
    // ask again within an hour instead of waiting almost a full day.
    if (sinceMidnightUtc < AFTER_MIDNIGHT_GRACE_MS) {
      return jsonResponse({}, 429);
    }
    return jsonResponse({ until: nextMidnightUtc(now) }, 429);
  }
  return jsonResponse({}, 503);
}

/**
 * Reads a request body up to `most` bytes, draining extra bytes up to patience so the caller
 * receives the HTTP refusal instead of a reset connection. Stops after `timeoutMs`.
 */
async function readBody(
  request: Request,
  most: number,
  reportedMost = most,
  timeoutMs = BODY_TIMEOUT_MS,
): Promise<Uint8Array | Response> {
  if (!request.body) {
    return new Uint8Array(0);
  }
  const reader = request.body.getReader();
  const patienceLimit = Math.max(MAX_PATIENCE_BYTES, most);
  const chunks: Uint8Array[] = [];
  let total = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timedOut = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => {
      resolve("timeout");
    }, timeoutMs);
  });

  try {
    for (;;) {
      const next = await Promise.race([reader.read(), timedOut]);
      if (next === "timeout") {
        await reader.cancel().catch(() => {});
        return badRequest("It took too long to arrive. Send it again.");
      }
      if (next.done) {
        break;
      }
      total += next.value.byteLength;
      if (total > patienceLimit) {
        await reader.cancel().catch(() => {});
        return jsonResponse({ most: reportedMost }, 413);
      }
      if (total <= most) {
        chunks.push(next.value);
      } else {
        chunks.length = 0;
      }
    }
  } catch {
    return badRequest("Not all of it arrived. Send it again.");
  } finally {
    clearTimeout(timer);
  }

  if (total > most) {
    return jsonResponse({ most: reportedMost }, 413);
  }
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

export async function drain(request: Request, timeoutMs = workerBodyTimeoutMs): Promise<void> {
  if (request.body && !request.bodyUsed) {
    await readBody(request, 0, 0, timeoutMs);
  }
}

/** Parses and validates a frame's open JSON head, rejecting duplicate keys and float integers. */
function parseHead(bytes: Uint8Array): FrameHead | null {
  if (bytes.length < 2) {
    return null;
  }
  const headLength = (bytes[0]! << 8) | bytes[1]!;
  if (headLength > 1000 || bytes.length < 2 + headLength) {
    return null;
  }

  let headText: string;
  let parsed: unknown;
  try {
    headText = textDecoder.decode(bytes.subarray(2, 2 + headLength));
    parsed = JSON.parse(headText);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) {
    return null;
  }

  // JSON.parse accepts duplicate keys and float forms like 7.0; scan top-level tokens directly.
  const tokens = headText.match(JSON_TOKENS) ?? [];
  const seenKeys = new Set<string>();
  let depth = 0;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    if (token === "{" || token === "[") {
      depth++;
    } else if (token === "}" || token === "]") {
      depth--;
    } else if (depth === 1 && tokens[i + 1] === ":") {
      const key = JSON.parse(token) as string;
      if (seenKeys.has(key)) {
        return null;
      }
      if ((key === "v" || key === "series" || key === "n") && !PLAIN_NUMBER.test(tokens[i + 2] ?? "")) {
        return null;
      }
      if (key === "piece") {
        const firstPart = tokens[i + 3] ?? "";
        const secondPart = tokens[i + 5] ?? "";
        if (!PLAIN_NUMBER.test(firstPart) || !PLAIN_NUMBER.test(secondPart)) {
          return null;
        }
      }
      seenKeys.add(key);
    }
  }

  const { v, mailbox, way, series, n, piece, fresh } = parsed;
  if (v !== 1 || !isHex64(mailbox)) {
    return null;
  }
  if (way !== "to_phone" && way !== "to_mac" && way !== "to_all") {
    return null;
  }
  if (!isSafeInt(series) || series < 0 || series > MAX_SAFE_NUMBER) {
    return null;
  }
  if (!isSafeInt(n) || n < 1 || n > MAX_SAFE_NUMBER) {
    return null;
  }
  if (typeof fresh !== "boolean" || !Array.isArray(piece) || piece.length !== 2) {
    return null;
  }
  const [pieceIndex, pieceCount] = piece as [unknown, unknown];
  if (!isSafeInt(pieceIndex) || !isSafeInt(pieceCount)) {
    return null;
  }
  if (pieceIndex < 1 || pieceIndex > pieceCount || pieceCount > 65535 || pieceIndex > n) {
    return null;
  }
  return {
    mailbox,
    way,
    series,
    n,
    piece: [pieceIndex, pieceCount],
    fresh,
  };
}

function packBundle(first: unknown, frames: Uint8Array[]): Uint8Array {
  const parts = [textEncoder.encode(JSON.stringify(first)), ...frames];
  let totalBytes = 0;
  for (const part of parts) {
    totalBytes += 4 + part.length;
  }
  const output = new Uint8Array(totalBytes);
  const view = new DataView(output.buffer);
  let offset = 0;
  for (const part of parts) {
    view.setUint32(offset, part.length, false);
    output.set(part, offset + 4);
    offset += 4 + part.length;
  }
  return output;
}

type Unbundled = {
  first: Record<string, unknown>;
  frames: Uint8Array[];
  beside: number;
  frameBytes: number;
};

function unpackBundle(buffer: Uint8Array): Unbundled | null {
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const parts: Uint8Array[] = [];
  let offset = 0;
  while (offset < buffer.length) {
    if (offset + 4 > buffer.length || parts.length > MAX_FRAMES) {
      return null;
    }
    const partLength = view.getUint32(offset, false);
    if (offset + 4 + partLength > buffer.length) {
      return null;
    }
    parts.push(buffer.subarray(offset + 4, offset + 4 + partLength));
    offset += 4 + partLength;
  }
  const [head, ...frames] = parts;
  if (!head) {
    return null;
  }

  let first: unknown;
  try {
    first = JSON.parse(textDecoder.decode(head));
  } catch {
    return null;
  }
  if (!isRecord(first)) {
    return null;
  }

  let frameBytes = 0;
  for (const frame of frames) {
    frameBytes += frame.length;
  }
  return {
    first,
    frames,
    beside: buffer.length - frameBytes,
    frameBytes,
  };
}

function createBoxState(
  doors: Door[],
  until: number | null,
  closed: number | null,
  appAt: string | null,
  taken: Mark = [0, 0],
  fresh: Mark = [0, 0],
  top: Mark | null = null,
  mailLoaded = false,
): BoxState {
  return {
    doors,
    until,
    closed,
    appAt,
    taken,
    fresh,
    top,
    mailLoaded,
    mailBytes: 0,
    mailCount: 0,
    looking: new Map(),
  };
}

type MailMarkEntry = {
  place: string;
  mark: Mark;
};

function parseMarkList(value: unknown): MailMarkEntry[] | null {
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value)) {
    return null;
  }
  const entries: MailMarkEntry[] = [];
  for (const item of value) {
    if (!isRecord(item) || !isHex64(item.place) || !isSafeInt(item.series) || !isSafeInt(item.n)) {
      return null;
    }
    if (item.n < 0 || item.n > MAX_SAFE_NUMBER) {
      return null;
    }
    // Negative series are accepted and ignored to match the Rust carrier.
    if (item.series >= 0) {
      entries.push({ place: item.place, mark: [item.series, item.n] });
    }
  }
  return entries;
}

export class Boxes extends DurableObject<Env> {
  now: () => number = () => Date.now();
  databaseSize: () => number = () => this.sql.databaseSize;
  bodyTimeoutMs = BODY_TIMEOUT_MS;
  dayEnd = 0;
  dayReqs = 0;
  daySaves = 0;
  saveDelay = untilNextSave;

  private sql: SqlStorage;
  private boxes = new Map<string, BoxState>();
  private waiters = new Map<string, Set<() => void>>();
  private requestsByPlace = new Map<string, number>();
  private homeAt: number | null = null;
  private strangers = 0;
  /** The last place that got a turn. A sleep forgets it. */
  private lastPlace: string | null = null;
  private loaded = false;
  private preserveHigherCounts = false;
  private metaSavedAt = -Infinity;
  private metaDirty = false;
  private savedHomeAt: number | null = null;
  private unsavedCalls = 0;
  // Cloudflare says nothing before an object goes to sleep, and doesn't while a timer runs.
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private lookTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(CREATE_SCHEMA_SQL);
    this.load();
  }

  /** Reloads box metadata and the single meta row without scanning the frames table. */
  load(): void {
    const previousLooking = new Map<string, Map<string, LookingEntry>>();
    for (const [place, box] of this.boxes) {
      if (box.looking.size > 0) {
        previousLooking.set(place, box.looking);
      }
    }

    // Read both tables into locals first so a failed read never clears in-memory state.
    const nextBoxes = new Map<string, BoxState>();
    for (const row of this.sql.exec<BoxRow>("SELECT * FROM boxes")) {
      const doors = JSON.parse(textDecoder.decode(new Uint8Array(row.doors))) as Door[];
      const box = createBoxState(
        doors,
        row.until,
        row.closed,
        row.app_at,
        [row.taken_series, row.taken_n],
        [row.fresh_series, row.fresh_n],
        null,
        false,
      );
      const savedLooking = previousLooking.get(row.place);
      if (savedLooking) {
        box.looking = savedLooking;
      }
      nextBoxes.set(row.place, box);
    }

    let nextHomeAt: number | null = null;
    let nextStrangers = 0;
    let nextDayEnd = 0;
    let nextDayReqs = 0;
    let nextDaySaves = 0;
    let nextMetaSavedAt = -Infinity;
    let nextMetaDirty = false;
    const nextRequestsByPlace = new Map<string, number>();

    const meta = this.sql
      .exec<MetaRow>(
        "SELECT home_at, strangers, day_end, day_reqs, reqs, saved_at, day_saves FROM meta WHERE id = 1",
      )
      .toArray()[0];
    if (meta) {
      nextHomeAt = meta.home_at;
      nextStrangers = meta.strangers;
      nextDayEnd = meta.day_end;
      nextDayReqs = meta.day_reqs;
      nextDaySaves = meta.day_saves;
      nextMetaSavedAt = meta.saved_at;
      const counts = JSON.parse(meta.reqs) as Record<string, number>;
      for (const [place, count] of Object.entries(counts)) {
        if (nextBoxes.has(place)) {
          nextRequestsByPlace.set(place, count);
        }
      }
    }

    const nextSavedHomeAt = nextHomeAt;
    // Keep the higher in-memory counts after a fault even if an earlier reload also failed.
    if (this.preserveHigherCounts) {
      if (this.homeAt !== null && (nextHomeAt === null || this.homeAt > nextHomeAt)) {
        nextHomeAt = this.homeAt;
        nextMetaDirty = true;
      }
      if (this.strangers > nextStrangers) {
        nextStrangers = this.strangers;
        nextMetaDirty = true;
      }
      if (this.dayEnd > nextDayEnd) {
        nextDayEnd = this.dayEnd;
        nextDayReqs = this.dayReqs;
        nextDaySaves = this.daySaves;
        nextRequestsByPlace.clear();
        for (const [place, count] of this.requestsByPlace) {
          if (nextBoxes.has(place)) {
            nextRequestsByPlace.set(place, count);
          }
        }
        nextMetaDirty = true;
      } else if (this.dayEnd === nextDayEnd && this.dayEnd > 0) {
        nextDaySaves = Math.max(nextDaySaves, this.daySaves);
        if (this.dayReqs > nextDayReqs) {
          nextDayReqs = this.dayReqs;
          nextMetaDirty = true;
        }
        for (const [place, count] of this.requestsByPlace) {
          if (nextBoxes.has(place) && count > (nextRequestsByPlace.get(place) ?? 0)) {
            nextRequestsByPlace.set(place, count);
            nextMetaDirty = true;
          }
        }
      }
    }

    this.boxes = nextBoxes;
    this.requestsByPlace = nextRequestsByPlace;
    this.homeAt = nextHomeAt;
    this.savedHomeAt = nextSavedHomeAt;
    this.strangers = nextStrangers;
    this.dayEnd = nextDayEnd;
    this.dayReqs = nextDayReqs;
    this.daySaves = nextDaySaves;
    this.metaSavedAt = nextMetaSavedAt;
    this.metaDirty = nextMetaDirty;
    this.preserveHigherCounts = false;
    this.loaded = true;
  }

  private reloadAfterFault(): void {
    this.loaded = false;
    this.preserveHigherCounts = true;
    try {
      this.load();
    } catch {
      // Leave loaded false and preserveHigherCounts true so the next load recovers counts too.
    }
  }

  /** Loads mail count and bytes for one box by primary key prefix (place, way = 1). */
  private ensureMailCounts(place: string, box: BoxState): void {
    if (box.mailLoaded) {
      return;
    }
    const row = this.sql
      .exec<{ count: number; bytes: number }>(
        "SELECT COUNT(*) AS count, COALESCE(SUM(LENGTH(bytes)), 0) AS bytes " +
          "FROM frames WHERE place = ? AND way = 1",
        place,
      )
      .one();
    box.mailCount = row.count;
    box.mailBytes = row.bytes;
    box.mailLoaded = true;
  }

  /**
   * Saves the counts on a call with a right key, once a minute. `home_at` has a minute of its own,
   * so that a phone's calls can't leave it behind.
   */
  private flushMeta(now: number): void {
    const homeBehind = (this.homeAt ?? 0) - (this.savedHomeAt ?? 0) >= META_FLUSH_INTERVAL_MS;
    if (homeBehind || now - this.metaSavedAt >= META_FLUSH_INTERVAL_MS) {
      this.saveMeta(now);
    }
  }

  private saveMeta(now: number): void {
    if (!this.loaded || !this.metaDirty) {
      return;
    }
    try {
      this.sql.exec(
        "INSERT OR REPLACE INTO meta VALUES (1, ?, ?, ?, ?, ?, ?, ?)",
        this.homeAt,
        this.strangers,
        this.dayEnd,
        this.dayReqs,
        JSON.stringify(Object.fromEntries(this.requestsByPlace)),
        now,
        this.daySaves,
      );
    } catch {
      // Leave metaDirty true and metaSavedAt unchanged so finished work still answers ok and
      // the next call retries writing the meta row.
      return;
    }
    this.metaSavedAt = now;
    this.savedHomeAt = this.homeAt;
    this.metaDirty = false;
    this.unsavedCalls = 0;
    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
  }

  /**
   * Sees to it that a counted call outlasts a sleep: saves after every hundred, and else stays awake
   * until a minute after the last save. The home's own calls alone keep nothing awake.
   */
  private keepCount(now: number, isHome: boolean): void {
    this.metaDirty = true;
    this.unsavedCalls++;
    if (this.unsavedCalls % CALLS_PER_SAVE === 0 && this.daySaves < CALL_SAVES_PER_DAY) {
      this.daySaves++;
      this.saveMeta(now);
    } else if (!isHome && this.saveTimer === null) {
      this.saveTimer = setTimeout(() => {
        this.saveTimer = null;
        this.saveMeta(this.now());
      }, this.saveDelay(this.metaSavedAt, now));
    }
  }

  private beginDay(now: number): void {
    if (now >= this.dayEnd) {
      this.dayEnd = nextMidnightUtc(now);
      this.dayReqs = 0;
      this.daySaves = 0;
      this.requestsByPlace.clear();
      this.metaDirty = true;
    }
  }

  private hasPermission(box: BoxState, keyHash: string, need: "take" | "put" | "any"): boolean {
    return box.doors.some(
      (door) =>
        equalHash64(door.hash, keyHash) &&
        (need === "any" || door.may === "both" || door.may === need),
    );
  }

  private hasFrame(place: string, way: number, series: number, n: number): boolean {
    const rows = this.sql
      .exec(
        "SELECT 1 FROM frames WHERE place = ? AND way = ? AND series = ? AND n = ?",
        place,
        way,
        series,
        n,
      )
      .toArray();
    return rows.length > 0;
  }

  private deleteFrames(query: string, ...args: unknown[]): { count: number; bytes: number } {
    const rows = this.sql.exec<{ len: number }>(query, ...args).toArray();
    let bytes = 0;
    for (const row of rows) {
      bytes += row.len;
    }
    return { count: rows.length, bytes };
  }

  private wakeWaiters(place: string): void {
    const listeners = this.waiters.get(place);
    this.waiters.delete(place);
    if (!listeners) {
      return;
    }
    for (const notify of listeners) {
      notify();
    }
  }

  private rejectStranger(request: Request): Promise<Response> {
    const now = this.now();
    this.beginDay(now);
    this.strangers++;
    this.keepCount(now, false);
    return drain(request, this.bodyTimeoutMs).then(empty404);
  }

  /** Removes boxes whose explicit `until` time has passed. */
  private sweepExpired(now: number): void {
    // Reload before touching boxes if a concurrent fault left memory unloaded while we awaited.
    if (!this.loaded) {
      this.load();
    }
    for (const [place, box] of this.boxes) {
      if (box.until === null || box.until > now) {
        continue;
      }
      try {
        this.ctx.storage.transactionSync(() => {
          this.sql.exec("DELETE FROM frames WHERE place = ?", place);
          this.sql.exec("DELETE FROM boxes WHERE place = ?", place);
        });
      } catch (error) {
        this.reloadAfterFault();
        throw error;
      }
      this.boxes.delete(place);
      if (this.requestsByPlace.delete(place)) {
        this.metaDirty = true;
      }
      this.wakeWaiters(place);
    }
  }

  private countRequest(
    now: number,
    isHome: boolean,
    keyHash: string,
    place: string | null,
    kind: string,
  ): Response | null {
    this.beginDay(now);
    // Keep about, PUT, and DELETE open for the home so it can inspect and close a busy door.
    const isHomeEscape = isHome && (kind === "about" || kind === "PUT" || kind === "DELETE");
    if (this.dayReqs >= REQUESTS_PER_DAY && !isHomeEscape) {
      return jsonResponse({ until: this.dayEnd }, 429);
    }
    this.dayReqs++;
    if (place) {
      this.requestsByPlace.set(place, (this.requestsByPlace.get(place) ?? 0) + 1);
    } else if (kind === "about" && !isHome) {
      for (const [boxPlace, box] of this.boxes) {
        if (this.hasPermission(box, keyHash, "any")) {
          this.requestsByPlace.set(boxPlace, (this.requestsByPlace.get(boxPlace) ?? 0) + 1);
        }
      }
    }
    this.keepCount(now, isHome);
    return null;
  }

  override async fetch(request: Request): Promise<Response> {
    try {
      if (!this.loaded) {
        this.load();
      }
      return await this.handle(request);
    } catch (error) {
      await drain(request, this.bodyTimeoutMs).catch(() => {});
      // Before door auth succeeds, app_at is unknown, so no CORS header can be added here.
      return errorResponse(error, this.now());
    }
  }

  private async handle(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const segments = url.pathname.split("/").slice(1);
    const method = request.method;
    const keyHash = request.headers.get("x-nl-hash") ?? "";
    const isHome = request.headers.get("x-nl-home") === "1";
    const now = this.now();
    const place = segments[2] ?? "";
    this.sweepExpired(now);

    if (method === "OPTIONS") {
      return this.handlePreflight(request, place);
    }
    if (method === "GET" && segments[1] === "about") {
      return this.handleAbout(request, isHome, keyHash, now);
    }
    if (method === "PUT" || method === "DELETE" || (method === "POST" && segments[1] === "exchange")) {
      return this.handleHomeCall(request, method, place, keyHash, now);
    }
    return this.handleDoorCall(request, url, method, segments, place, isHome, keyHash, now);
  }

  private handlePreflight(request: Request, place: string): Response | Promise<Response> {
    const box = this.boxes.get(place);
    const origin = request.headers.get("origin");
    if (!box || !origin || box.appAt !== origin) {
      return this.rejectStranger(request);
    }
    return empty204({
      "access-control-allow-origin": origin,
      "access-control-allow-methods": "GET, POST",
      "access-control-allow-headers": "Authorization, Content-Type",
    });
  }

  private handleAbout(
    request: Request,
    isHome: boolean,
    keyHash: string,
    now: number,
  ): Response | Promise<Response> {
    if (isHome) {
      this.homeAt = now;
      this.metaDirty = true;
    } else {
      const knowsDoor = [...this.boxes.values()].some((box) =>
        this.hasPermission(box, keyHash, "any"),
      );
      if (!knowsDoor) {
        return this.rejectStranger(request);
      }
    }
    const limited = this.countRequest(now, isHome, keyHash, null, "about");
    if (limited) {
      return limited;
    }
    this.flushMeta(now);

    const extraHomeFields =
      isHome && this.requestsByPlace.size > 0
        ? { requests_today: Object.fromEntries(this.requestsByPlace) }
        : {};
    return jsonResponse({
      speaks: [1],
      program: "nonlinear-online",
      version: "0.1.0",
      parts: ["box", "app", "wait"],
      ...extraHomeFields,
      limits: {
        piece: MAX_PIECE_BYTES,
        frames: MAX_FRAMES,
        waiting: MAX_WAITING_BYTES,
        places: MAX_PLACES,
        lines: null,
        stored: MAX_STORED_BYTES,
        allowance: [
          { of: "requests", most: REQUESTS_PER_DAY, used: null, ends_at: this.dayEnd },
          { of: "rows", most: ROWS_PER_DAY, used: null, ends_at: this.dayEnd },
        ],
      },
    });
  }

  private async handleHomeCall(
    request: Request,
    method: string,
    place: string,
    keyHash: string,
    now: number,
  ): Promise<Response> {
    this.homeAt = now;
    this.metaDirty = true;
    const callKind = method === "POST" ? "exchange" : method;
    const limited = this.countRequest(now, true, keyHash, null, callKind);
    if (limited) {
      await drain(request, this.bodyTimeoutMs);
      return limited;
    }

    let response: Response;
    if (method === "PUT") {
      response = await this.openPlace(request, place);
    } else if (method === "DELETE") {
      response = await this.closePlace(request, place);
    } else {
      response = await this.exchange(request);
    }
    if (response.status === 200 || response.status === 204) {
      this.flushMeta(this.now());
    }
    return response;
  }

  private async handleDoorCall(
    request: Request,
    url: URL,
    method: string,
    segments: string[],
    place: string,
    isHome: boolean,
    keyHash: string,
    now: number,
  ): Promise<Response> {
    const need = method === "POST" ? "put" : "take";
    const box = this.boxes.get(place);
    if (!box || (need === "put" && box.closed !== null) || !this.hasPermission(box, keyHash, need)) {
      return this.rejectStranger(request);
    }

    const origin = request.headers.get("origin");
    const host = request.headers.get("host") ?? url.host;
    let allowedOrigin: string | null = null;
    if (origin !== null) {
      if (box.appAt !== null && origin === box.appAt) {
        allowedOrigin = origin;
      } else if (ORIGIN_PATTERN.exec(origin)?.[1] !== host) {
        return this.rejectStranger(request);
      }
    }

    try {
      const limited = this.countRequest(now, isHome, keyHash, place, need);
      if (limited) {
        await drain(request, this.bodyTimeoutMs);
        return applyCors(limited, allowedOrigin);
      }

      let response: Response;
      if (method === "POST") {
        response = await this.putMail(request, place, keyHash);
      } else {
        const fromMark: Mark = [parseWholeNumber(segments[4]!)!, parseWholeNumber(segments[5]!)!];
        response = await this.readAfter(request, url, place, fromMark, now, keyHash, box);
      }
      if (response.status === 200 || response.status === 204) {
        this.flushMeta(this.now());
      }
      return applyCors(response, allowedOrigin);
    } catch (error) {
      await drain(request, this.bodyTimeoutMs).catch(() => {});
      return applyCors(errorResponse(error, this.now()), allowedOrigin);
    }
  }

  private async openPlace(request: Request, place: string): Promise<Response> {
    const raw = await readBody(request, MAX_BESIDE_BYTES, MAX_BESIDE_BYTES, this.bodyTimeoutMs);
    if (raw instanceof Response) {
      return raw;
    }

    let body: unknown = null;
    try {
      body = JSON.parse(textDecoder.decode(raw));
    } catch {
      body = null;
    }
    if (!isRecord(body) || !Array.isArray(body.doors)) {
      return badRequest("That doesn't say how the place should be.");
    }
    if (body.kind !== "box") {
      return badRequest("This carrier has only boxes.");
    }

    const doorsValid = body.doors.every(
      (door) =>
        isRecord(door) &&
        isHex64(door.hash) &&
        (door.may === "take" || door.may === "put" || door.may === "both"),
    );
    if (!doorsValid || (body.until != null && !isSafeInt(body.until))) {
      return badRequest("That doesn't say how the place should be.");
    }
    if (body.app_at != null && (typeof body.app_at !== "string" || !ORIGIN_PATTERN.test(body.app_at))) {
      return badRequest("app_at isn't an address such as https://app.example.");
    }

    const doors: Door[] = (body.doors as Door[]).map((door) => ({
      hash: door.hash,
      may: door.may,
    }));
    const until = (body.until ?? null) as number | null;
    const appAt = (body.app_at ?? null) as string | null;
    const doorsBlob = textEncoder.encode(JSON.stringify(doors));

    this.sweepExpired(this.now());
    const existing = this.boxes.get(place);
    if (existing) {
      if (existing.closed !== null) {
        return badRequest("This place was closed. Open another one.");
      }
      this.sql.exec(
        "UPDATE boxes SET doors = ?, until = ?, app_at = ? WHERE place = ?",
        doorsBlob,
        until,
        appAt,
        place,
      );
      existing.doors = doors;
      existing.until = until;
      existing.appAt = appAt;
      for (const lookingKey of [...existing.looking.keys()]) {
        if (!this.hasPermission(existing, lookingKey, "take")) {
          existing.looking.delete(lookingKey);
        }
      }
      this.wakeWaiters(place);
      return empty204();
    }

    if (this.boxes.size >= MAX_PLACES) {
      return jsonResponse({}, 507);
    }
    this.sql.exec(
      "INSERT INTO boxes VALUES (?, ?, ?, NULL, ?, 0, 0, 0, 0)",
      place,
      doorsBlob,
      until,
      appAt,
    );
    const created = createBoxState(doors, until, null, appAt, [0, 0], [0, 0], [0, 0], true);
    this.boxes.set(place, created);
    return empty204();
  }

  private async closePlace(request: Request, place: string): Promise<Response> {
    const raw = await readBody(request, MAX_PIECE_BYTES, MAX_PIECE_BYTES, this.bodyTimeoutMs);
    if (raw instanceof Response) {
      return raw;
    }

    const lastHead = raw.length > 0 ? parseHead(raw) : null;
    if (raw.length > 0 && (!lastHead || lastHead.mailbox !== place || lastHead.way !== "to_phone")) {
      return badRequest("The last frame doesn't belong to this place.");
    }

    const at = this.now();
    this.sweepExpired(at);
    const box = this.boxes.get(place);
    // On an already-closed box, another frame changes nothing; an empty DELETE removes it.
    if (!box || (box.closed !== null && lastHead !== null)) {
      return empty204();
    }

    if (lastHead && this.databaseSize() + raw.length > MAX_STORED_BYTES) {
      const currentBytes = this.sql
        .exec<{ bytes: number }>(
          "SELECT COALESCE(SUM(LENGTH(bytes)), 0) AS bytes FROM frames WHERE place = ?",
          place,
        )
        .one().bytes;
      if (this.databaseSize() - currentBytes + raw.length > MAX_STORED_BYTES) {
        return jsonResponse({}, 507);
      }
    }

    try {
      this.ctx.storage.transactionSync(() => {
        this.sql.exec("DELETE FROM frames WHERE place = ?", place);
        if (lastHead) {
          this.sql.exec(
            "INSERT INTO frames VALUES (?, 0, ?, ?, ?, ?, ?)",
            place,
            lastHead.series,
            lastHead.n,
            lastHead.fresh ? 1 : 0,
            raw,
            at,
          );
          this.sql.exec("UPDATE boxes SET closed = ? WHERE place = ?", at, place);
        } else {
          this.sql.exec("DELETE FROM boxes WHERE place = ?", place);
        }
      });
    } catch (error) {
      this.reloadAfterFault();
      throw error;
    }

    if (lastHead) {
      box.closed = at;
      box.mailLoaded = true;
      box.mailBytes = 0;
      box.mailCount = 0;
      box.top = [lastHead.series, lastHead.n];
    } else {
      this.boxes.delete(place);
      if (this.requestsByPlace.delete(place)) {
        this.metaDirty = true;
      }
    }
    this.wakeWaiters(place);
    return empty204();
  }

  private async putMail(request: Request, place: string, keyHash: string): Promise<Response> {
    const raw = await readBody(request, MAX_PIECE_BYTES, MAX_PIECE_BYTES, this.bodyTimeoutMs);
    if (raw instanceof Response) {
      return raw;
    }

    const at = this.now();
    this.sweepExpired(at);
    // Re-check door permissions after awaiting the body in case the home revoked them mid-upload.
    const box = this.boxes.get(place);
    if (!box || box.closed !== null || !this.hasPermission(box, keyHash, "put")) {
      return this.rejectStranger(request);
    }

    const head = parseHead(raw);
    if (!head || head.mailbox !== place || head.way !== "to_mac") {
      return badRequest("That isn't a frame to the home for this place.");
    }
    if (
      compareMarks([head.series, head.n], box.taken) <= 0 ||
      this.hasFrame(place, 1, head.series, head.n)
    ) {
      return jsonResponse({ taken: "before" });
    }

    this.ensureMailCounts(place, box);
    if (
      box.mailCount >= MAX_FRAMES ||
      box.mailBytes + raw.length > MAX_WAITING_BYTES ||
      this.databaseSize() + raw.length > MAX_STORED_BYTES
    ) {
      return jsonResponse({}, 507);
    }

    this.sql.exec(
      "INSERT INTO frames VALUES (?, 1, ?, ?, ?, ?, ?)",
      place,
      head.series,
      head.n,
      head.fresh ? 1 : 0,
      raw,
      at,
    );
    box.mailCount++;
    box.mailBytes += raw.length;
    return jsonResponse({ taken: "new" });
  }

  private async exchange(request: Request): Promise<Response> {
    const raw = await readBody(
      request,
      MAX_PATIENCE_BYTES,
      MAX_TOGETHER_BYTES,
      this.bodyTimeoutMs,
    );
    if (raw instanceof Response) {
      return raw;
    }

    const uploaded = unpackBundle(raw);
    if (!uploaded) {
      return badRequest("That isn't a bundle, or a part of it is missing.");
    }
    if (uploaded.beside > MAX_BESIDE_BYTES || uploaded.frameBytes > MAX_TOGETHER_BYTES) {
      return jsonResponse({ most: MAX_TOGETHER_BYTES }, 413);
    }

    const takenList = parseMarkList(uploaded.first.taken);
    const sendAgainList = parseMarkList(uploaded.first.send_again);
    if (!takenList || !sendAgainList) {
      return badRequest("That isn't a bundle, or a part of it is missing.");
    }

    const at = this.now();
    const notTaken: Array<{ frame: number; why: string }> = [];
    const wokenPlaces = new Set<string>();
    this.sweepExpired(at);
    const baseSize = this.databaseSize();
    let netDelta = 0;

    try {
      this.ctx.storage.transactionSync(() => {
        netDelta -= this.applyTakenMarks(takenList);
        netDelta -= this.applySendAgainMarks(sendAgainList);
        this.applyOutgoingFrames(uploaded.frames, at, baseSize, netDelta, notTaken, wokenPlaces);
      });
    } catch (error) {
      this.reloadAfterFault();
      throw error;
    }

    for (const place of wokenPlaces) {
      this.wakeWaiters(place);
    }
    return this.buildExchangeResponse(at, notTaken);
  }

  private applyTakenMarks(takenList: MailMarkEntry[]): number {
    let freedBytes = 0;
    for (const entry of takenList) {
      const box = this.boxes.get(entry.place);
      if (!box || box.closed !== null || compareMarks(entry.mark, box.taken) <= 0) {
        continue;
      }
      const gone = this.deleteFrames(
        "DELETE FROM frames WHERE place = ? AND way = 1 AND (series, n) <= (?, ?) " +
          "RETURNING LENGTH(bytes) AS len",
        entry.place,
        entry.mark[0],
        entry.mark[1],
      );
      this.sql.exec(
        "UPDATE boxes SET taken_series = ?, taken_n = ? WHERE place = ?",
        entry.mark[0],
        entry.mark[1],
        entry.place,
      );
      box.taken = entry.mark;
      if (box.mailLoaded) {
        box.mailBytes -= gone.bytes;
        box.mailCount -= gone.count;
      }
      freedBytes += gone.bytes;
    }
    return freedBytes;
  }

  private applySendAgainMarks(sendAgainList: MailMarkEntry[]): number {
    let freedBytes = 0;
    for (const entry of sendAgainList) {
      const box = this.boxes.get(entry.place);
      if (!box || box.closed !== null) {
        continue;
      }
      const gone = this.deleteFrames(
        "DELETE FROM frames WHERE place = ? AND way = 1 AND series = ? AND n = ? " +
          "RETURNING LENGTH(bytes) AS len",
        entry.place,
        entry.mark[0],
        entry.mark[1],
      );
      if (box.mailLoaded) {
        box.mailBytes -= gone.bytes;
        box.mailCount -= gone.count;
      }
      freedBytes += gone.bytes;
    }
    return freedBytes;
  }

  private applyOutgoingFrames(
    frames: Uint8Array[],
    at: number,
    baseSize: number,
    initialDelta: number,
    notTaken: Array<{ frame: number; why: string }>,
    wokenPlaces: Set<string>,
  ): void {
    let netDelta = initialDelta;
    for (let index = 0; index < frames.length; index++) {
      const frame = frames[index]!;
      const head = parseHead(frame);
      const box = head ? this.boxes.get(head.mailbox) : undefined;
      if (!head || (box && box.closed === null && head.way !== "to_phone")) {
        notTaken.push({ frame: index, why: "misfit" });
        continue;
      }
      if (!box || box.closed !== null) {
        notTaken.push({ frame: index, why: "no_place" });
        continue;
      }
      const mark: Mark = [head.series, head.n];
      if (compareMarks(mark, box.fresh) < 0 || this.hasFrame(head.mailbox, 0, head.series, head.n)) {
        continue;
      }
      if (frame.length > MAX_PIECE_BYTES) {
        notTaken.push({ frame: index, why: "too_big" });
        continue;
      }
      if (Math.max(0, baseSize + netDelta) + frame.length > MAX_STORED_BYTES) {
        notTaken.push({ frame: index, why: "full" });
        continue;
      }

      this.sql.exec(
        "INSERT INTO frames VALUES (?, 0, ?, ?, ?, ?, ?)",
        head.mailbox,
        head.series,
        head.n,
        head.fresh ? 1 : 0,
        frame,
        at,
      );
      netDelta += frame.length;
      if (box.top !== null && compareMarks(mark, box.top) > 0) {
        box.top = mark;
      }
      if (head.fresh) {
        netDelta -= this.pruneBeforeFreshWhole(box, head);
      }
      wokenPlaces.add(head.mailbox);
    }
  }

  /** Clears older to_phone frames once every piece of a fresh whole is present and fresh. */
  private pruneBeforeFreshWhole(box: BoxState, head: FrameHead): number {
    const [pieceIndex, pieceCount] = head.piece;
    const firstN = head.n - pieceIndex + 1;
    const firstMark: Mark = [head.series, firstN];
    let isWholeComplete = true;

    if (pieceCount > 1) {
      const rows = this.sql
        .exec<{ n: number; fresh: number; headBytes: ArrayBuffer }>(
          "SELECT n, fresh, substr(bytes, 1, 1002) AS headBytes FROM frames " +
            "WHERE place = ? AND way = 0 AND series = ? AND n BETWEEN ? AND ?",
          head.mailbox,
          head.series,
          firstN,
          firstN + pieceCount - 1,
        )
        .toArray();
      isWholeComplete =
        rows.length === pieceCount &&
        rows.every((row) => {
          if (row.fresh !== 1) {
            return false;
          }
          const pieceHead = parseHead(new Uint8Array(row.headBytes));
          return (
            pieceHead !== null &&
            pieceHead.piece[0] === row.n - firstN + 1 &&
            pieceHead.piece[1] === pieceCount
          );
        });
    }

    if (!isWholeComplete || compareMarks(firstMark, box.fresh) <= 0) {
      return 0;
    }
    const gone = this.deleteFrames(
      "DELETE FROM frames WHERE place = ? AND way = 0 AND (series, n) < (?, ?) " +
        "RETURNING LENGTH(bytes) AS len",
      head.mailbox,
      head.series,
      firstN,
    );
    this.sql.exec(
      "UPDATE boxes SET fresh_series = ?, fresh_n = ? WHERE place = ?",
      head.series,
      firstN,
      head.mailbox,
    );
    box.fresh = firstMark;
    return gone.bytes;
  }

  private buildExchangeResponse(
    at: number,
    notTaken: Array<{ frame: number; why: string }>,
  ): Response {
    const sortedPlaces = [...this.boxes.keys()].sort();
    const turns: Array<{ place: string; queue: Array<{ series: number; n: number; len: number }> }> =
      [];

    for (const place of sortedPlaces) {
      const box = this.boxes.get(place)!;
      if (box.closed !== null || (box.mailLoaded && box.mailCount === 0)) {
        continue;
      }
      const queue = this.sql
        .exec<{ series: number; n: number; len: number }>(
          "SELECT series, n, LENGTH(bytes) AS len FROM frames " +
            "WHERE place = ? AND way = 1 ORDER BY series, n LIMIT ?",
          place,
          MAX_FRAMES + 1,
        )
        .toArray();
      if (queue.length === 0) {
        box.mailLoaded = true;
        box.mailCount = 0;
        box.mailBytes = 0;
      } else {
        turns.push({ place, queue });
      }
    }

    // Begin just after the last place that got a turn. After a sleep, chance picks among those with
    // mail, so that each gets one even if every exchange wakes the object anew.
    const { lastPlace } = this;
    const skip =
      lastPlace === null
        ? anyBelow(turns.length)
        : turns.findIndex((turn) => turn.place > lastPlace);
    if (skip > 0) {
      turns.push(...turns.splice(0, skip));
    }

    const mail: Uint8Array[] = [];
    let totalBytes = 0;
    let more = false;
    while (turns.length > 0) {
      const turn = turns.shift()!;
      const nextItem = turn.queue.shift()!;
      if (mail.length === MAX_FRAMES || (totalBytes + nextItem.len > MAX_TOGETHER_BYTES && mail.length > 0)) {
        more = true;
        break;
      }
      totalBytes += nextItem.len;
      this.lastPlace = turn.place;
      const frameRow = this.sql
        .exec<{ bytes: ArrayBuffer }>(
          "SELECT bytes FROM frames WHERE place = ? AND way = 1 AND series = ? AND n = ?",
          turn.place,
          nextItem.series,
          nextItem.n,
        )
        .one();
      mail.push(new Uint8Array(frameRow.bytes));
      if (turn.queue.length > 0) {
        turns.push(turn);
      }
    }

    const lookingPlaces = sortedPlaces.filter((place) => {
      const box = this.boxes.get(place)!;
      return [...box.looking.values()].some(
        (entry) => entry.active > 0 || entry.ended + LOOKING_WINDOW_MS > at,
      );
    });
    return binaryResponse(
      packBundle(
        {
          now: at,
          looking: lookingPlaces,
          strangers: this.strangers,
          not_taken: notTaken,
          more,
        },
        mail,
      ),
    );
  }

  private async readAfter(
    request: Request,
    url: URL,
    place: string,
    fromMark: Mark,
    now: number,
    keyHash: string,
    initialBox: BoxState,
  ): Promise<Response> {
    const rawWait = url.searchParams.get("wait") ?? "";
    const waitSeconds = DIGITS_ONLY.test(rawWait) ? Math.min(Number(rawWait), MAX_WAIT_SECONDS) : 0;
    const waitEnd = now + waitSeconds * 1000;

    let lookingEntry: LookingEntry | null = null;
    if (url.searchParams.get("looking") === "1") {
      lookingEntry = initialBox.looking.get(keyHash) ?? { active: 0, ended: 0 };
      initialBox.looking.set(keyHash, lookingEntry);
      lookingEntry.active++;
    } else {
      initialBox.looking.delete(keyHash);
    }

    try {
      for (;;) {
        const at = this.now();
        this.sweepExpired(at);
        const box = this.boxes.get(place);
        if (!box || !this.hasPermission(box, keyHash, "take")) {
          return this.rejectStranger(request);
        }

        const { frames, more } = this.selectFramesAfter(place, box, fromMark);
        if (frames.length > 0 || at >= waitEnd || request.signal.aborted) {
          return binaryResponse(packBundle({ now: at, home_at: this.homeAt, more }, frames));
        }

        // Stop waiting at once if the runtime delivers abort on request.signal. Local workerd
        // and wrangler dev do not propagate client disconnects to DO request.signal, so the
        // timer still bounds every wait to at most the requested duration (up to 60 seconds).
        const stopAt = box.until !== null ? Math.min(waitEnd, box.until) : waitEnd;
        await this.waitForChange(request, place, Math.max(0, stopAt - at));
      }
    } finally {
      if (lookingEntry) {
        lookingEntry.active--;
        lookingEntry.ended = this.now();
        // Who is looking is only in memory, so stay awake as long as it counts.
        clearTimeout(this.lookTimer);
        this.lookTimer = setTimeout(() => {
          this.lookTimer = null;
        }, LOOKING_WINDOW_MS);
      }
    }
  }

  private selectFramesAfter(
    place: string,
    box: BoxState,
    fromMark: Mark,
  ): { frames: Uint8Array[]; more: boolean } {
    const frames: Uint8Array[] = [];
    let more = false;
    if (box.closed !== null) {
      const last = this.sql
        .exec<{ bytes: ArrayBuffer }>(
          "SELECT bytes FROM frames WHERE place = ? AND way = 0 LIMIT 1",
          place,
        )
        .toArray()[0];
      if (last) {
        frames.push(new Uint8Array(last.bytes));
      }
      return { frames, more };
    }

    if (box.top !== null && compareMarks(fromMark, box.top) >= 0) {
      return { frames, more };
    }

    const cursor = this.sql.exec<{ series: number; n: number; bytes: ArrayBuffer }>(
      "SELECT series, n, bytes FROM frames " +
        "WHERE place = ? AND way = 0 AND (series, n) > (?, ?) ORDER BY series, n",
      place,
      fromMark[0],
      fromMark[1],
    );
    let totalBytes = 0;
    let highestMark: Mark | null = null;
    for (let row = cursor.next(); !row.done; row = cursor.next()) {
      const frame = new Uint8Array(row.value.bytes);
      totalBytes += frame.length;
      if (frames.length === MAX_FRAMES || (totalBytes > MAX_TOGETHER_BYTES && frames.length > 0)) {
        more = true;
        cursor.close();
        break;
      }
      highestMark = [row.value.series, row.value.n];
      frames.push(frame);
    }

    if (!more) {
      if (highestMark !== null) {
        if (box.top === null || compareMarks(highestMark, box.top) > 0) {
          box.top = highestMark;
        }
      } else if (box.top === null) {
        box.top = fromMark;
      }
    }
    return { frames, more };
  }

  private waitForChange(request: Request, place: string, delayMs: number): Promise<void> {
    return new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        request.signal.removeEventListener("abort", done);
        this.waiters.get(place)?.delete(done);
        resolve();
      };
      const timer = setTimeout(done, delayMs);
      request.signal.addEventListener("abort", done, { once: true });
      let listeners = this.waiters.get(place);
      if (!listeners) {
        listeners = new Set();
        this.waiters.set(place, listeners);
      }
      listeners.add(done);
    });
  }
}
