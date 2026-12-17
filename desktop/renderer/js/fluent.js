/* ══════════════════════════════════════════════════════════════════
   Vocab Master — Fluid-Fluent Motion & Pointer Light System
   ══════════════════════════════════════════════════════════════════ */

const FLUENT_SELECTOR = [
  ".fluent",
  ".hm-bento-card",
  ".hm-quick",
  ".hm-doc",
  ".level-card",
  ".book-card",
  ".mk-choice",
  ".tp-card",
  ".dc-src",
  ".style-card",
  ".lib-card",
  ".lsn-unit",
  ".provider-opt",
  ".as-starter",
  ".game-card",
  ".dp-book",
  ".dp-unit",
  ".dp-card",
].join(", ");

let fluentReady = false;
let morphTimer = 0;

/** Track pointer coordinates inside interactive cards for Fluent radial sheen. */
export function initFluentMotion() {
  if (fluentReady) return;
  fluentReady = true;

  const canHover = window.matchMedia?.("(hover: hover) and (pointer: fine)").matches;
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (!canHover || reduced) return;

  let raf = 0;
  let lastX = 0;
  let lastY = 0;
  let lastTarget = null;

  const update = () => {
    raf = 0;
    const hit = document.elementFromPoint(lastX, lastY);
    const el = hit?.closest?.(FLUENT_SELECTOR) || null;
    if (lastTarget && lastTarget !== el) {
      lastTarget.classList.remove("is-fluent-hot");
    }
    if (!el || el.disabled) {
      lastTarget = null;
      return;
    }
    const r = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${(lastX - r.left).toFixed(1)}px`);
    el.style.setProperty("--my", `${(lastY - r.top).toFixed(1)}px`);
    el.classList.add("is-fluent-hot");
    lastTarget = el;
  };

  document.addEventListener("pointermove", (e) => {
    if (e.pointerType && e.pointerType !== "mouse" && e.pointerType !== "pen") return;
    lastX = e.clientX;
    lastY = e.clientY;
    if (!raf) raf = requestAnimationFrame(update);
  }, { passive: true });

  document.addEventListener("pointerleave", () => {
    if (lastTarget) {
      lastTarget.classList.remove("is-fluent-hot");
      lastTarget = null;
    }
  }, { passive: true });
}

/** Smoothly run a DOM state change using the View Transitions API with graceful fallback. */
export function runViewTransition(update, { types = [], origin = null } = {}) {
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const root = document.documentElement;
  if (origin && typeof origin.getBoundingClientRect === "function") {
    const r = origin.getBoundingClientRect();
    root.style.setProperty("--vt-x", `${(r.left + r.width / 2).toFixed(1)}px`);
    root.style.setProperty("--vt-y", `${(r.top + r.height / 2).toFixed(1)}px`);
  } else if (origin && typeof origin.x === "number" && typeof origin.y === "number") {
    root.style.setProperty("--vt-x", `${origin.x.toFixed(1)}px`);
    root.style.setProperty("--vt-y", `${origin.y.toFixed(1)}px`);
  } else {
    root.style.setProperty("--vt-x", "50%");
    root.style.setProperty("--vt-y", "50%");
  }
  if (reduced || typeof document.startViewTransition !== "function") {
    update();
    return { used: false, vt: null };
  }
  try {
    const vt = types.length
      ? document.startViewTransition({ update, types })
      : document.startViewTransition(update);
    vt?.finished?.catch?.(() => {});
    return { used: true, vt };
  } catch {
    try {
      const vt = document.startViewTransition(update);
      vt?.finished?.catch?.(() => {});
      return { used: true, vt };
    } catch {
      update();
      return { used: false, vt: null };
    }
  }
}

/** Radial ripple (or fallback surface cross-fade) when switching between Light & Dark themes. */
export function triggerThemeMorph(applyFn, originEl = null) {
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (reduced) {
    return typeof applyFn === "function" ? applyFn() : undefined;
  }
  const root = document.documentElement;
  root.classList.add("theme-morph");
  clearTimeout(morphTimer);
  morphTimer = setTimeout(() => root.classList.remove("theme-morph"), 480);
  if (typeof applyFn === "function") {
    return runViewTransition(applyFn, { types: ["theme-ripple"], origin: originEl });
  }
  return undefined;
}
