import { DurableObject } from "cloudflare:workers";

export interface Env { BOXES: DurableObjectNamespace<Boxes>; MAC_DOOR: string; }
type Door = { hash: string; may: "take" | "put" | "both" };
type Mark = [number, number];
type Head = { mailbox: string; way: "to_phone" | "to_mac" | "to_all"; series: number; n: number; piece: Mark; fresh: boolean };
type Box = { doors: Door[]; until: number | null; closed: number | null; appAt: string | null; taken: Mark; fresh: Mark; top: Mark; mail: number; down: number; looking: Map<string, { active: number; ended: number }> };
const PIECE = 614_400, WAITING = 6_291_456, FRAMES = 4096, PLACES = 1000, STORED = 536_870_912, BESIDE = 1_048_576;
const TOGETHER = 4 * PIECE, PATIENCE = TOGETHER + BESIDE, LOOKED = 30_000, CLOSED_FOR = 30 * 86_400_000, DAY = 86_400_000;
const WAIT_MOST = 60, NUM = 9_007_199_254_740_991, REQS_DAY = 100_000, ROWS_DAY = 100_000;
const HEX64 = /^[0-9a-f]{64}$/, PLAIN = /^(?:0|[1-9][0-9]*)$/, DIGITS = /^[0-9]+$/;
const ORIGIN = /^https?:\/\/([A-Za-z0-9.\-:\[\]]{1,299})$/, TOK = /"(?:\\.|[^"\\])*"|[{}\[\],:]|[^\s{}\[\],:]+/g;
const enc = new TextEncoder(), dec = new TextDecoder("utf-8", { fatal: true }), BASE: Record<string, string> = { nonlinear: "1", "cache-control": "no-store" };
export const isHex64 = (s: unknown): s is string => typeof s === "string" && HEX64.test(s);
export const parseNum = (s: string): number | null => (PLAIN.test(s) && Number(s) <= NUM ? Number(s) : null);
export const eq64 = (a: string, b: string) => { if (a.length !== 64 || b.length !== 64) return false; let d = 0; for (let i = 0; i < 64; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const isInt = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const cmp = (a: Mark, b: Mark) => (a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1]);
export const empty404 = () => new Response(null, { status: 404, headers: BASE });
const noBody = (extra?: Record<string, string>) => new Response(null, { status: 204, headers: extra ? { ...BASE, ...extra } : BASE });
const jsonRes = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...BASE, "content-type": "application/json" } });
const bad = (why: string) => jsonRes({ why }, 400);
const binRes = (body: Uint8Array) => new Response(body, { status: 200, headers: { ...BASE, "content-type": "application/octet-stream" } });
const withCors = (res: Response, o: string | null) => {
  if (!o || res.status === 404) return res;
  const h = new Headers(res.headers); h.set("access-control-allow-origin", o); h.set("access-control-expose-headers", "nonlinear");
  return new Response(res.body, { status: res.status, headers: h });
};

async function readBody(req: Request, most: number, report = most): Promise<Uint8Array | Response> {
  if (!req.body) return new Uint8Array(0);
  const rd = req.body.getReader(), lim = Math.max(PATIENCE, most), parts: Uint8Array[] = []; let total = 0;
  try {
    for (let r = await rd.read(); !r.done; r = await rd.read()) {
      total += r.value.byteLength;
      if (total > lim) { await rd.cancel().catch(() => {}); return jsonRes({ most: report }, 413); }
      if (total <= most) parts.push(r.value); else parts.length = 0;
    }
  } catch { return bad("Not all of it arrived. Send it again."); }
  if (total > most) return jsonRes({ most: report }, 413);
  const out = new Uint8Array(total); for (let off = 0, i = 0; i < parts.length; i++) { out.set(parts[i]!, off); off += parts[i]!.byteLength; }
  return out;
}
export const drain = async (req: Request) => { if (req.body && !req.bodyUsed) await readBody(req, 0); };

