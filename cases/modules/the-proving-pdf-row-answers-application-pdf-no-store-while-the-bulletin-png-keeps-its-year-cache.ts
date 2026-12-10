// protects: server/modules/proving-views/, server/modules/carrier-bulletins/, server/shared/shadow-connector-lane.ts, server/shared/shadow-connector-lane-router.ts
// writes: none
//
// The PDF row's bytes answer carries the Cache-Control its LaneImage names (no-store), and every other bytes row keeps the
// year's immutable cache: LaneImage.cacheControl, emit's image.cacheControl ?? IMAGE_CACHE_CONTROL. createProvingViewsModule()
// and createCarrierBulletinsModule() are built with SHADOW_CONNECTOR_URL at a stub engine on loopback and
// SHADOW_CONNECTOR_ENV_FILE at a scratch env file, their routers served on a loopback express app (sign-in is the mount's).
// A body that does not begin %PDF- is refused, and an upper-case id is the lane's 422 and never reaches the engine.
// Nothing real is reached.

import http from "node:http";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import express from "express";

import { broken, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const PROVING = "../../server/modules/proving-views/index.ts";
const BULLETINS = "../../server/modules/carrier-bulletins/index.ts";
const SECRET = "case-proving-secret-4c1e90";
const PDF_ID = "5b0c1a2e-3d4f-4a5b-8c6d-7e8f9a0b1c2d";
const NOT_PDF_ID = "6c1d2b3f-4e5a-4b6c-9d7e-8f9a0b1c2d3e";
const ODD_ID = "5B0C1A2E-3D4F-4A5B-8C6D-7E8F9A0B1C2D";
const SHA = "a".repeat(64);
const YEAR = "private, max-age=31536000, immutable";
const PDF = Buffer.from("%PDF-1.7\n% a proving case\n");
const PNG = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.from("case")]);

function listen(server: http.Server): Promise<number> {
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve((server.address() as { port: number }).port)));
}

runCase(async (t: any) => {
  const folder = await scratchDir(t, "proving-pdf-cache");
  const envFile = path.join(folder, "connector.env");
  await writeFile(envFile, "PG_HOST=127.0.0.1\nEIS_INTERNAL_SECRET=" + SECRET + "\n");
  const asked: string[] = [];
  const engine = http.createServer((req, res) => {
    asked.push(String(req.url));
    if (req.url === "/api/bulletin-compare/pdf/" + PDF_ID) { res.writeHead(200, { "content-type": "application/pdf", "cache-control": "no-store" }); res.end(PDF); return; }
    if (req.url === "/api/bulletin-compare/pdf/" + NOT_PDF_ID) { res.writeHead(200, { "content-type": "application/pdf" }); res.end("<html>not a pdf</html>"); return; }
    if (req.url === "/api/carrier-bulletins/files/" + SHA + "/pages/1/image") { res.writeHead(200, { "content-type": "image/png" }); res.end(PNG); return; }
    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ detail: "not here" }));
  });
  const enginePort = await listen(engine);
  let app: http.Server | null = null;
  try {
    process.env.SHADOW_CONNECTOR_URL = "http://127.0.0.1:" + enginePort;
    process.env.SHADOW_CONNECTOR_ENV_FILE = envFile;
    const { createProvingViewsModule } = await import(PROVING);
    const { createCarrierBulletinsModule } = await import(BULLETINS);
    const site = express();
    site.use("/pv", createProvingViewsModule().router);
    site.use("/cb", createCarrierBulletinsModule().router);
    app = http.createServer(site);
    const base = "http://127.0.0.1:" + (await listen(app));
    const wrong: string[] = [];
    const pdf = await fetch(base + "/pv/bulletin-compare/pdf/" + PDF_ID);
    const pdfBytes = Buffer.from(await pdf.arrayBuffer());
    if (pdf.status !== 200) wrong.push("the PDF row answered " + pdf.status);
    if (!String(pdf.headers.get("content-type")).startsWith("application/pdf")) wrong.push("the PDF's Content-Type is " + pdf.headers.get("content-type"));
    if (pdf.headers.get("cache-control") !== "no-store") wrong.push("the PDF's Cache-Control is " + pdf.headers.get("cache-control") + ", not no-store");
    if (!pdfBytes.equals(PDF)) wrong.push("the PDF's bytes changed on the way (" + pdfBytes.length + " of " + PDF.length + ")");
    const png = await fetch(base + "/cb/files/" + SHA + "/pages/1/image");
    await png.arrayBuffer();
    if (png.status !== 200 || png.headers.get("cache-control") !== YEAR) wrong.push("the bulletin page image answered " + png.status + " with Cache-Control " + png.headers.get("cache-control") + ", not the year's immutable cache");
    const notPdf = await fetch(base + "/pv/bulletin-compare/pdf/" + NOT_PDF_ID);
    const notPdfText = await notPdf.text();
    if (notPdf.status === 200) wrong.push("a body that is no PDF was relayed 200: " + notPdfText.slice(0, 80));
    const odd = await fetch(base + "/pv/bulletin-compare/pdf/" + ODD_ID);
    await odd.text();
    if (odd.status !== 422) wrong.push("an upper-case id answered " + odd.status + ", not 422");
    if (asked.some((u) => u.includes(ODD_ID))) wrong.push("the upper-case id reached the engine");
    if (wrong.length > 0) return broken(wrong.join("; "));
    return held("PDF 200 application/pdf no-store, " + pdfBytes.length + " bytes whole; PNG keeps '" + YEAR + "'; a non-PDF body " + notPdf.status + "; an upper-case id 422, never forwarded");
  } finally {
    app?.close();
    engine.close();
  }
});
