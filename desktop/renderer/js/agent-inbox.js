/* Worksheets made by an AI agent through the Vocab Master Agent Bridge (bridge/ in the repo, http://127.0.0.1:8780)
 * arrive in the Library by themselves: while the bridge is running, the app asks it for the worksheets sent since
 * the last look and adds them to the saved units (one with the same id is replaced by the agent's newer copy).
 * Nothing runs when there is no bridge: one quiet try at start, then only when the window comes back into focus. */
import { getAllSavedSessions } from "../app.js";
import { SAVES_KEY, reconcile } from "./made.js";
import { emit } from "./state.js";
import { toast, plural } from "./ui.js";
import { mergeAgentUnits } from "../studio/agent-units.js";

const BRIDGE = "http://127.0.0.1:8780";
const SEEN_KEY = "vm_agent_inbox_since";
const LIVE_EVERY = 8000; // while the bridge answers
const RETRY_AFTER = 30000; // a focus after this long tries again

let timer = null;
let lastTry = 0;
let busy = false;

async function check() {
  if (busy) return;
  busy = true;
  lastTry = Date.now();
  try {
    const since = localStorage.getItem(SEEN_KEY) || "";
    const res = await fetch(`${BRIDGE}/agent/inbox?since=${encodeURIComponent(since)}`, { cache: "no-store" });
    if (!res.ok) throw new Error(String(res.status));
    const { worksheets } = await res.json();
    if (worksheets?.length) {
      const { merged, ids, since: newest } = mergeAgentUnits(getAllSavedSessions() || [], worksheets);
      if (ids.length) {
        localStorage.setItem(SAVES_KEY, JSON.stringify(merged));
        reconcile({ remote: true, changed: { [SAVES_KEY]: ids } });
        emit("library");
        toast(`${plural(ids.length, "worksheet")} from your AI agent ${ids.length === 1 ? "is" : "are"} in the Library.`, "ok");
      }
      if (newest > since) localStorage.setItem(SEEN_KEY, newest);
    }
    schedule(LIVE_EVERY);
  } catch {
    clearTimeout(timer); // no bridge: wait for the next focus
    timer = null;
  } finally {
    busy = false;
  }
}

function schedule(ms) {
  clearTimeout(timer);
  timer = setTimeout(() => { if (document.visibilityState !== "hidden") void check(); else schedule(ms); }, ms);
}

export function initAgentInbox() {
  if (typeof window === "undefined" || typeof fetch !== "function") return;
  void check();
  window.addEventListener("focus", () => { if (!timer && Date.now() - lastTry > RETRY_AFTER) void check(); });
}
