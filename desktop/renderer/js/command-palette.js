/* Global Command Palette (Ctrl+K) — jump to any studio screen, saved unit, test or practice set, or quick action. */
import { CLASS_PROFILES, getAllSavedSessions } from "../app.js";
import { $, esc, icon, el } from "./ui.js";
import { state, prefs, savePrefs, LEVEL_COLORS } from "./state.js";
import { actions } from "./actions.js";
import { openMade, recentDocs } from "./made.js";
import { openHelp, applyTheme } from "./dialogs.js";
import { projectorHasContent } from "./views/projector.js";
import { play } from "../arcade/audio.js";

let activePalette = null;

export function isCommandPaletteOpen() {
  return !!activePalette && activePalette.isConnected;
}

export function closeCommandPalette() {
  if (!activePalette) return false;
  const node = activePalette;
  activePalette = null;
  node.classList.add("closing");
  play("close");
  setTimeout(() => node.remove(), 170);
  return true;
}

function buildEntries({ newUnit }) {
  const nav = [
    { group: "Studio & Makers", id: "home", title: "Home", sub: "Studio dashboard & Ask Lingo", ico: "home", tone: "teal", run: () => actions.go("home") },
    { group: "Studio & Makers", id: "worksheets", title: "Worksheets", sub: "Lingo Launcher + Dictation sheets", ico: "file", tone: "terra", run: () => actions.go("worksheets") },
    { group: "Studio & Makers", id: "tests", title: "Test Maker", sub: "4 skills · Version B · answer key", ico: "clipboard", tone: "cobalt", run: () => actions.go("tests") },
    { group: "Studio & Makers", id: "practice", title: "Practice", sub: "Games & exercises · students, records & trophies", ico: "target", tone: "emerald", run: () => actions.go("practice") },
    { group: "Studio & Makers", id: "assistant", title: "Teacher assistant", sub: "Describe what you need in English or Greek", ico: "wand", tone: "ai", run: () => actions.go("assistant") },
    { group: "Studio & Makers", id: "lessons", title: "Lessons", sub: "Curated animated & voiced units", ico: "graduation", tone: "plum", run: () => actions.go("lessons") },
    { group: "Studio & Makers", id: "arcade", title: "Lingo Arcade", sub: "Smartboard classroom games", ico: "gamepad", tone: "rose", run: () => actions.openArcade() },
    ...(projectorHasContent() ? [{ group: "Studio & Makers", id: "projector", title: "Projector mode", sub: "Show sheets on the board & reveal answers", ico: "monitor", tone: "lime", run: () => actions.openProjector() }] : []),
    { group: "Studio & Makers", id: "library", title: "Library", sub: "All saved units, tests & practice sets", ico: "library", tone: "amber", run: () => actions.go("library") },
  ];

  const units = (getAllSavedSessions() || []).slice(0, 8).map((s) => ({
    group: "Recent Library",
    id: `unit:${s.id}`,
    title: s.label || "Worksheet unit",
    sub: `Worksheets · ${CLASS_PROFILES[s.profileId]?.label || s.profileId || ""}`,
    ico: "file",
    lvl: s.profileId,
    run: () => openMade("unit", s.id),
  }));

  const docs = recentDocs().slice(0, 8).map((d) => ({
    group: "Recent Library",
    id: `${d.kind}:${d.id}`,
    title: d.meta?.title || ({ test: "Test", practice: "Practice set" }[d.kind] || "Read-aloud dictation"),
    sub: `${{ test: "Test", practice: "Practice · press Enter to play" }[d.kind] || "Old dictation"}${d.meta?.classProfile ? ` · ${CLASS_PROFILES[d.meta.classProfile]?.label || ""}` : ""}`,
    ico: { test: "clipboard", practice: "target" }[d.kind] || "mic",
    lvl: d.meta?.classProfile,
    run: () => (d.kind === "practice" ? actions.playPractice?.(d.id) : d.kind === "dictation" ? actions.openProjector?.({ kind: "dictation", id: d.id, item: d }) : openMade(d.kind, d.id)),
  }));

  const acts = [
    { group: "Quick Actions", id: "act-new", title: "Start a new worksheet unit", sub: "Clear draft & pick class and book", ico: "plus", kbd: "Ctrl N", run: () => newUnit?.() },
    { group: "Quick Actions", id: "act-theme", title: document.documentElement.dataset.theme === "dark" ? "Switch to Light theme (Sunlit Atelier)" : "Switch to Dark theme (Velvet Observatory)", sub: "Toggle appearance immediately", ico: document.documentElement.dataset.theme === "dark" ? "sun" : "moon", run: () => {
      prefs.theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      play(prefs.theme === "dark" ? "themeDark" : "themeLight");
      savePrefs();
      applyTheme();
    } },
    { group: "Quick Actions", id: "act-settings", title: "Open Settings Studio", sub: "AI service, school name, voices & sync", ico: "settings", run: () => actions.openSettings({ focusKey: false }) },
    { group: "Quick Actions", id: "act-help", title: "Guide & keyboard shortcuts", sub: "How Vocab Master works", ico: "help", kbd: "?", run: () => openHelp() },
  ];

  return [...nav, ...units, ...docs, ...acts];
}

