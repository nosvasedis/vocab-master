/* Vocab Master — natural voices worker: Kokoro-82M (Apache-2.0) speaking on this computer.
 * Runs off the main thread so the app stays smooth. The model (about 90 MB, 8-bit) downloads once from
 * Hugging Face and is kept in the browser cache; each voice (≈0.5 MB) is cached on first use.
 * Messages in:  { type: "load" } · { type: "speak", id, text, voice, speed, urgent } · { type: "urgent", id }
 * Messages out: { type: "progress", loaded, total } · { type: "ready", threads } · { type: "audio", id, samples, rate } · { type: "error", id?, message } */
import { KokoroTTS, env, transformersEnv } from "../../vendor/kokoro/kokoro.web.js";
import { KOKORO_MODEL as MODEL, KOKORO_DTYPE } from "../../studio/voice-cast.js";

const VENDOR = new URL("../../vendor/kokoro/", import.meta.url).href;
env.wasmPaths = VENDOR;
// Several threads only when the page is cross-origin isolated (the desktop app); 4 was the fastest in tests.
let threads = self.crossOriginIsolated ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) : 1;
transformersEnv.backends.onnx.wasm.numThreads = threads;

/*
 * The engine's threads are workers started by this worker from the engine's own script. In the desktop app (WebView2
 * with the app's own address) a worker can't start a worker from that address — the threads never start and the voices
 * hang without an error. Given an in-memory copy of the script, the engine starts its threads from the copy, which works
 * everywhere. If even that fails, one thread (slower, but it speaks).
 */
let threadsReady = null;
function prepareThreads() {
  threadsReady ||= (async () => {
    if (threads < 2) return;
    try {
      const res = await fetch(`${VENDOR}ort-wasm-simd-threaded.jsep.mjs`);
      if (!res.ok) throw new Error(String(res.status));
      const mjs = URL.createObjectURL(new Blob([await res.arrayBuffer()], { type: "text/javascript" }));
      transformersEnv.backends.onnx.wasm.wasmPaths = { mjs, wasm: `${VENDOR}ort-wasm-simd-threaded.jsep.wasm` };
    } catch {
      threads = 1;
      transformersEnv.backends.onnx.wasm.numThreads = 1;
    }
  })();
  return threadsReady;
}

let loading = null;
const files = new Map(); // file → { loaded, total }

function load() {
  loading ||= prepareThreads().then(() => KokoroTTS.from_pretrained(MODEL, {
    dtype: KOKORO_DTYPE,
    device: "wasm",
    progress_callback: (p) => {
      if (p.status !== "progress" || !p.total) return;
      files.set(p.file, { loaded: p.loaded, total: p.total });
      let loaded = 0, total = 0;
      for (const f of files.values()) { loaded += f.loaded; total += f.total; }
      postMessage({ type: "progress", loaded, total });
    },
  })).then((tts) => { postMessage({ type: "ready", threads }); return tts; })
    .catch((e) => { loading = null; throw e; });
  return loading;
}

/*
 * One sentence at a time: the engine is single-file. In order, except that a clip someone is waiting to hear (Play,
 * an audio file: `urgent`) goes before the clips made in the background for later (warmScripts).
 */
const jobs = [];
let busy = false;
async function pump() {
  if (busy || !jobs.length) return;
  busy = true;
  const i = Math.max(0, jobs.findIndex((j) => j.urgent));
  const data = jobs.splice(i, 1)[0];
  try {
    const tts = await load();
    const out = await tts.generate(data.text, { voice: data.voice, speed: data.speed || 1 });
    const samples = out.audio instanceof Float32Array ? out.audio : new Float32Array(out.audio);
    postMessage({ type: "audio", id: data.id, samples, rate: out.sampling_rate }, [samples.buffer]);
  } catch (e) {
    postMessage({ type: "error", id: data.id, message: String(e?.message || e) });
  } finally {
    busy = false;
    pump();
  }
}
self.onmessage = ({ data }) => {
  if (data?.type === "load") {
    load().catch((e) => postMessage({ type: "error", message: String(e?.message || e) }));
    return;
  }
  if (data?.type === "urgent") {
    const job = jobs.find((j) => j.id === data.id);
    if (job) job.urgent = true;
    return;
  }
  if (data?.type !== "speak") return;
  jobs.push(data);
  pump();
};
