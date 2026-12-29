import { abortAllDurableObjects, env, runInDurableObject } from "cloudflare:test";
import type { Boxes } from "../src/boxes";

export const HOME_KEY = "a".repeat(64);
export const HOME_HASH =
  "ffe054fe7ae0cb6dc65c3af9b61d5209f439851db43d0ba5997337df154668eb";

const enc = new TextEncoder();
const dec = new TextDecoder();

export function hex64(seed: number): string {
  return seed.toString(16).padStart(64, "0");
}

export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", enc.encode(text));
  return [...new Uint8Array(buf)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export interface Head {
  v: number;
  mailbox: string;
  way: "to_phone" | "to_mac" | "to_all";
  series: number;
  n: number;
  piece: [number, number];
  fresh: boolean;
}

export function makeHead(
  mailbox: string,
  way: Head["way"],
  series: number,
  n: number,
  extra?: Partial<Head>,
): Head {
  return {
    v: 1,
    mailbox,
    way,
    series,
    n,
    piece: [1, 1],
    fresh: false,
    ...extra,
  };
}

export function makeFrame(head: Head, sealedSize = 32, fill = 0x42): Uint8Array {
  const headBytes = enc.encode(JSON.stringify(head));
  const out = new Uint8Array(2 + headBytes.length + sealedSize);
  out[0] = (headBytes.length >> 8) & 0xff;
  out[1] = headBytes.length & 0xff;
  out.set(headBytes, 2);
  out.fill(fill, 2 + headBytes.length);
  return out;
}

export function makeFrameOfSize(head: Head, totalBytes: number, fill = 0x42): Uint8Array {
  const headBytes = enc.encode(JSON.stringify(head));
  const sealedSize = Math.max(0, totalBytes - 2 - headBytes.length);
  return makeFrame(head, sealedSize, fill);
}

export function makeRawFrame(headJson: string, sealed: Uint8Array = new Uint8Array([1])): Uint8Array {
  const headBytes = enc.encode(headJson);
  const out = new Uint8Array(2 + headBytes.length + sealed.length);
  out[0] = (headBytes.length >> 8) & 0xff;
  out[1] = headBytes.length & 0xff;
  out.set(headBytes, 2);
  out.set(sealed, 2 + headBytes.length);
  return out;
}

export function packBundle(first: unknown, frames: Uint8Array[] = []): Uint8Array {
  const parts = [enc.encode(JSON.stringify(first)), ...frames];
  let total = 0;
  for (const p of parts) total += 4 + p.length;
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  let off = 0;
  for (const p of parts) {
    view.setUint32(off, p.length, false);
    off += 4;
    out.set(p, off);
    off += p.length;
  }
  return out;
}

export function unpackBundle<T = Record<string, unknown>>(
  bytes: Uint8Array,
): { first: T; frames: Uint8Array[] } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let off = 0;
  const readPart = () => {
    const len = view.getUint32(off, false);
    off += 4;
    const part = bytes.slice(off, off + len);
    off += len;
    return part;
  };
  const first = JSON.parse(dec.decode(readPart())) as T;
  const frames: Uint8Array[] = [];
  while (off < bytes.length) frames.push(readPart());
  return { first, frames };
}

export function mainStub(): DurableObjectStub<Boxes> {
  return env.BOXES.get(env.BOXES.idFromName("main"));
}

/** The object is gone at once, with all that is only in memory, also while a timer runs. */
export async function hardStop(): Promise<void> {
  await abortAllDurableObjects();
}

export async function setClock(ms: number): Promise<void> {
  await runInDurableObject(mainStub(), (obj) => {
    obj.now = () => ms;
  });
}

export interface RowCounts {
  read: number;
  written: number;
}

/** Wraps `storage.sql.exec` on the main DO to count exact SQLite rowsRead / rowsWritten. */
export async function measureRows<T>(fn: () => Promise<T>): Promise<{ result: T; rows: RowCounts }> {
  const stub = mainStub();
  await runInDurableObject(stub, (_obj, state) => {
    const sql = state.storage.sql as SqlStorage & {
      __origExec?: SqlStorage["exec"];
      __counts?: RowCounts;
      __cursors?: Array<{ rowsRead: number; rowsWritten: number }>;
    };
    if (!sql.__origExec) {
      sql.__origExec = sql.exec.bind(sql);
      sql.__counts = { read: 0, written: 0 };
      sql.__cursors = [];
      sql.exec = ((query: string, ...bindings: unknown[]) => {
        const cur = sql.__origExec!(query, ...bindings);
        sql.__cursors!.push(cur);
        return cur;
      }) as SqlStorage["exec"];
    } else {
      sql.__counts = { read: 0, written: 0 };
      sql.__cursors = [];
    }
  });
  const result = await fn();
  const rows = await runInDurableObject(stub, (_obj, state) => {
    const sql = state.storage.sql as SqlStorage & {
      __cursors?: Array<{ rowsRead: number; rowsWritten: number }>;
    };
    let read = 0;
    let written = 0;
    for (const c of sql.__cursors ?? []) {
      read += c.rowsRead;
      written += c.rowsWritten;
    }
    sql.__cursors = [];
    return { read, written };
  });
  return { result, rows };
}

export function bearer(key: string): Record<string, string> {
  return { authorization: `Bearer ${key}` };
}

export async function waitUntilWaiting(place: string, expected = 1): Promise<void> {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const count = await runInDurableObject(mainStub(), (obj) => {
      const waiters = (obj as unknown as { waiters: Map<string, Set<() => void>> }).waiters;
      return waiters.get(place)?.size ?? 0;
    });
    if (count >= expected) return;
    await new Promise((r) => setTimeout(r, 5));
  }
  throw new Error(`Timed out waiting for ${expected} waiter(s) on ${place}`);
}

export function trackedStream(totalBytes: number, chunkSize = 16_384) {
  let sent = 0;
  let finished = false;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (sent >= totalBytes) {
        finished = true;
        controller.close();
        return;
      }
      const n = Math.min(chunkSize, totalBytes - sent);
      controller.enqueue(new Uint8Array(n));
      sent += n;
    },
  });
  return {
    stream,
    bytesRead: () => sent,
    isFinished: () => finished,
  };
}