function parseHead(b: Uint8Array): Head | null {
  const len = b.length >= 2 ? (b[0]! << 8) | b[1]! : 1001;
  if (len > 1000 || b.length < 2 + len) return null;
  let s: string, h: unknown; try { s = dec.decode(b.subarray(2, 2 + len)); h = JSON.parse(s); } catch { return null; }
  if (!isObj(h)) return null;
  const toks = s.match(TOK) ?? [], seen = new Set<string>();
  for (let i = 0, d = 0; i < toks.length; i++) {
    const t = toks[i]!; if (t === "{" || t === "[") d++; else if (t === "}" || t === "]") d--;
    else if (d === 1 && toks[i + 1] === ":") {
      const k = JSON.parse(t) as string;
      if (seen.has(k) || (/^(v|series|n)$/.test(k) && !PLAIN.test(toks[i + 2] ?? "")) || (k === "piece" && (!PLAIN.test(toks[i + 3] ?? "") || !PLAIN.test(toks[i + 5] ?? "")))) return null;
      seen.add(k);
    }
  }
  const { v, mailbox, way, series, n, piece, fresh } = h, [p, of] = Array.isArray(piece) && piece.length === 2 ? (piece as [unknown, unknown]) : [-1, -1];
  return v === 1 && isHex64(mailbox) && (way === "to_phone" || way === "to_mac" || way === "to_all") && isInt(series) && series >= 0 && series <= NUM && isInt(n) && n >= 1 && n <= NUM && typeof fresh === "boolean" && isInt(p) && isInt(of) && p >= 1 && p <= of && of <= 65535 && p <= n ? { mailbox, way, series, n, piece: [p, of], fresh } : null;
}

function bundle(first: unknown, frames: Uint8Array[]): Uint8Array {
  const parts = [enc.encode(JSON.stringify(first)), ...frames], out = new Uint8Array(parts.reduce((s, p) => s + 4 + p.length, 0)), view = new DataView(out.buffer);
  for (let off = 0, i = 0; i < parts.length; i++) { view.setUint32(off, parts[i]!.length, false); out.set(parts[i]!, off + 4); off += 4 + parts[i]!.length; }
  return out;
}

function unbundle(buf: Uint8Array) {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength), parts: Uint8Array[] = [];
  for (let off = 0; off < buf.length; ) {
    if (off + 4 > buf.length || parts.length > FRAMES) return null;
    const len = view.getUint32(off, false); if (off + 4 + len > buf.length) return null;
    parts.push(buf.subarray(off + 4, off + 4 + len)); off += 4 + len;
  }
  let first: unknown; try { first = parts.length ? JSON.parse(dec.decode(parts[0]!)) : null; } catch { return null; }
  if (!isObj(first)) return null;
  const frames = parts.slice(1), frameBytes = frames.reduce((s, f) => s + f.length, 0);
  return { first, frames, beside: buf.length - frameBytes, frameBytes };
}

const makeBox = (doors: Door[], until: number | null, closed: number | null, appAt: string | null, taken: Mark = [0, 0], fresh: Mark = [0, 0]): Box =>
  ({ doors, until, closed, appAt, taken, fresh, top: [0, 0], mail: 0, down: 0, looking: new Map() });
