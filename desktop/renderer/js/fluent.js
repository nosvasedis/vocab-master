/* ══════════════════════════════════════════════════════════════════
   Vocab Master — Fluid-Fluent Motion, Pointer Light & Sliding Indicator
   ══════════════════════════════════════════════════════════════════ */

const FLUENT_SELECTOR = [
  ".fluent",
  ".hm-bento-card",
  ".hm-quick",
  ".hm-doc",
  ".level-card",
  ".book-card",
  ".mk-choice",
  ".style-card",
  ".lib-card",
  ".lsn-unit",
  ".provider-opt",
  ".as-starter",
].join(", ");

let fluentReady = false;
let morphTimer = 0;

/** Track pointer coordinates inside interactive cards and nav items for Fluent radial sheen. */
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

/** Smoothly cross-fade surface colors when switching between Light & Dark themes. */
export function triggerThemeMorph() {
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (reduced) return;
  const root = document.documentElement;
  root.classList.add("theme-morph");
  clearTimeout(morphTimer);
  morphTimer = setTimeout(() => root.classList.remove("theme-morph"), 280);
}

/** Position and tint the sliding glass active pill inside the sidebar nav. */
export function syncSidebarIndicator() {
  const nav = document.getElementById("sbNav");
  const ind = document.getElementById("sbIndicator");
  if (!nav || !ind) return;

  const active = nav.querySelector(".sb-item.active");
  if (!active || active.offsetHeight === 0) {
    ind.style.opacity = "0";
    return;
  }

  const navRect = nav.getBoundingClientRect();
  const itemRect = active.getBoundingClientRect();
  const top = itemRect.top - navRect.top + nav.scrollTop;
  const height = itemRect.height;

  const tone = getComputedStyle(active).getPropertyValue("--nav-tone").trim();
  if (tone) ind.style.setProperty("--ind-tone", tone);

  ind.style.height = `${Math.round(height)}px`;
  ind.style.transform = `translate3d(0, ${Math.round(top)}px, 0)`;
  ind.style.opacity = "1";
}