export function openCommandPalette({ newUnit } = {}) {
  if (isCommandPaletteOpen()) {
    closeCommandPalette();
    return;
  }
  const prevFocus = document.activeElement;
  const entries = buildEntries({ newUnit });
  let selectedIdx = 0;
  let filtered = entries;

  const backdrop = el(`
    <div class="cmd-backdrop" id="cmdPalette">
      <div class="cmd-dialog" role="dialog" aria-modal="true" aria-label="Quick jump">
        <div class="cmd-head">
          <span class="cmd-search-ico">${icon("search", "i-sm")}</span>
          <input class="cmd-input" id="cmdInput" type="search" placeholder="Jump to a screen, saved unit, test or action…" autocomplete="off" spellcheck="false" />
          <kbd class="cmd-esc">Esc</kbd>
        </div>
        <div class="cmd-list" id="cmdList" role="listbox"></div>
        <div class="cmd-foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> navigate</span>
          <span><kbd>Enter</kbd> open</span>
          <span><kbd>Esc</kbd> close</span>
        </div>
      </div>
    </div>
  `);

  const listEl = backdrop.querySelector("#cmdList");
  const input = backdrop.querySelector("#cmdInput");

  const runEntry = (item) => {
    if (!item) return;
    closeCommandPalette();
    try { prevFocus?.focus?.({ preventScroll: true }); } catch { /* ignore */ }
    item.run();
  };

  const renderList = () => {
    const q = input.value.trim().toLowerCase();
    filtered = q
      ? entries.filter((it) => `${it.title} ${it.sub} ${it.group}`.toLowerCase().includes(q))
      : entries;
    if (selectedIdx >= filtered.length) selectedIdx = Math.max(0, filtered.length - 1);

    if (!filtered.length) {
      listEl.innerHTML = `<div class="cmd-empty">${icon("search")}<span>No matching screen or saved item for “${esc(input.value.trim())}”.</span></div>`;
      return;
    }

    let lastGroup = "";
    listEl.innerHTML = filtered.map((it, idx) => {
      const head = it.group !== lastGroup ? `<div class="cmd-group">${esc(it.group)}</div>` : "";
      lastGroup = it.group;
      const lvlDot = it.lvl && LEVEL_COLORS[it.lvl] ? `<span class="cmd-lvl" style="background:${LEVEL_COLORS[it.lvl]}"></span>` : "";
      return `${head}<button type="button" class="cmd-item${idx === selectedIdx ? " active" : ""}" role="option" aria-selected="${idx === selectedIdx}" data-cmd-idx="${idx}">
        <span class="cmd-ico${it.tone ? ` tone-${it.tone}` : ""}">${icon(it.ico, "i-sm")}</span>
        <span class="cmd-text"><b>${esc(it.title)}</b><small>${esc(it.sub)}</small></span>
        ${lvlDot}
        ${it.kbd ? `<kbd class="cmd-kbd">${esc(it.kbd)}</kbd>` : ""}
      </button>`;
    }).join("");
  };

  const updateActive = () => {
    const rows = [...listEl.querySelectorAll(".cmd-item")];
    rows.forEach((r, idx) => {
      const on = idx === selectedIdx;
      r.classList.toggle("active", on);
      r.setAttribute("aria-selected", String(on));
      if (on) r.scrollIntoView({ block: "nearest" });
    });
  };

  input.addEventListener("input", () => { selectedIdx = 0; renderList(); });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (filtered.length) { selectedIdx = (selectedIdx + 1) % filtered.length; updateActive(); }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (filtered.length) { selectedIdx = (selectedIdx - 1 + filtered.length) % filtered.length; updateActive(); }
    } else if (e.key === "Enter") {
      e.preventDefault();
      runEntry(filtered[selectedIdx]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      closeCommandPalette();
      try { prevFocus?.focus?.({ preventScroll: true }); } catch { /* ignore */ }
    }
  });

  listEl.addEventListener("click", (e) => {
    const row = e.target.closest("[data-cmd-idx]");
    if (row) runEntry(filtered[Number(row.dataset.cmdIdx)]);
  });
  listEl.addEventListener("mousemove", (e) => {
    const row = e.target.closest("[data-cmd-idx]");
    if (!row) return;
    const idx = Number(row.dataset.cmdIdx);
    if (idx !== selectedIdx) { selectedIdx = idx; updateActive(); }
  });

  backdrop.addEventListener("mousedown", (e) => {
    if (e.target === backdrop) {
      closeCommandPalette();
      try { prevFocus?.focus?.({ preventScroll: true }); } catch { /* ignore */ }
    }
  });

  activePalette = backdrop;
  ($("overlayRoot") || document.body).appendChild(backdrop);
  play("open");
  renderList();
  requestAnimationFrame(() => input.focus());
}
