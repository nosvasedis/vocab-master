#!/usr/bin/env node
/* Vocab Master Agent Bridge — MCP server.
 *   stdio:  node bridge/mcp.mjs            (what an agent's MCP config starts)
 *   HTTP:   POST http://127.0.0.1:8780/mcp (Streamable HTTP, JSON replies; see server.mjs)
 * Started over stdio it also opens the bridge's local HTTP port (if free), so the app can pick up the worksheets.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TOOLS, callTool, GUIDE } from "./tools.mjs";

const PROTOCOL = "2025-06-18";
const SUPPORTED = ["2025-06-18", "2025-03-26", "2024-11-05"];
const INFO = { name: "vocab-master", title: "Vocab Master worksheets", version: "1.0.0" };
const INSTRUCTIONS = `Vocab Master makes ESL vocabulary worksheets (Lingo Launcher, Dictation, answer key) for Greek children, A–E Senior. You write the content; the app's engine briefs you, checks it and asks for fixes. Workflow: list_books → list_unit_words → create_worksheet → answer each job turn with submit_answer until status "done" → get_worksheet to review → remake_line / fix_issues / edit_worksheet → export_worksheet (pdf/docx) and the worksheet appears in the app's Library. Call get_guide for the full guide.`;

const json = (value) => JSON.stringify(value, null, 1);

/** One JSON-RPC message in, one reply out (null for notifications). */
export async function handleMessage(msg) {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0") return { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid request" } };
  const { id, method, params } = msg;
  const isNotification = id === undefined || id === null;
  const ok = (result) => (isNotification ? null : { jsonrpc: "2.0", id, result });
  const fail = (code, message) => (isNotification ? null : { jsonrpc: "2.0", id, error: { code, message } });
  try {
    switch (method) {
      case "initialize": {
        const asked = params?.protocolVersion;
        return ok({
          protocolVersion: SUPPORTED.includes(asked) ? asked : PROTOCOL,
          capabilities: { tools: { listChanged: false }, prompts: { listChanged: false }, resources: { listChanged: false } },
          serverInfo: INFO,
          instructions: INSTRUCTIONS,
        });
      }
      case "notifications/initialized":
      case "notifications/cancelled":
        return null;
      case "ping":
        return ok({});
      case "tools/list":
        return ok({ tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
      case "tools/call": {
        try {
          const value = await callTool(params?.name, params?.arguments || {});
          return ok({ content: [{ type: "text", text: json(value) }], structuredContent: value, isError: false });
        } catch (err) {
          return ok({ content: [{ type: "text", text: `Error: ${err?.message || err}` }], isError: true });
        }
      }
      case "prompts/list":
        return ok({ prompts: [{ name: "make_worksheet", title: "Make a worksheet", description: "Make a Vocab Master worksheet unit for a class.", arguments: [
          { name: "book", description: "CPP1, CPP2 or CPP3", required: true }, { name: "unit", description: "Unit number", required: true }, { name: "classProfile", description: "A_SENIOR … E_SENIOR", required: false }] }] });
      case "prompts/get": {
        const a = params?.arguments || {};
        return ok({ description: "Make a worksheet", messages: [{ role: "user", content: { type: "text", text: `${GUIDE}\n\nMake a worksheet unit for ${a.book || "the book"}, unit ${a.unit || "?"}${a.classProfile ? `, class ${a.classProfile}` : ""}. Follow the workflow, answer every job turn, review the result, export it as PDF and tell me where the files are.` } }] });
      }
      case "resources/list":
        return ok({ resources: [{ uri: "vocab-master://guide", name: "guide", title: "Agent guide", mimeType: "text/markdown" }] });
      case "resources/read":
        if (params?.uri !== "vocab-master://guide") return fail(-32002, "Resource not found");
        return ok({ contents: [{ uri: "vocab-master://guide", mimeType: "text/markdown", text: GUIDE }] });
      default:
        return fail(-32601, `Method not found: ${method}`);
    }
  } catch (err) {
    return fail(-32603, err?.message || String(err));
  }
}

/** A batch or a single message. */
export async function handlePayload(payload) {
  if (Array.isArray(payload)) {
    const replies = (await Promise.all(payload.map(handleMessage))).filter(Boolean);
    return replies.length ? replies : null;
  }
  return handleMessage(payload);
}

async function runStdio() {
  // stdout is the protocol: anything else goes to stderr.
  console.log = (...a) => console.error(...a);
  try {
    const { startBridgeServer } = await import("./server.mjs");
    await startBridgeServer({ quiet: true });
  } catch { /* the port is someone else's (another bridge serves the same worksheets) */ }
  let buffer = "";
  let inFlight = 0;
  let ended = false;
  const done = () => { if (ended && !inFlight) process.exit(0); };
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk) => {
    buffer += chunk;
    let nl;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } })}\n`); continue; }
      inFlight += 1;
      handlePayload(msg).then((reply) => { if (reply) process.stdout.write(`${JSON.stringify(reply)}\n`); })
        .finally(() => { inFlight -= 1; done(); });
    }
  });
  process.stdin.on("end", () => { ended = true; done(); });
}

if (process.argv[1] && path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1])) runStdio();
