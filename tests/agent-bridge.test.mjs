/* Agent Bridge (bridge/): an AI agent makes a worksheet with the app's engine. The agent answers each turn
 * (word details, the engine's review, the worksheet, a remake), the engine checks it, saves it, exports it, and the
 * app's inbox picks it up. HTTP: only this computer's agents and the app's own pages get in. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), "vm-bridge-test-"));
process.env.VM_BRIDGE_DIR = DIR;
process.env.VM_BRIDGE_EXPORTS = path.join(DIR, "exports");

const { callTool, isCompletePdf } = await import("../bridge/tools.mjs");
const { parseAnswer } = await import("../bridge/engine.mjs");
const { handleMessage } = await import("../bridge/mcp.mjs");
const { createBridgeServer } = await import("../bridge/server.mjs");
const { mergeAgentUnits } = await import("../desktop/renderer/studio/agent-units.js");

const DETAILS = {
  planet: ["🪐", "the planet Earth"], change: ["🔁", "change your clothes"], sequence: ["👣", "a sequence of pictures"],
  order: ["📋", "in the right order"], migrate: ["🦢", "birds migrate in winter"], waterhole: ["🐘", "animals at the waterhole"],
  south: ["🧭", "fly to the south"], climate: ["🌦️", "a hot climate"],
};

function worksheet(vocab) {
  return {
    meta: { bookTitle: "Cambridge Primary Paths 2", unit: 4, classProfile: "B_SENIOR" },
    lingoLauncher: {
      vocabulary: vocab.map((r, i) => ({ number: i + 1, english: r.english, type: r.type, greek: r.greek, emojis: r.emojis, collocation: r.collocation, derivatives: [], synonyms: [], antonyms: [] })),
      practice: [{ number: 1, typeId: "L01", instruction: "", wordList: ["climate", "order", "planet", "change", "waterhole"], items: [
        { number: 1, prompt: "Earth is the ________________ we live on.", answer: "planet" },
        { number: 2, prompt: "Line up in ________________ of height, please.", answer: "order" },
        { number: 3, prompt: "The elephants drink at the ________________ every morning.", answer: "waterhole" },
        { number: 4, prompt: "I ________________ my shoes after school.", answer: "change" },
        { number: 5, prompt: "Greece has a warm and sunny ________________.", answer: "climate" }] }],
    },
    dictation: { exercises: [
      { number: 1, typeId: "D01", instruction: "", wordBank: ["waterhole", "climate", "planet"], items: [
        { number: 1, prompt: "A big round world that moves around the Sun: ________", answer: "planet", testsWords: ["planet"] },
        { number: 2, prompt: "A small pool where wild animals drink: ________", answer: "waterhole", testsWords: ["waterhole"] },
        { number: 3, prompt: "The usual weather in a country: ________", answer: "climate", testsWords: ["climate"] }] },
      { number: 2, typeId: "D03", instruction: "", wordBank: [], items: [
        { number: 1, prompt: "Many birds ________ to warm places in winter. (swim / migrate / sleep)", answer: "migrate", testsWords: ["migrate"] },
        { number: 2, prompt: "In winter, the swallows fly to the ________. (door / cup / south)", answer: "south", testsWords: ["south"] },
        { number: 3, prompt: "Leaves ________ colour in autumn. (change / eat / read)", answer: "change", testsWords: ["change"] }] },
      { number: 3, typeId: "D27", instruction: "", wordBank: [], items: [
        { number: 1, prompt: "s _ q u _ n c e (one thing after another)", answer: "sequence", testsWords: ["sequence"] },
        { number: 2, prompt: "o r _ e _ (first, second, third…)", answer: "order", testsWords: ["order"] },
        { number: 3, prompt: "p l _ n _ t (Mars or Earth)", answer: "planet", testsWords: ["planet"] }] },
    ] },
  };
}

/** A scripted agent: reads what the engine asks and writes that. */
function agentAnswer(turn) {
  const sys = turn.instructions;
  if (sys.includes("You enrich English vocabulary")) {
    const asked = JSON.parse(turn.request.slice(turn.request.indexOf("\n[") + 1));
    return { items: asked.map((w) => ({ english: w.english, sense: "s", picture: "p", type: w.provided.type, greek: w.provided.greek, emojis: DETAILS[w.english][0], collocation: DETAILS[w.english][1], none: [] })) };
  }
  if (sys.includes("checking AI-written vocabulary cards")) {
    const rows = JSON.parse(turn.request.slice(turn.request.indexOf("\n[") + 1));
    return { items: rows.map((r) => ({ english: r.english, shows: "fine" })) };
  }
  if (turn.request.startsWith("Create worksheets for")) {
    const table = JSON.parse(turn.request.slice(turn.request.indexOf("\n[") + 1, turn.request.indexOf("\n\nTeacher hints")));
    return worksheet(table);
  }
  if (turn.request.startsWith("Fix exactly these")) {
    return { fixes: [{ sheet: "dictation", exercise: 2, item: 3, prompt: "The weather can ________ fast in spring. (sing / change / jump)", answer: "change", testsWords: ["change"] }] };
  }
  throw new Error(`Unexpected turn: ${turn.task}`);
}

