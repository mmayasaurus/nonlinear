import { Boxes, drain, empty404, eq64, isHex64, parseNum, type Env } from "./boxes";

export { Boxes };
const enc = new TextEncoder();
const sha256 = async (s: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join("");

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const reject = async () => { await drain(req); return empty404(); };
    const seg = new URL(req.url).pathname.split("/").slice(1), m = req.method;
    if (seg[0] !== "v1") return reject();
    const hasOrigin = req.headers.get("origin") !== null, isPlace = seg[1] === "place" && isHex64(seg[2]);
    const isAfter = isPlace && seg.length === 6 && seg[3] === "after" && parseNum(seg[4]!) !== null && parseNum(seg[5]!) !== null;
    const rm = req.headers.get("access-control-request-method");
    const route = m === "GET" && seg.length === 2 && seg[1] === "about" && !hasOrigin ? "about"
      : m === "POST" && seg.length === 2 && seg[1] === "exchange" && !hasOrigin ? "home"
      : (m === "PUT" || m === "DELETE") && isPlace && seg.length === 3 && !hasOrigin ? "home"
      : (m === "POST" && isPlace && seg.length === 3) || (m === "GET" && isAfter) ? "door"
      : m === "OPTIONS" && hasOrigin && (rm === "GET" || rm === "POST") && ((isPlace && seg.length === 3) || isAfter) ? "options" : null;
    if (!route) return reject();
    const headers = new Headers(req.headers); headers.delete("x-nl-hash"); headers.delete("x-nl-home");
    if (route !== "options") {
      const auth = req.headers.get("authorization"), key = auth?.startsWith("Bearer ") ? auth.slice(7) : null;
      if (!isHex64(key)) return reject();
      const hash = await sha256(key), isHome = isHex64(env.MAC_DOOR) && eq64(hash, env.MAC_DOOR);
      if (route === "home" && !isHome) return reject();
      headers.set("x-nl-hash", hash); headers.set("x-nl-home", isHome ? "1" : "0");
    }
    const init: RequestInit = { method: m, headers, signal: req.signal };
    if (m !== "GET" && m !== "HEAD" && req.body) init.body = req.body;
    const res = await env.BOXES.get(env.BOXES.idFromName("main")).fetch(new Request(req.url, init));
    return res.status === 404 ? empty404() : res;
  },
} satisfies ExportedHandler<Env>;
