/* Vocab Master Agent Bridge — the app's worksheet engine, run headless for an AI agent.
 *
 * The agent takes the place of the app's AI provider: the engine builds exactly the brief it would send to
 * DeepSeek / Gemini / ChatGPT, the agent writes the JSON, and the engine runs all of its own checks on it
 * (vocabulary table rebuilt from the teacher's rows, word scope, answer balance, retries, line repairs). So a
 * worksheet made by an agent is held to the same rules as one made in the app, and it costs no API calls.
 *
 * A job is a run of the engine that stops whenever it needs "the AI": the agent gets that request as a turn,
 * answers it with submitAnswer, and the run goes on until the next request or the end.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { AsyncLocalStorage } from "node:async_hooks";
import { randomBytes } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const RENDERER_DIR = path.join(ROOT, "desktop", "renderer");

/** Where the bridge keeps its worksheets and the engine's memory (variety of exercise mixes). */
export function dataDir() {
  return process.env.VM_BRIDGE_DIR
    || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), ".local", "share"), "Vocab Master Agent Bridge");
}
/** Where exported files go unless the agent names a folder. */
export function exportDir() {
  return process.env.VM_BRIDGE_EXPORTS || path.join(os.homedir(), "Documents", "Vocab Master Agent");
}

/* ── localStorage for the engine (signature history = no two mixes in a row alike), kept on disk ── */
function installStorage() {
  if (globalThis.localStorage && !globalThis.__vmBridgeStorage) return;
  const file = () => path.join(dataDir(), "engine-storage.json");
  let mem = null;
  const load = () => {
    if (mem) return mem;
    try { mem = new Map(Object.entries(JSON.parse(fs.readFileSync(file(), "utf8")))); } catch { mem = new Map(); }
    return mem;
  };
  const save = () => {
    fs.mkdirSync(dataDir(), { recursive: true });
    fs.writeFileSync(file(), JSON.stringify(Object.fromEntries(load())));
  };
  globalThis.__vmBridgeStorage = true;
  globalThis.localStorage = {
    getItem: (k) => (load().has(k) ? load().get(k) : null),
    setItem: (k, v) => { load().set(k, String(v)); save(); },
    removeItem: (k) => { load().delete(k); save(); },
    clear: () => { load().clear(); save(); },
    key: (i) => [...load().keys()][i] ?? null,
    get length() { return load().size; },
    reset: () => { mem = null; },
  };
}

let appPromise = null;
/** The app's engine (desktop/renderer/app.js), loaded once. */
export function engine() {
  if (!appPromise) {
    installStorage();
    appPromise = import(pathToFileURL(path.join(RENDERER_DIR, "app.js")).href).then((app) => {
      app.configureAi({ provider: "chatgpt", chatgpt: agentProvider });
      return app;
    });
  }
  return appPromise;
}

/* ── Jobs: the engine waits for the agent ────────────────────────────────────────────────────── */
const context = new AsyncLocalStorage();
const jobs = new Map();
const JOB_TTL = 3 * 60 * 60 * 1000;

function changed(job) {
  const waiters = job.waiters.splice(0);
  waiters.forEach((w) => w());
}

/** The engine's "AI provider": hands the request to the agent of the running job and waits for its answer. */
function agentProvider({ systemPrompt, userPrompt, retryHint }) {
  const job = context.getStore();
  if (!job) return Promise.reject(new Error("The bridge's engine was asked for AI outside a job."));
  return new Promise((resolve, reject) => {
    job.turn += 1;
    job.pending = { turn: job.turn, systemPrompt, userPrompt, retryHint: retryHint || "", resolve, reject };
    job.touched = Date.now();
    changed(job);
  });
}

function nextTurn(job) {
  if (job.pending || job.status !== "running") return Promise.resolve(turnView(job));
  return new Promise((resolve) => job.waiters.push(() => resolve(turnView(job))));
}

/** Starts a job; resolves with its first turn (a request for the agent) or its end. */
export async function startJob(kind, meta, run) {
  await engine();
  sweepJobs();
  const job = { id: `job_${randomBytes(6).toString("hex")}`, kind, meta, status: "running", turn: 0, pending: null, waiters: [], result: null, error: null, touched: Date.now() };
  jobs.set(job.id, job);
  context.run(job, () => {
    Promise.resolve().then(run).then(
      (result) => { job.status = "done"; job.result = result; job.pending = null; changed(job); },
      (err) => { job.status = "failed"; job.error = err?.message || String(err); job.pending = null; changed(job); },
    );
  });
  return nextTurn(job);
}