async function runJob(first) {
  let turn = first;
  const tasks = [];
  for (let n = 0; turn.status === "needs_answer" && n < 12; n++) {
    tasks.push(turn.task);
    turn = await callTool("submit_answer", { jobId: turn.jobId, answer: n === 0 ? "```json\n" + JSON.stringify(agentAnswer(turn)) + "\n```" : agentAnswer(turn) });
  }
  return { turn, tasks };
}

let worksheetId;

test("an agent makes a worksheet unit: word details first, then the worksheet, checked by the engine", async () => {
  const words = await callTool("list_unit_words", { book: "CPP2", unit: 4 });
  assert.ok(words.words.length > 50);
  const first = await callTool("create_worksheet", { book: "Cambridge Primary Paths 2", unit: 4, classProfile: "B_SENIOR", words: Object.keys(DETAILS), dictationTypes: ["D01", "D03", "D27"], lingoTypes: ["L01"] });
  assert.equal(first.status, "needs_answer");
  assert.match(first.task, /Step 1 of 2/);
  const { turn, tasks } = await runJob(first);
  assert.ok(tasks.some((t) => /Step 2 of 2/.test(t)), "the worksheet itself is asked for after the words");
  assert.equal(turn.status, "done", JSON.stringify(turn));
  assert.equal(turn.valid, true, JSON.stringify(turn.issues));
  assert.deepEqual(turn.exercises.map((e) => `${e.sheet}:${e.typeId}`), ["lingo:L01", "dictation:D01", "dictation:D03", "dictation:D27"]);
  assert.equal(turn.sentToApp, true);
  worksheetId = turn.worksheetId;

  const saved = await callTool("get_worksheet", { worksheetId });
  const vocab = saved.data.lingoLauncher.vocabulary;
  assert.equal(vocab.length, 8);
  assert.equal(vocab.find((v) => v.english === "migrate").collocation, "birds migrate in winter", "the agent's word details reach the table");
  assert.equal(vocab.find((v) => v.english === "planet").greek, "πλανήτης", "the word bank's Greek stays");
  assert.equal(saved.data.meta.classLabel, "B Senior");
});

test("a line is written again through a remake job, the rest stays", async () => {
  const first = await callTool("remake_line", { worksheetId, sheet: "dictation", exercise: 2, line: 3, wish: "about the weather" });
  const { turn } = await runJob(first);
  assert.equal(turn.status, "done", JSON.stringify(turn));
  const { data } = await callTool("get_worksheet", { worksheetId });
  assert.match(data.dictation.exercises[1].items[2].prompt, /weather/);
  assert.match(data.dictation.exercises[1].items[0].prompt, /birds/);
});

test("edit_worksheet replaces one exercise and checks it again", async () => {
  const { data } = await callTool("get_worksheet", { worksheetId });
  const ex = { ...data.dictation.exercises[1], items: data.dictation.exercises[1].items.map((it) => ({ ...it, prompt: it.prompt.replace(/\(.*\)/, `(${it.answer} / ${it.answer}s / x)`) })) };
  const res = await callTool("edit_worksheet", { worksheetId, sheet: "dictation", exercise: 2, value: ex });
  assert.equal(res.worksheetId, worksheetId);
  assert.ok(Array.isArray(res.issues));
  await assert.rejects(callTool("edit_worksheet", { worksheetId, sheet: "dictation", exercise: 9, value: ex }), /No dictation exercise 9/);
});

