#!/usr/bin/env node
/* Vocab Master Agent Bridge — local HTTP server (127.0.0.1:8780 by default; VM_BRIDGE_PORT).
 *   POST /mcp                MCP over Streamable HTTP (JSON replies)
 *   POST /agent/api/<tool>   the same tools as plain JSON (body = the tool's arguments)
 *   GET  /agent/openapi.json OpenAPI 3.1 description of /agent/api (for agents with "actions"/function calling)
 *   GET  /agent              a short page for people; /agent/guide.md the agent guide
 *   GET  /agent/inbox?since= worksheets sent to the app (read by the app's pages only)
 * Only this computer can reach it. Requests from web pages are refused, except the app's own pages reading the inbox.
 */
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TOOLS, callTool, GUIDE } from "./tools.mjs";
import { handlePayload } from "./mcp.mjs";
import { inbox } from "./engine.mjs";

export const BRIDGE_PORT = Number(process.env.VM_BRIDGE_PORT) || 8780;
const APP_ORIGINS = new Set(["https://app.localhost", "http://app.localhost", "https://tauri.localhost", "http://tauri.localhost", "tauri://localhost", "http://localhost:8787", "http://127.0.0.1:8787",
  // The web edition on another port (PORT=…): name its origin here, e.g. VM_BRIDGE_ORIGINS=http://localhost:8791
  ...String(process.env.VM_BRIDGE_ORIGINS || "").split(",").map((o) => o.trim()).filter(Boolean)]);
const MAX_BODY = 4_000_000;

function send(res, status, body, headers = {}) {
  const isText = typeof body === "string";
  res.writeHead(status, { "Content-Type": isText ? "text/plain; charset=utf-8" : "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers });
  res.end(isText ? body : JSON.stringify(body));
}

async function readJson(req) {
  let body = "";
  for await (const chunk of req) { body += chunk; if (body.length > MAX_BODY) throw Object.assign(new Error("Request too large."), { status: 413 }); }
  if (!body.trim()) return {};
  try { return JSON.parse(body); } catch { throw Object.assign(new Error("The body must be JSON."), { status: 400 }); }
}

function openApi(port) {
  const paths = {};
  for (const t of TOOLS) {
    paths[`/agent/api/${t.name}`] = {
      post: {
        operationId: t.name, summary: t.description.split(". ")[0], description: t.description,
        requestBody: { required: false, content: { "application/json": { schema: t.inputSchema } } },
        responses: { 200: { description: "{ ok: true, result } or { ok: false, error }", content: { "application/json": { schema: { type: "object" } } } } },
      },
    };
  }
  return { openapi: "3.1.0", info: { title: "Vocab Master Agent Bridge", version: "1.0.0", description: GUIDE }, servers: [{ url: `http://127.0.0.1:${port}` }], paths };
}

const PAGE = (port) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Vocab Master Agent Bridge</title>
<style>body{font:15px/1.55 "Segoe UI",system-ui,sans-serif;max-width:760px;margin:40px auto;padding:0 20px;color:#1f2430}code,pre{background:#f2f4f8;border-radius:6px;padding:2px 6px}pre{padding:12px;overflow:auto}h1{font-size:22px}</style></head><body>
<h1>Vocab Master Agent Bridge is running</h1>
<p>AI agents can make worksheets with the app here. Connect yours in one of these ways:</p>
<ul><li><b>MCP (HTTP)</b>: <code>http://127.0.0.1:${port}/mcp</code></li>
<li><b>MCP (stdio)</b>: command <code>node</code>, args <code>bridge/mcp.mjs</code> in the Vocab Master folder</li>
<li><b>OpenAPI / function calling</b>: <code>http://127.0.0.1:${port}/agent/openapi.json</code></li></ul>
<p>The agent guide is at <a href="/agent/guide.md">/agent/guide.md</a>. Finished worksheets appear in the app's Library while the app is open.</p>
</body></html>`;

export function createBridgeServer({ port = BRIDGE_PORT } = {}) {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://127.0.0.1:${port}`);
    const host = String(req.headers.host || "");
    // A web page that renamed itself to 127.0.0.1 (DNS rebinding) still sends its own Host.
    if (![`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`].includes(host)) return send(res, 403, "Forbidden host.");
    const origin = req.headers.origin;
    const appPage = origin && APP_ORIGINS.has(origin);

    if (url.pathname === "/agent/inbox") {
      const cors = appPage ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : {};
      if (req.method === "OPTIONS") return send(res, appPage ? 204 : 403, "", { ...cors, "Access-Control-Allow-Methods": "GET" });
      if (origin && !appPage) return send(res, 403, "Forbidden origin.");
      if (req.method !== "GET") return send(res, 405, "GET only.");
      return send(res, 200, { worksheets: inbox(url.searchParams.get("since") || ""), now: new Date().toISOString() }, cors);
    }

    // Everything else is for agents (no browser origin) or people opening the page directly.
    if (origin && origin !== `http://127.0.0.1:${port}` && origin !== `http://localhost:${port}`) return send(res, 403, "Web pages may not call the bridge.");

    try {
      if (url.pathname === "/mcp") {
        if (req.method === "GET" || req.method === "DELETE") return send(res, 405, "This MCP server answers POST with JSON (no event stream).", { Allow: "POST" });
        if (req.method !== "POST") return send(res, 405, "POST only.");
        const reply = await handlePayload(await readJson(req));
        if (!reply) { res.writeHead(202); return res.end(); }
        return send(res, 200, reply, { "Mcp-Session-Id": "vocab-master" });
      }
      if (url.pathname.startsWith("/agent/api/")) {
        if (req.method !== "POST") return send(res, 405, "POST only.");
        const name = decodeURIComponent(url.pathname.slice("/agent/api/".length));
        try { return send(res, 200, { ok: true, result: await callTool(name, await readJson(req)) }); }
        catch (err) { return send(res, err.status || 200, { ok: false, error: err?.message || String(err) }); }
      }
      if (req.method === "GET" && url.pathname === "/agent/openapi.json") return send(res, 200, openApi(port));
      if (req.method === "GET" && url.pathname === "/agent/guide.md") return send(res, 200, GUIDE, { "Content-Type": "text/markdown; charset=utf-8" });
      if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/agent")) return send(res, 200, PAGE(port), { "Content-Type": "text/html; charset=utf-8" });
      return send(res, 404, "Not found.");
    } catch (err) {
      return send(res, err.status || 500, { error: err?.message || String(err) });
    }
  });
}

/** Listens on 127.0.0.1; rejects when the port is taken (another bridge already serves the same worksheets). */
export function startBridgeServer({ port = BRIDGE_PORT, quiet = false } = {}) {
  const server = createBridgeServer({ port });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      if (!quiet) console.log(`Vocab Master Agent Bridge: http://127.0.0.1:${port}/agent  (MCP: http://127.0.0.1:${port}/mcp)`);
      resolve(server);
    });
  });
}

if (process.argv[1] && path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1])) {
  startBridgeServer().catch((err) => {
    if (err.code === "EADDRINUSE") { console.log(`Port ${BRIDGE_PORT} is in use: the bridge is probably already running (http://127.0.0.1:${BRIDGE_PORT}/agent).`); process.exit(0); }
    console.error(err); process.exit(1);
  });
}