export function getJob(jobId) {
  const job = jobs.get(jobId);
  if (!job) throw new Error(`No job ${jobId} (jobs last 3 hours, and only in the bridge process that started them).`);
  return job;
}

export function jobState(jobId) { return turnView(getJob(jobId)); }

/** Inside a job: what the agent is asked to do in the next turns ("Fill in the word details", …). */
export function setStage(text) {
  const job = context.getStore();
  if (job) job.stage = text;
}

/** The agent's answer to the job's open request: a JSON object (or JSON text, code fences allowed). */
export async function submitAnswer(jobId, answer) {
  const job = getJob(jobId);
  if (!job.pending) throw new Error(job.status === "running" ? "This job is still working; call get_job." : `This job has ended (${job.status}).`);
  const data = parseAnswer(answer);
  const p = job.pending;
  job.pending = null;
  job.touched = Date.now();
  p.resolve(data);
  return nextTurn(job);
}

export function cancelJob(jobId) {
  const job = getJob(jobId);
  if (job.pending) { const p = job.pending; job.pending = null; p.reject(new Error("Cancelled by the agent.")); }
  return { jobId, cancelled: true };
}

function sweepJobs() {
  const now = Date.now();
  for (const [id, job] of jobs) if (now - job.touched > JOB_TTL) { if (job.pending) job.pending.reject(new Error("Job expired.")); jobs.delete(id); }
}

export function parseAnswer(answer) {
  if (answer && typeof answer === "object") return JSON.parse(JSON.stringify(answer));
  let text = String(answer ?? "").trim();
  const fence = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fence) text = fence[1];
  if (!text.startsWith("{")) {
    const a = text.indexOf("{"), b = text.lastIndexOf("}");
    if (a >= 0 && b > a) text = text.slice(a, b + 1);
  }
  try {
    const value = JSON.parse(text);
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("not an object");
    return value;
  } catch (err) {
    throw new Error(`The answer must be ONE JSON object (no prose around it): ${err.message}`);
  }
}

const TASKS = {
  create: "Write the whole worksheet JSON.",
  remake: "Write the one line again.",
  fix: "Rewrite only the listed lines.",
  rewrite: "Write the listed exercises.",
};

function turnView(job) {
  const base = { jobId: job.id, kind: job.kind };
  if (job.status === "done") return { ...base, status: "done", ...(job.result?.view || {}) };
  if (job.status === "failed") return { ...base, status: "failed", error: job.error };
  if (!job.pending) return { ...base, status: "working" };
  const p = job.pending;
  return {
    ...base,
    status: "needs_answer",
    turn: p.turn,
    stage: job.stage || TASKS[job.kind] || "",
    task: p.retryHint ? "The engine found problems in your last answer: answer again, fixing what FIX lists." : job.stage || TASKS[job.kind] || "Answer the request.",
    howToAnswer: "Call submit_answer with this jobId and ONE JSON object that follows the instructions (return only JSON, exactly the schema asked).",
    instructions: p.systemPrompt,
    request: p.userPrompt + (p.retryHint ? `\n\nFIX:\n${p.retryHint}` : ""),
  };
}

/* ── The worksheet store: one JSON per worksheet, in the app's saved-session shape ───────────── */
function wsDir() { return path.join(dataDir(), "worksheets"); }
function wsFile(id) {
  if (!/^ws_[\w-]+$/.test(id || "")) throw new Error(`Not a worksheet id: ${id}`);
  return path.join(wsDir(), `${id}.json`);
}

export function readWorksheet(id) {
  try { return JSON.parse(fs.readFileSync(wsFile(id), "utf8")); }
  catch (err) { if (err.code === "ENOENT") throw new Error(`No worksheet ${id}.`); throw err; }
}

export function writeWorksheet(entry) {
  fs.mkdirSync(wsDir(), { recursive: true });
  const file = wsFile(entry.id);
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(entry, null, 1));
  fs.renameSync(`${file}.tmp`, file);
  return entry;
}

export function listWorksheets() {
  let names = [];
  try { names = fs.readdirSync(wsDir()).filter((n) => n.endsWith(".json")); } catch { return []; }
  return names.map((n) => { try { return JSON.parse(fs.readFileSync(path.join(wsDir(), n), "utf8")); } catch { return null; } })
    .filter(Boolean).sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt)));
}

/** Worksheets sent to the app after `since` (ISO time): what the app's inbox picks up. */
export function inbox(since = "") {
  return listWorksheets().filter((e) => e.sentAt && (!since || e.sentAt > since));
}

export function newWorksheetId() { return `ws_agent_${Date.now()}_${randomBytes(3).toString("hex")}`; }