test("exports Word and HTML files of every sheet", async () => {
  for (const format of ["docx", "html"]) {
    const { files } = await callTool("export_worksheet", { worksheetId, format });
    assert.deepEqual(files.map((f) => f.sheet), ["Lingo Launcher", "Dictation", "Answer Key"]);
    files.forEach((f) => assert.ok(fs.statSync(f.file).size > 1000, f.file));
  }
  const html = fs.readFileSync((await callTool("export_worksheet", { worksheetId, format: "html", sheets: ["dictation"] })).files[0].file, "utf8");
  assert.match(html, /<base href="file:/);
  assert.match(html, /@font-face/);
  assert.match(html, /swallows/);
});

test("a failed PDF export fails and keeps no old PDF in its place; a good one replaces it", async (t) => {
  const before = process.env.VM_BRIDGE_BROWSER;
  t.after(() => { if (before == null) delete process.env.VM_BRIDGE_BROWSER; else process.env.VM_BRIDGE_BROWSER = before; });
  const folder = path.join(DIR, "pdf-exports");
  // Node refuses the browser's flags and prints nothing: a browser that fails.
  process.env.VM_BRIDGE_BROWSER = process.execPath;
  const { files: [{ file }] } = await callTool("export_worksheet", { worksheetId, format: "html", sheets: ["dictation"], folder });
  const pdf = file.replace(/\.html$/, ".pdf");
  fs.writeFileSync(pdf, "%PDF-1.4 old");
  await assert.rejects(callTool("export_worksheet", { worksheetId, format: "pdf", sheets: ["dictation"], folder }), /PDF export failed/);
  assert.equal(fs.readFileSync(pdf, "utf8"), "%PDF-1.4 old", "the earlier PDF is left as it was");
  assert.deepEqual(fs.readdirSync(folder).filter((f) => f.includes(".part.")), [], "no half-written file is left behind");
  if (process.platform === "win32") return; // the stand-in browsers below are shell scripts
  const good = path.join(DIR, "good.pdf");
  fs.writeFileSync(good, minimalPdf("new"));
  const browser = (name, body) => {
    const f = path.join(DIR, `${name}.sh`);
    fs.writeFileSync(f, `#!/bin/sh\nfor a in "$@"; do case "$a" in --print-to-pdf=*) out="\${a#--print-to-pdf=}";; file:*) url="$a";; esac; done\n${body}\n`, { mode: 0o755 });
    return f;
  };
  const noPart = () => assert.deepEqual(fs.readdirSync(folder).filter((f) => f.includes(".part.")), [], "no half-written file is left behind");

  // Cut off mid-print (killed by the time-out) after the start of a PDF was written: fails, the old PDF stays.
  process.env.VM_BRIDGE_PDF_TIMEOUT_MS = "400";
  t.after(() => { delete process.env.VM_BRIDGE_PDF_TIMEOUT_MS; });
  process.env.VM_BRIDGE_BROWSER = browser("killed", 'printf "%%PDF-1.7\\n1 0 obj << /Type /Page >> endobj" > "$out"; exec sleep 5');
  await assert.rejects(callTool("export_worksheet", { worksheetId, format: "pdf", sheets: ["dictation"], folder }), /PDF export failed: the print was interrupted.*earlier PDF was left/);
  assert.equal(fs.readFileSync(pdf, "utf8"), "%PDF-1.4 old");
  noPart();
  delete process.env.VM_BRIDGE_PDF_TIMEOUT_MS;

  // The browser ends without an error but the file is cut short: fails, the old PDF stays.
  process.env.VM_BRIDGE_BROWSER = browser("short", `head -c 300 "${good}" > "$out"`);
  await assert.rejects(callTool("export_worksheet", { worksheetId, format: "pdf", sheets: ["dictation"], folder }), /the new PDF is incomplete/);
  assert.equal(fs.readFileSync(pdf, "utf8"), "%PDF-1.4 old");
  noPart();

  // Two sheets, the second fails: neither old PDF is replaced.
  const answerPdf = pdf.replace(/ - [^-]+\.pdf$/, " - Answer Key.pdf");
  fs.writeFileSync(answerPdf, "%PDF-1.4 old key");
  process.env.VM_BRIDGE_BROWSER = browser("half", `case "$url" in *answer*) exit 3;; esac; cp "${good}" "$out"`);
  await assert.rejects(callTool("export_worksheet", { worksheetId, format: "pdf", sheets: ["dictation", "answer"], folder }), /PDF export failed/);
  assert.equal(fs.readFileSync(pdf, "utf8"), "%PDF-1.4 old", "a sheet that printed waits for the others");
  noPart();

  // A whole PDF replaces the old one.
  process.env.VM_BRIDGE_BROWSER = browser("ok", `cp "${good}" "$out"`);
  const res = await callTool("export_worksheet", { worksheetId, format: "pdf", sheets: ["dictation"], folder });
  assert.equal(res.files[0].file, pdf);
  assert.equal(fs.readFileSync(pdf, "utf8"), minimalPdf("new"));
  noPart();
});

/** A small, valid one-page PDF (correct xref offsets). */
function minimalPdf(text) {
  const objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R >>`, `<< /Length ${text.length} >>\nstream\n${text}\nendstream`];
  let out = "%PDF-1.4\n";
  const at = objs.map((o, i) => { const pos = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return pos; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((p) => `${String(p).padStart(10, "0")} 00000 n \n`).join("")}`;
  return `${out}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
}

test("only a whole PDF counts as printed", () => {
  const f = path.join(DIR, "check.pdf");
  const whole = minimalPdf("hello there");
  const is = (txt) => { fs.writeFileSync(f, txt); return isCompletePdf(f); };
  assert.equal(is(whole), true);
  assert.equal(is(whole.slice(0, whole.length - 8)), false, "no %%EOF");
  assert.equal(is(whole.slice(0, 200)), false, "cut mid-file");
  assert.equal(is(whole.replace(/startxref\n\d+/, "startxref\n99999")), false, "startxref past the end");
  assert.equal(is(whole.replace("/Type /Page /Parent", "/Type /Pagex /Parent")), false, "no page");
  assert.equal(is("%PDF-1.4 old"), false);
  assert.equal(isCompletePdf(path.join(DIR, "missing.pdf")), false);
});

test("bad requests come back as messages the agent can act on", async () => {
  await assert.rejects(callTool("create_worksheet", { book: "CPP2", unit: 4, classProfile: "A_SENIOR", dictationTypes: ["D99"] }), /Not allowed for A Senior: D99/);
  await assert.rejects(callTool("create_worksheet", { book: "My own book", classProfile: "C_SENIOR", words: ["volcano"], fillWords: false }), /no part of speech or Greek|type/i);
  await assert.rejects(callTool("submit_answer", { jobId: "job_nope", answer: {} }), /No job/);
  assert.throws(() => parseAnswer("Here you go!"), /ONE JSON object/);
  assert.deepEqual(parseAnswer('Sure: {"a":1} done'), { a: 1 });
});

test("MCP: initialize, the tool list and a tool call", async () => {
  const init = await handleMessage({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "t", version: "1" } } });
  assert.equal(init.result.protocolVersion, "2025-03-26");
  assert.match(init.result.instructions, /submit_answer/);
  assert.equal(await handleMessage({ jsonrpc: "2.0", method: "notifications/initialized" }), null);
  const list = await handleMessage({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  assert.ok(list.result.tools.some((t) => t.name === "create_worksheet" && t.inputSchema.required.includes("book")));
  const call = await handleMessage({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "list_classes", arguments: {} } });
  assert.equal(call.result.isError, false);
  assert.equal(call.result.structuredContent.classes.length, 5);
  const bad = await handleMessage({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "get_worksheet", arguments: { worksheetId: "ws_none" } } });
  assert.equal(bad.result.isError, true);
});

test("HTTP: agents and the app's pages get in, other web pages and other hosts do not", async (t) => {
  const server = createBridgeServer({ port: 8797 });
  await new Promise((r) => server.listen(8797, "127.0.0.1", r));
  t.after(() => server.close());
  const base = "http://127.0.0.1:8797";
  const inbox = await fetch(`${base}/agent/inbox`, { headers: { Origin: "https://app.localhost" } });
  assert.equal(inbox.status, 200);
  assert.equal(inbox.headers.get("access-control-allow-origin"), "https://app.localhost");
  assert.ok((await inbox.json()).worksheets.some((w) => w.id === worksheetId));
  assert.equal((await fetch(`${base}/agent/inbox`, { headers: { Origin: "https://evil.example" } })).status, 403);
  assert.equal((await fetch(`${base}/agent/api/list_books`, { method: "POST", headers: { Origin: "https://evil.example" }, body: "{}" })).status, 403);
  const api = await (await fetch(`${base}/agent/api/list_books`, { method: "POST", body: "{}" })).json();
  assert.equal(api.ok, true);
  assert.equal(api.result.books.length, 3);
  const mcp = await (await fetch(`${base}/mcp`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) })).json();
  assert.ok(mcp.result.tools.length >= 10);
  assert.equal((await fetch(`${base}/mcp`, { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) })).status, 202);
  const spec = await (await fetch(`${base}/agent/openapi.json`)).json();
  assert.ok(spec.paths["/agent/api/create_worksheet"].post);
});

test("the app's inbox adds the agent's worksheets to the saved units and replaces an older copy", () => {
  const old = { id: "ws_1", savedAt: "2026-12-01T00:00:00Z", data: {}, form: {} };
  const mine = { id: "ws_mine", savedAt: "2026-12-10T00:00:00Z", data: {}, form: {} };
  const { merged, ids, since } = mergeAgentUnits([mine, old], [
    { id: "ws_1", savedAt: "x", sentAt: "2026-12-17T10:00:00Z", data: { v: 2 }, form: {} },
    { id: "bad id", data: {}, form: {} },
    { id: "ws_2", sentAt: "2026-12-17T09:00:00Z" },
  ]);
  assert.deepEqual(ids, ["ws_1"]);
  assert.deepEqual(merged.map((s) => s.id), ["ws_1", "ws_mine"]);
  assert.equal(merged[0].data.v, 2);
  assert.equal(since, "2026-12-17T10:00:00Z");
});
