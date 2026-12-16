// plugin_rpc_rig.ts — shared by the plugin rpc proxy's cases: the bodies a client sends, the stand-in plugin that echoes what
// reached it, and the sender that puts exact bytes on the wire (content-length or chunked), so a case compares bytes, not objects.

import http from "node:http";

export type Defer = { defer: (cleanup: () => unknown) => void };
export type Seen = { method: string; url: string; contentType: string | null; contentLength: string | null;
  transferEncoding: string | null; secret: string | null; bodyHex: string };

const BOUNDARY = "----caseboundary7MA4YWxk";
const multipartBody = Buffer.concat([
  Buffer.from(`--${BOUNDARY}\r\nContent-Disposition: form-data; name="note"\r\n\r\nhello\r\n--${BOUNDARY}\r\nContent-Disposition: form-data; name="f"; filename="a.bin"\r\nContent-Type: application/octet-stream\r\n\r\n`),
  Buffer.from([0, 1, 2, 255, 254, 13, 10, 45, 45]),
  Buffer.from(`\r\n--${BOUNDARY}--\r\n`),
]);

export type Sent = { label: string; contentType: string; chunks: Buffer[]; chunked: boolean };
// Each body keeps formatting a JSON.stringify of its parse would change (1.0, spaces, a newline) — the bytes are the promise.
export const SENT: Sent[] = [
  { label: "json", contentType: "application/json", chunks: [Buffer.from('{"a":1.0,\n "b":[1, 2],  "c":"x"}')], chunked: false },
  { label: "urlencoded form", contentType: "application/x-www-form-urlencoded", chunks: [Buffer.from("a=1&b=hello+world&c=%C3%A9")], chunked: false },
  { label: "text/plain", contentType: "text/plain", chunks: [Buffer.from("plain text, not json")], chunked: false },
  { label: "octet-stream", contentType: "application/octet-stream", chunks: [Buffer.from(Array.from({ length: 256 }, (_, i) => i))], chunked: false },
  { label: "multipart upload", contentType: `multipart/form-data; boundary=${BOUNDARY}`, chunks: [multipartBody], chunked: false },
  { label: "chunked json", contentType: "application/json", chunks: [Buffer.from('{"z":'), Buffer.from("1.50}")], chunked: true },
];

/** A stand-in plugin: answers every request with what it saw, the body as hex. Closed when the case ends. */
export async function echoPlugin(t: Defer): Promise<number> {
  const server = http.createServer((req, res) => {
    const parts: Buffer[] = [];
    req.on("data", (d) => parts.push(d));
    req.on("end", () => {
      const seen: Seen = {
        method: String(req.method), url: String(req.url),
        contentType: (req.headers["content-type"] as string) ?? null, contentLength: (req.headers["content-length"] as string) ?? null,
        transferEncoding: (req.headers["transfer-encoding"] as string) ?? null,
        secret: (req.headers["x-plugin-secret-token"] as string) ?? null, bodyHex: Buffer.concat(parts).toString("hex"),
      };
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(seen));
    });
  });
  const port = await new Promise<number>((r) => server.listen(0, "127.0.0.1", () => r((server.address() as any).port)));
  t.defer(() => server.close());
  return port;
}

/** Send exact bytes: with a content-length, or chunked when the body says so. Answers the status and the parsed echo (or the raw text). */
export function send(port: number, path: string, method: string, headers: Record<string, string>, sent?: Sent) {
  return new Promise<{ status: number; text: string; seen: Seen | null }>((resolve, reject) => {
    const h = { ...headers };
    if (sent) {
      h["content-type"] = sent.contentType;
      if (sent.chunked) h["transfer-encoding"] = "chunked";
      else h["content-length"] = String(Buffer.concat(sent.chunks).length);
    }
    const req = http.request({ hostname: "127.0.0.1", port, path, method, headers: h }, (res) => {
      const parts: Buffer[] = [];
      res.on("data", (d) => parts.push(d));
      res.on("end", () => {
        const text = Buffer.concat(parts).toString("utf8");
        let seen: Seen | null = null;
        try { seen = JSON.parse(text); } catch { /* not the echo: the caller reports the text */ }
        resolve({ status: res.statusCode ?? 0, text, seen });
      });
    });
    req.setTimeout(15000, () => req.destroy(new Error("no answer in 15 s")));
    req.on("error", reject);
    if (sent) for (const c of sent.chunks) req.write(c);
    req.end();
  });
}

/** Every body of SENT through `port` at `path`; the lines say which body arrived as other bytes or under another content-type. */
export async function judgeBodies(port: number, path: string, headers: Record<string, string>): Promise<string[]> {
  const bad: string[] = [];
  for (const sent of SENT) {
    const want = Buffer.concat(sent.chunks).toString("hex");
    let got;
    try { got = await send(port, path, "POST", headers, sent); } catch (e: any) { bad.push(`${sent.label}: no answer (${e.message})`); continue; }
    if (!got.seen) { bad.push(`${sent.label}: status ${got.status}, not the plugin's echo: ${got.text.slice(0, 120)}`); continue; }
    const wrongBytes = got.seen.bodyHex !== want;
    const wrongType = got.seen.contentType !== sent.contentType;
    if (wrongBytes || wrongType) {
      const asText = Buffer.from(got.seen.bodyHex, "hex").toString("latin1").slice(0, 60);
      bad.push(`${sent.label}: plugin got ${got.seen.bodyHex.length / 2} bytes ${JSON.stringify(asText)} as ${got.seen.contentType}, client sent ${want.length / 2} bytes as ${sent.contentType}`);
    }
  }
  return bad;
}
