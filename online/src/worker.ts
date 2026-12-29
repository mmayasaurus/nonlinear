import {
  Boxes,
  drain,
  empty404,
  equalHash64,
  errorResponse,
  isHex64,
  parseWholeNumber,
  type Env,
} from "./boxes";

export { Boxes };

const textEncoder = new TextEncoder();

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", textEncoder.encode(text));
  const bytes = new Uint8Array(digest);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

type RouteKind = "about" | "home" | "door" | "options";

/** Matches the URL shape, method, and Origin rules before waking the Durable Object. */
function matchRoute(request: Request): RouteKind | null {
  const segments = new URL(request.url).pathname.split("/").slice(1);
  const method = request.method;
  if (segments[0] !== "v1") {
    return null;
  }

  const hasOrigin = request.headers.get("origin") !== null;
  const isPlace = segments[1] === "place" && isHex64(segments[2]);
  const isPlaceRoot = isPlace && segments.length === 3;
  const isAfter =
    isPlace &&
    segments.length === 6 &&
    segments[3] === "after" &&
    parseWholeNumber(segments[4]!) !== null &&
    parseWholeNumber(segments[5]!) !== null;

  // Browser calls to /v1/about or home endpoints are never allowed, even with a valid key.
  if (method === "GET" && segments.length === 2 && segments[1] === "about" && !hasOrigin) {
    return "about";
  }
  if (method === "POST" && segments.length === 2 && segments[1] === "exchange" && !hasOrigin) {
    return "home";
  }
  if ((method === "PUT" || method === "DELETE") && isPlaceRoot && !hasOrigin) {
    return "home";
  }
  if ((method === "POST" && isPlaceRoot) || (method === "GET" && isAfter)) {
    return "door";
  }

  const requestedMethod = request.headers.get("access-control-request-method");
  const isPreflightMethod = requestedMethod === "GET" || requestedMethod === "POST";
  if (method === "OPTIONS" && hasOrigin && isPreflightMethod && (isPlaceRoot || isAfter)) {
    return "options";
  }
  return null;
}

/**
 * The phone's app, to anybody and without a key. Left to itself Cloudflare's part for files says 405
 * to a wrong method and forwards a path written another way. Here both get the 404.
 */
async function appFile(request: Request, env: Env): Promise<Response> {
  const path = new URL(request.url).pathname;
  const isRead = request.method === "GET" || request.method === "HEAD";
  if (isRead && !path.includes("%") && !path.includes("//") && !path.includes("/.")) {
    const file = await env.ASSETS.fetch(request);
    if (file.status === 200 || file.status === 304) {
      return file;
    }
  }
  await drain(request);
  return empty404();
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const reject = async (): Promise<Response> => {
      await drain(request);
      return empty404();
    };

    if (!new URL(request.url).pathname.startsWith("/v1/")) {
      return appFile(request, env).catch((error) => errorResponse(error, Date.now()));
    }
    const route = matchRoute(request);
    if (!route) {
      return reject();
    }

    // Strip internal headers first so a caller can never forge authentication to the DO.
    const headers = new Headers(request.headers);
    headers.delete("x-nl-hash");
    headers.delete("x-nl-home");

    if (route !== "options") {
      const auth = request.headers.get("authorization");
      const key = auth?.startsWith("Bearer ") ? auth.slice(7) : null;
      if (!isHex64(key)) {
        return reject();
      }
      const keyHash = await sha256Hex(key);
      const isHome = isHex64(env.MAC_DOOR) && equalHash64(keyHash, env.MAC_DOOR);
      if (route === "home" && !isHome) {
        return reject();
      }
      headers.set("x-nl-hash", keyHash);
      headers.set("x-nl-home", isHome ? "1" : "0");
    }

    const init: RequestInit = {
      method: request.method,
      headers,
      signal: request.signal,
    };
    if (request.method !== "GET" && request.method !== "HEAD" && request.body) {
      init.body = request.body;
    }

    try {
      const stub = env.BOXES.get(env.BOXES.idFromName("main"));
      const response = await stub.fetch(new Request(request.url, init));
      // Re-emit a clean empty 404 so Worker and DO refusals are byte-for-byte identical.
      return response.status === 404 ? empty404() : response;
    } catch (error) {
      // If the Durable Object could not start, app_at is unknown, so no CORS header can be added.
      return errorResponse(error, Date.now());
    }
  },
} satisfies ExportedHandler<Env>;