export class Boxes extends DurableObject<Env> {
  now: () => number = () => Date.now();
  private sql: SqlStorage; private boxes = new Map<string, Box>(); private waiters = new Map<string, Set<() => void>>(); private reqs = new Map<string, number>();
  private stored = 0; private homeAt: number | null = null; private strangers = 0; private lastPlace = ""; dayEnd = 0; dayReqs = 0;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env); this.sql = ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS boxes(place TEXT PRIMARY KEY,doors BLOB NOT NULL,until INTEGER,closed INTEGER,app_at TEXT,taken_series INTEGER NOT NULL,taken_n INTEGER NOT NULL,fresh_series INTEGER NOT NULL,fresh_n INTEGER NOT NULL) WITHOUT ROWID;CREATE TABLE IF NOT EXISTS frames(place TEXT NOT NULL,way INTEGER NOT NULL,series INTEGER NOT NULL,n INTEGER NOT NULL,fresh INTEGER NOT NULL,bytes BLOB NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(place,way,series,n)) WITHOUT ROWID");
    for (const r of this.sql.exec<{ place: string; doors: ArrayBuffer; until: number | null; closed: number | null; app_at: string | null; taken_series: number; taken_n: number; fresh_series: number; fresh_n: number }>("SELECT * FROM boxes"))
      this.boxes.set(r.place, makeBox(JSON.parse(dec.decode(new Uint8Array(r.doors))) as Door[], r.until, r.closed, r.app_at, [r.taken_series, r.taken_n], [r.fresh_series, r.fresh_n]));
    for (const r of this.sql.exec<{ place: string; way: number; b: number }>("SELECT place,way,SUM(LENGTH(bytes)) AS b FROM frames GROUP BY place,way")) { const b = this.boxes.get(r.place); if (b) { if (r.way === 1) b.mail = r.b; else b.down = r.b; this.stored += r.b; } }
    for (const [p, b] of this.boxes) if (b.closed === null && b.down > 0) { const t = this.sql.exec<{ series: number; n: number }>("SELECT series,n FROM frames WHERE place=? AND way=0 ORDER BY series DESC,n DESC LIMIT 1", p).toArray()[0]; if (t) b.top = [t.series, t.n]; }
  }
  private may = (b: Box, hash: string, need: "take" | "put" | "any") => b.doors.some((d) => eq64(d.hash, hash) && (need === "any" || d.may === "both" || d.may === need));
  private has = (p: string, w: number, s: number, n: number) => this.sql.exec("SELECT 1 FROM frames WHERE place=? AND way=? AND series=? AND n=?", p, w, s, n).toArray().length > 0;
  private del = (q: string, ...a: unknown[]) => this.sql.exec<{ l: number }>(q, ...a).toArray().reduce((s, r) => s + r.l, 0);
  private wake = (p: string) => { const s = this.waiters.get(p); this.waiters.delete(p); s?.forEach((fn) => fn()); };
  private stranger = (req: Request) => { this.strangers++; return drain(req).then(empty404); };
  private sweep(now: number) {
    for (const [p, b] of this.boxes) if ((b.until !== null && b.until <= now) || (b.closed !== null && b.closed + CLOSED_FOR <= now)) {
      this.sql.exec("DELETE FROM frames WHERE place=?", p); this.sql.exec("DELETE FROM boxes WHERE place=?", p);
      this.stored -= b.mail + b.down; this.boxes.delete(p); this.reqs.delete(p); this.wake(p);
    }
  }
  private count(now: number, isHome: boolean, hash: string, place: string | null, kind: string): Response | null {
    if (now >= this.dayEnd) { this.dayEnd = (Math.floor(now / DAY) + 1) * DAY; this.dayReqs = 0; this.reqs.clear(); }
    if (this.dayReqs >= REQS_DAY && !(isHome && (kind === "about" || kind === "PUT" || kind === "DELETE"))) return jsonRes({ until: this.dayEnd }, 429);
    this.dayReqs++;
    if (place) this.reqs.set(place, (this.reqs.get(place) ?? 0) + 1);
    else if (kind === "about" && !isHome) for (const [p, b] of this.boxes) if (this.may(b, hash, "any")) this.reqs.set(p, (this.reqs.get(p) ?? 0) + 1);
    return null;
  }
  override async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url), seg = url.pathname.split("/").slice(1), m = req.method;
    const hash = req.headers.get("x-nl-hash") ?? "", isHome = req.headers.get("x-nl-home") === "1", now = this.now(), place = seg[2] ?? "";
    this.sweep(now);
    if (m === "OPTIONS") {
      const box = this.boxes.get(place), o = req.headers.get("origin");
      return !box || !o || box.appAt !== o ? this.stranger(req) : noBody({ "access-control-allow-origin": o, "access-control-allow-methods": "GET, POST", "access-control-allow-headers": "Authorization, Content-Type" });
    }
    if (m === "GET" && seg[1] === "about") {
      if (isHome) this.homeAt = now; else if (![...this.boxes.values()].some((b) => this.may(b, hash, "any"))) return this.stranger(req);
      const lim = this.count(now, isHome, hash, null, "about"); if (lim) return lim;
      return jsonRes({ speaks: [1], program: "nonlinear-online", version: "0.1.0", parts: ["box", "app", "wait"], ...(isHome && this.reqs.size ? { requests_today: Object.fromEntries(this.reqs) } : {}), limits: { piece: PIECE, frames: FRAMES, waiting: WAITING, places: PLACES, lines: null, stored: STORED, allowance: [{ of: "requests", most: REQS_DAY, used: null, ends_at: this.dayEnd }, { of: "rows", most: ROWS_DAY, used: null, ends_at: this.dayEnd }] } });
    }
    if (m === "PUT" || m === "DELETE" || (m === "POST" && seg[1] === "exchange")) {
      this.homeAt = now; const lim = this.count(now, true, hash, null, m === "POST" ? "exchange" : m);
      if (lim) { await drain(req); return lim; }
      return m === "PUT" ? this.open(req, place) : m === "DELETE" ? this.close(req, place) : this.exchange(req);
    }
    const need = m === "POST" ? "put" : "take", box = this.boxes.get(place), o = req.headers.get("origin");
    if (!box || (need === "put" && box.closed !== null) || !this.may(box, hash, need)) return this.stranger(req);
    const cors = o === null ? null : box.appAt !== null && o === box.appAt ? o : ORIGIN.exec(o)?.[1] === (req.headers.get("host") ?? url.host) ? null : "bad";
    if (cors === "bad") return this.stranger(req);
    const lim = this.count(now, isHome, hash, place, need); if (lim) { await drain(req); return withCors(lim, cors); }
    return withCors(m === "POST" ? await this.putMail(req, place, hash) : await this.after(req, url, place, [parseNum(seg[4]!)!, parseNum(seg[5]!)!], now, hash, box), cors);
  }
  private async open(req: Request, place: string): Promise<Response> {
    const raw = await readBody(req, BESIDE); if (raw instanceof Response) return raw;
    let body: unknown; try { body = JSON.parse(dec.decode(raw)); } catch { body = null; }
    if (!isObj(body) || !Array.isArray(body.doors)) return bad("That doesn't say how the place should be.");
    if (body.kind !== "box") return bad("This carrier has only boxes.");
    if (!body.doors.every((d) => isObj(d) && isHex64(d.hash) && (d.may === "take" || d.may === "put" || d.may === "both")) || (body.until != null && !isInt(body.until))) return bad("That doesn't say how the place should be.");
    if (body.app_at != null && (typeof body.app_at !== "string" || !ORIGIN.test(body.app_at))) return bad("app_at isn't an address such as https://app.example.");
    const doors = (body.doors as Door[]).map((d) => ({ hash: d.hash, may: d.may })), until = (body.until ?? null) as number | null, appAt = (body.app_at ?? null) as string | null;
    this.sweep(this.now()); const cur = this.boxes.get(place);
    if (cur) {
      if (cur.closed !== null) return bad("This place was closed. Open another one.");
      this.sql.exec("UPDATE boxes SET doors=?,until=?,app_at=? WHERE place=?", enc.encode(JSON.stringify(doors)), until, appAt, place);
      cur.doors = doors; cur.until = until; cur.appAt = appAt;
      for (const k of [...cur.looking.keys()]) if (!this.may(cur, k, "take")) cur.looking.delete(k);
      this.wake(place);
    } else if (this.boxes.size >= PLACES) return jsonRes({}, 507);
    else { this.sql.exec("INSERT INTO boxes VALUES(?,?,?,NULL,?,0,0,0,0)", place, enc.encode(JSON.stringify(doors)), until, appAt); this.boxes.set(place, makeBox(doors, until, null, appAt)); }
    return noBody();
  }
  private async close(req: Request, place: string): Promise<Response> {
    const raw = await readBody(req, PIECE); if (raw instanceof Response) return raw;
    const h = raw.length ? parseHead(raw) : null;
    if (raw.length && (!h || h.mailbox !== place || h.way !== "to_phone")) return bad("The last frame doesn't belong to this place.");
    const at = this.now(); this.sweep(at); const box = this.boxes.get(place); if (!box || box.closed !== null) return noBody();
    const next = this.stored - (box.mail + box.down) + raw.length; if (next > STORED) return jsonRes({}, 507);
    this.ctx.storage.transactionSync(() => {
      this.sql.exec("DELETE FROM frames WHERE place=?", place);
      if (h) { this.sql.exec("INSERT INTO frames VALUES(?,0,?,?,?,?,?)", place, h.series, h.n, h.fresh ? 1 : 0, raw, at); this.sql.exec("UPDATE boxes SET closed=? WHERE place=?", at, place); }
      else this.sql.exec("DELETE FROM boxes WHERE place=?", place);
    });
    this.stored = next;
    if (h) { box.closed = at; box.mail = 0; box.down = raw.length; box.top = [h.series, h.n]; } else { this.boxes.delete(place); this.reqs.delete(place); }
    this.wake(place); return noBody();
  }
  private async putMail(req: Request, place: string, hash: string): Promise<Response> {
    const raw = await readBody(req, PIECE); if (raw instanceof Response) return raw;
    const at = this.now(); this.sweep(at); const box = this.boxes.get(place), h = parseHead(raw);
    if (!box || box.closed !== null || !this.may(box, hash, "put")) return this.stranger(req);
    if (!h || h.mailbox !== place || h.way !== "to_mac") return bad("That isn't a frame to the home for this place.");
    if (cmp([h.series, h.n], box.taken) <= 0 || this.has(place, 1, h.series, h.n)) return jsonRes({ taken: "before" });
    if (box.mail + raw.length > WAITING || this.stored + raw.length > STORED) return jsonRes({}, 507);
    this.sql.exec("INSERT INTO frames VALUES(?,1,?,?,?,?,?)", place, h.series, h.n, h.fresh ? 1 : 0, raw, at);
    box.mail += raw.length; this.stored += raw.length; return jsonRes({ taken: "new" });
  }
  private async exchange(req: Request): Promise<Response> {
    const raw = await readBody(req, PATIENCE, TOGETHER); if (raw instanceof Response) return raw;
    const up = unbundle(raw); if (!up) return bad("That isn't a bundle, or a part of it is missing.");
    if (up.beside > BESIDE || up.frameBytes > TOGETHER) return jsonRes({ most: TOGETHER }, 413);
    const marks = (v: unknown) => v === undefined ? [] : !Array.isArray(v) || !v.every((x) => isObj(x) && isHex64(x.place) && isInt(x.series) && isInt(x.n) && x.n >= 0 && x.n <= NUM) ? null : (v as Array<{ place: string; series: number; n: number }>).filter((x) => x.series >= 0).map((x) => ({ place: x.place, mark: [x.series, x.n] as Mark }));
    const taken = marks(up.first.taken), again = marks(up.first.send_again); if (!taken || !again) return bad("That isn't a bundle, or a part of it is missing.");
    const at = this.now(), notTaken: Array<{ frame: number; why: string }> = [], woken = new Set<string>(); this.sweep(at);
    this.ctx.storage.transactionSync(() => {
      for (const t of taken) {
        const b = this.boxes.get(t.place); if (!b || b.closed !== null || cmp(t.mark, b.taken) <= 0) continue;
        const g = this.del("DELETE FROM frames WHERE place=? AND way=1 AND (series,n)<=(?,?) RETURNING LENGTH(bytes) AS l", t.place, t.mark[0], t.mark[1]);
        this.sql.exec("UPDATE boxes SET taken_series=?,taken_n=? WHERE place=?", t.mark[0], t.mark[1], t.place); b.taken = t.mark; b.mail -= g; this.stored -= g;
      }
      for (const a of again) { const b = this.boxes.get(a.place); if (b && b.closed === null) { const g = this.del("DELETE FROM frames WHERE place=? AND way=1 AND series=? AND n=? RETURNING LENGTH(bytes) AS l", a.place, a.mark[0], a.mark[1]); b.mail -= g; this.stored -= g; } }
      for (let i = 0; i < up.frames.length; i++) {
        const f = up.frames[i]!, h = parseHead(f), b = h ? this.boxes.get(h.mailbox) : undefined;
        if (!h || (b && b.closed === null && h.way !== "to_phone")) { notTaken.push({ frame: i, why: "misfit" }); continue; }
        if (!b || b.closed !== null) { notTaken.push({ frame: i, why: "no_place" }); continue; }
        const mark: Mark = [h.series, h.n]; if (cmp(mark, b.fresh) < 0 || this.has(h.mailbox, 0, h.series, h.n)) continue;
        if (f.length > PIECE || this.stored + f.length > STORED) { notTaken.push({ frame: i, why: f.length > PIECE ? "too_big" : "full" }); continue; }
        this.sql.exec("INSERT INTO frames VALUES(?,0,?,?,?,?,?)", h.mailbox, h.series, h.n, h.fresh ? 1 : 0, f, at);
        b.down += f.length; this.stored += f.length; if (cmp(mark, b.top) > 0) b.top = mark;
        if (h.fresh) {
          const [p, of] = h.piece, firstN = h.n - p + 1, firstMark: Mark = [h.series, firstN];
          const rows = of === 1 ? null : this.sql.exec<{ n: number; fresh: number; h: ArrayBuffer }>("SELECT n,fresh,substr(bytes,1,1002) AS h FROM frames WHERE place=? AND way=0 AND series=? AND n BETWEEN ? AND ?", h.mailbox, h.series, firstN, firstN + of - 1).toArray();
          const whole = rows === null || (rows.length === of && rows.every((r) => { const rh = r.fresh === 1 ? parseHead(new Uint8Array(r.h)) : null; return rh !== null && rh.piece[0] === r.n - firstN + 1 && rh.piece[1] === of; }));
          if (whole && cmp(firstMark, b.fresh) > 0) {
            const g = this.del("DELETE FROM frames WHERE place=? AND way=0 AND (series,n)<(?,?) RETURNING LENGTH(bytes) AS l", h.mailbox, h.series, firstN);
            this.sql.exec("UPDATE boxes SET fresh_series=?,fresh_n=? WHERE place=?", h.series, firstN, h.mailbox); b.fresh = firstMark; b.down -= g; this.stored -= g;
          }
        }
        woken.add(h.mailbox);
      }
    });
    for (const p of woken) this.wake(p);
    const ids = [...this.boxes.keys()].sort(), turns = ids.filter((id) => this.boxes.get(id)!.mail > 0).map((p) => ({ p, q: this.sql.exec<{ series: number; n: number; len: number }>("SELECT series,n,LENGTH(bytes) AS len FROM frames WHERE place=? AND way=1 ORDER BY series,n LIMIT ?", p, FRAMES + 1).toArray() })).filter((t) => t.q.length > 0);
    const skip = this.lastPlace ? turns.findIndex((t) => t.p > this.lastPlace) : -1; if (skip > 0) turns.push(...turns.splice(0, skip));
    const mail: Uint8Array[] = []; let bytes = 0, more = false;
    while (turns.length) {
      const t = turns.shift()!, r = t.q.shift()!;
      if (mail.length === FRAMES || (bytes + r.len > TOGETHER && mail.length > 0)) { more = true; break; }
      bytes += r.len; this.lastPlace = t.p;
      mail.push(new Uint8Array(this.sql.exec<{ bytes: ArrayBuffer }>("SELECT bytes FROM frames WHERE place=? AND way=1 AND series=? AND n=?", t.p, r.series, r.n).one().bytes));
      if (t.q.length) turns.push(t);
    }
    return binRes(bundle({ now: at, looking: ids.filter((id) => [...this.boxes.get(id)!.looking.values()].some((l) => l.active > 0 || l.ended + LOOKED > at)), strangers: this.strangers, not_taken: notTaken, more }, mail));
  }
  private async after(req: Request, url: URL, place: string, from: Mark, now: number, hash: string, first: Box): Promise<Response> {
    const rw = url.searchParams.get("wait") ?? "", waitEnd = now + (DIGITS.test(rw) ? Math.min(Number(rw), WAIT_MOST) : 0) * 1000;
    const entry = url.searchParams.get("looking") === "1" ? (first.looking.get(hash) ?? first.looking.set(hash, { active: 0, ended: 0 }).get(hash)!) : null;
    if (entry) entry.active++; else first.looking.delete(hash);
    try {
      for (;;) {
        const at = this.now(); this.sweep(at); const box = this.boxes.get(place);
        if (!box || !this.may(box, hash, "take")) return this.stranger(req);
        const frames: Uint8Array[] = []; let more = false;
        if (box.closed !== null) { const last = this.sql.exec<{ bytes: ArrayBuffer }>("SELECT bytes FROM frames WHERE place=? AND way=0 LIMIT 1", place).toArray()[0]; if (last) frames.push(new Uint8Array(last.bytes)); }
        else if (box.down > 0 && cmp(from, box.top) < 0) {
          const cur = this.sql.exec<{ bytes: ArrayBuffer }>("SELECT bytes FROM frames WHERE place=? AND way=0 AND (series,n)>(?,?) ORDER BY series,n", place, from[0], from[1]);
          for (let bytes = 0, row = cur.next(); !row.done; row = cur.next()) {
            const f = new Uint8Array(row.value.bytes); bytes += f.length;
            if (frames.length === FRAMES || (bytes > TOGETHER && frames.length > 0)) { more = true; cur.close(); break; }
            frames.push(f);
          }
        }
        if (frames.length || at >= waitEnd || req.signal.aborted) return binRes(bundle({ now: at, home_at: this.homeAt, more }, frames));
        await new Promise<void>((resolve) => {
          const done = () => { clearTimeout(t); req.signal.removeEventListener("abort", done); this.waiters.get(place)?.delete(done); resolve(); };
          const t = setTimeout(done, Math.max(0, (box.until !== null ? Math.min(waitEnd, box.until) : waitEnd) - at));
          req.signal.addEventListener("abort", done, { once: true });
          (this.waiters.get(place) ?? this.waiters.set(place, new Set()).get(place)!).add(done);
        });
      }
    } finally { if (entry) { entry.active--; entry.ended = this.now(); } }
  }
}
