/* Settings and Help dialogs. */
import { teachingHtml, mountTeaching } from "./teaching-settings.js";
import { rosterHtml, mountRoster } from "./roster-ui.js";
import { $, esc, icon, openDialog, toast } from "./ui.js";
import { desktop, getApiKey, setApiKey, checkApiKey, getProvider, setProvider, getChatGPT, chatgptReady, isAiReady, PROVIDERS } from "./bridge.js";
import { chatgptSettingsHtml, mountChatGPTSettings } from "./chatgpt-settings.js";
import { prefs, savePrefs, soundPrefs } from "./state.js";
import { configureAudio, play } from "../arcade/audio.js";
import { PICTURE_STYLES } from "./pictures.js";
import { actions } from "./actions.js";
import { accountSectionHtml, mountAccount } from "./sync/account-ui.js";
import { updatesSectionHtml, wireUpdatesSection } from "./updates.js";
import { ENGINES } from "../studio/voice-cast.js";
import { triggerThemeMorph } from "./fluent.js";
import { chosenEngine, setEngine, activeEngine, studioAvailable, naturalSupported, naturalDownloaded, prepareNatural, playSample, NATURAL_DOWNLOAD_MB } from "./voices/listening.js";

/** Settings → Sound → Listening voices: choose, download the natural voices, hear a sample. */
function mountVoiceSettings(q) {
  const select = q("#setVoices");
  const hint = q("#setVoicesHint");
  const download = q("#setVoicesDownload");
  const sample = q("#setVoicesSample");
  let player = null;
  let downloading = false;
  const render = async () => {
    const choice = chosenEngine();
    const have = await naturalDownloaded();
    const uses = activeEngine();
    let text = "";
    if (choice === "studio" && !studioAvailable()) text = "Add a Gemini key above (and Save) to use the studio voices. Until then the natural voices read.";
    else if (choice === "studio") text = "Lifelike voices from Google Gemini, paid by your Gemini key: about 1 cent per minute of listening. Each listening is made once and kept on this computer.";
    else if (choice === "natural" && !naturalSupported()) text = "This computer can't run the natural voices; the computer voices read instead.";
    else if (choice === "natural") text = have ? "Natural voices are on this computer: free, and they work offline." : `Free voices made on this computer. They download once (about ${NATURAL_DOWNLOAD_MB} MB) the first time you play a listening — or now.`;
    else text = "The voices built into the computer. Always there, but robotic.";
    if (!downloading) hint.textContent = text;
    download.classList.toggle("hidden", !(uses === "natural" || choice === "studio") || have || !naturalSupported());
    sample.disabled = downloading;
  };
  select.addEventListener("change", () => { setEngine(select.value); player?.stop(); render(); });
  download.addEventListener("click", async () => {
    downloading = true;
    download.disabled = true;
    try {
      await prepareNatural((p) => { hint.textContent = `Downloading the natural voices… ${Math.round(p * 100)}%`; });
      toast("The natural voices are ready on this computer.", "ok");
    } catch (e) { toast(e.message, "error"); }
    downloading = false;
    download.disabled = false;
    render();
  });
  sample.addEventListener("click", () => {
    if (player) { player.stop(); player = null; sample.innerHTML = `${icon("play", "i-sm")}Hear a sample`; render(); return; }
    sample.innerHTML = `${icon("pause", "i-sm")}Stop`;
    let ctl = null;
    const mine = () => !!ctl && player === ctl; // a stopped sample must not touch the next one
    ctl = playSample({
      onStatus: (st) => {
        if (!mine()) return;
        if (st.phase === "download") hint.textContent = `Downloading the natural voices… ${Math.round((st.progress || 0) * 100)}%`;
        else if (st.phase === "prepare") hint.textContent = "Making the sample…";
        else if (st.phase === "fallback") toast(st.message, "warn");
        else render();
      },
      onEnd: () => { if (!mine()) return; player = null; sample.innerHTML = `${icon("play", "i-sm")}Hear a sample`; render(); },
    });
    player = ctl;
  });
  render();
}

export function applyTheme() {
  const dark = prefs.theme === "dark" || (prefs.theme === "system" && window.matchMedia?.("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

const PROVIDER_CARDS = {
  gemini: { tag: "Free", tagTone: "success", blurb: "Free tier with a Google AI Studio key — daily limits apply." },
  deepseek: { tag: "Pay as you go", tagTone: "", blurb: "Very low cost per unit; needs a topped-up DeepSeek account." },
  chatgpt: { tag: "Your plan", tagTone: "", blurb: "Connect ChatGPT and choose a model. Uses your plan's allowance." },
};

export function openSettings({ focusKey = true, tab = "ai", levelId = "" } = {}) {
  let provider = getProvider();
  let activeTab = tab || "ai";
  // Keys being edited, per provider, until Save. Only keys the teacher actually edited are written on Save:
  // writing them all would put back a stale copy over a key that synced in while the dialog was open.
  const drafts = { deepseek: getApiKey("deepseek"), gemini: getApiKey("gemini") };
  const edited = new Set();
  let chatgptPanel;
  let offKeys = () => {};
  let offRoster = () => {};
  const navTabs = [
    ["ai", "sparkles", "AI & Models", "Provider & keys"],
    ["teaching", "graduation", "My classes", "Learning goals & support"],
    ["students", "users", "Students & teams", "Names, avatars & teams"],
    ["account", "key", "Account & Sync", "Profile & backup"],
    ["worksheets", "file", "Worksheets", "School header & art"],
    ["appearance", "palette", "Appearance", "Theme & sidebar"],
    ["sound", "volume", "Sound & Voices", "Audio & narration"],
    ["system", "shield", "Updates & Data", "Version & folder"],
  ];
  openDialog({
    title: "Settings Studio",
    subtitle: "Configure AI, your school header, theme, voices and cloud sync.",
    iconName: "settings",
    size: "settings-studio",
    body: `
      <div class="set-layout">
        <nav class="set-nav" aria-label="Settings sections">
          ${navTabs.map(([id, ico, label, sub]) => `
            <button type="button" class="set-nav-item${activeTab === id ? " active" : ""}" data-set-tab="${id}" aria-pressed="${activeTab === id}">
              <span class="set-nav-ico">${icon(ico, "i-sm")}</span>
              <span class="set-nav-text"><b>${esc(label)}</b><small>${esc(sub)}</small></span>
              ${id === "ai" ? `<span class="set-nav-dot${isAiReady() ? " on" : ""}" id="setNavAiDot" aria-hidden="true"></span>` : ""}
            </button>`).join("")}
        </nav>
        <div class="set-content">
          <div class="set-pane${activeTab === "ai" ? " active" : " hidden"}" data-set-pane="ai">
            <section class="settings-section">
              <div class="set-pane-head">
                <h4>AI service</h4>
                <p class="hint">Pick the AI model that writes your worksheets, tests, practice sentences and Teacher Assistant replies.</p>
              </div>
              <div class="provider-pick">
                ${["gemini", "deepseek", "chatgpt"].map((id) => `<button type="button" class="provider-opt" data-provider="${id}" aria-pressed="false">
                  <span class="po-top"><strong>${esc(PROVIDERS[id].name)}</strong><span class="badge ${PROVIDER_CARDS[id].tagTone}">${esc(PROVIDER_CARDS[id].tag)}</span></span>
                  <span class="po-blurb">${esc(PROVIDER_CARDS[id].blurb)}</span>
                  <span class="po-state" data-provider-state="${id}"></span>
                </button>`).join("")}
              </div>
              <div id="apiKeySettings">
                <label class="label" for="setKey" id="setKeyLabel"></label>
                <div class="key-row">
                  <div class="input-group">
                    ${icon("key", "i-sm")}
                    <input class="input" id="setKey" type="password" autocomplete="off" spellcheck="false" ${focusKey && activeTab === "ai" ? "autofocus" : ""} />
                    <div class="input-suffix"><button type="button" class="icon-btn sm" id="setKeyEye" aria-label="Show or hide key">${icon("eye", "i-sm")}</button></div>
                  </div>
                  <button type="button" class="btn btn-secondary" id="setKeyTest">Test</button>
                </div>
                <div id="setKeyStatus" class="hidden"></div>
                <p class="hint" id="setKeyHint"></p>
              </div>
              ${chatgptSettingsHtml()}
            </section>
          </div>

          <div class="set-pane${activeTab === "teaching" ? " active" : " hidden"}" data-set-pane="teaching">${teachingHtml()}</div>
          <div class="set-pane${activeTab === "students" ? " active" : " hidden"}" data-set-pane="students">${rosterHtml()}</div>
          <div class="set-pane${activeTab === "account" ? " active" : " hidden"}" data-set-pane="account">
            ${accountSectionHtml()}
          </div>

          <div class="set-pane${activeTab === "worksheets" ? " active" : " hidden"}" data-set-pane="worksheets">
            <section class="settings-section">
              <div class="set-pane-head">
                <h4>Worksheets &amp; School Identity</h4>
                <p class="hint">Personalize the top banner of every printed sheet, Word file and PDF.</p>
              </div>
              <div class="field">
                <label class="label" for="setSchool">School name <span class="opt">optional — printed at the top of every sheet</span></label>
                <input class="input" id="setSchool" maxlength="60" placeholder="e.g. Frontistirio English Plus" value="${esc(prefs.schoolName || "")}" autocomplete="off" />
              </div>
              <div class="set-school-preview" id="setSchoolPreview" aria-hidden="true">
                <div class="ssp-paper">
                  <div class="ssp-top">
                    <span class="ssp-school" id="setSchoolPreviewName">${esc(prefs.schoolName || "Your School Name")}</span>
                    <span class="ssp-tag">Lingo Launcher</span>
                  </div>
                  <div class="ssp-title">Unit 4 · Vocabulary &amp; Practice</div>
                  <div class="ssp-lines"><i></i><i></i><i class="short"></i></div>
                </div>
              </div>
              <div class="field">
                <label class="label" for="setPics">Pictures <span class="opt">worksheets, Word files and games</span></label>
                <select class="select" id="setPics">${Object.entries(PICTURE_STYLES).map(([id, s]) => `<option value="${id}" ${prefs.pictureStyle === id ? "selected" : ""}>${esc(s.label)} — ${esc(s.hint)}</option>`).join("")}</select>
                <p class="hint">Pictures by <a href="https://openmoji.org" target="_blank" rel="noopener">OpenMoji</a> (CC BY-SA 4.0), <a href="https://github.com/microsoft/fluentui-emoji" target="_blank" rel="noopener">Microsoft Fluent Emoji</a> (MIT) and <a href="https://lucide.dev" target="_blank" rel="noopener">Lucide</a> (ISC).</p>
              </div>
            </section>
          </div>

          <div class="set-pane${activeTab === "appearance" ? " active" : " hidden"}" data-set-pane="appearance">
            <section class="settings-section">
              <div class="set-pane-head">
                <h4>Theme &amp; Workspace</h4>
                <p class="hint">Sunlit Atelier for bright classrooms, Velvet Observatory for evening prep.</p>
              </div>
              <div class="theme-pick">
                ${["light", "dark", "system"].map((t) => `<button type="button" class="theme-opt${prefs.theme === t ? " active" : ""}" data-theme-opt="${t}">
                  <span class="theme-swatch ${t}"><i></i><i></i></span>${t === "system" ? "Match Windows" : t === "light" ? "Sunlit Light" : "Velvet Dark"}</button>`).join("")}
              </div>
              <label class="switch set-switch-card"><input type="checkbox" id="setSidebarPin" ${!prefs.sidebarCompact ? "checked" : ""} /><span class="track"></span><span class="sw-text">Keep sidebar expanded<small>Show full labels beside the canvas instead of compact icon dock (<kbd>Ctrl+B</kbd>)</small></span></label>
            </section>
          </div>

          <div class="set-pane${activeTab === "sound" ? " active" : " hidden"}" data-set-pane="sound">
            <section class="settings-section">
              <div class="set-pane-head">
                <h4>Sound &amp; Listening Voices</h4>
                <p class="hint">Adjust studio audio feedback, smartboard game effects, and offline listening voices.</p>
              </div>
              <div class="field">
                <label class="label" for="setVolume">Volume <span class="opt" id="setVolumeVal">${prefs.volume ?? 80}%</span></label>
                <div class="volume-row">
                  ${icon("volume-off", "i-sm")}
                  <input type="range" class="range" id="setVolume" min="0" max="100" step="5" value="${prefs.volume ?? 80}" aria-label="Volume" />
                  ${icon("volume", "i-sm")}
                  <button type="button" class="btn btn-secondary btn-sm" id="setSoundTest" data-sound="none">${icon("play", "i-sm")}Test</button>
                </div>
              </div>
              <label class="switch"><input type="checkbox" id="setUiSounds" ${prefs.uiSounds !== false ? "checked" : ""} /><span class="track"></span><span class="sw-text">Interface sounds<small>Pencil taps, page turns and soft kalimba notes while you build worksheets</small></span></label>
              <label class="switch"><input type="checkbox" id="setSfx" ${prefs.sfx ? "checked" : ""} /><span class="track"></span><span class="sw-text">Game and lesson sounds<small>Chimes for right and wrong answers, timers, fanfares and Lingo Live music</small></span></label>
              <label class="switch"><input type="checkbox" id="setTts" ${prefs.tts ? "checked" : ""} /><span class="track"></span><span class="sw-text">Read words aloud<small>The recorded voice, or the computer's English voice</small></span></label>
              <div class="field">
                <label class="label" for="setSoundQuality">Sound quality <span class="opt">for older or slower computers</span></label>
                <select class="select" id="setSoundQuality">
                  ${[["auto", "Automatic — lighter sound on slower computers"], ["high", "Rich — warm echo and fuller music"], ["light", "Light — lowest CPU use, best for old PCs"]].map(([v, l]) => `<option value="${v}" ${(prefs.soundQuality || "auto") === v ? "selected" : ""}>${l}</option>`).join("")}
                </select>
              </div>
              <div class="field">
                <label class="label" for="setVoices">Listening voices <span class="opt">tests, worksheets and Practice</span></label>
                <select class="select" id="setVoices">${Object.entries(ENGINES).map(([id, e]) => `<option value="${id}" ${chosenEngine() === id ? "selected" : ""}>${esc(e.label)} — ${esc(e.note)}</option>`).join("")}</select>
                <p class="hint" id="setVoicesHint"></p>
                <div class="voices-actions">
                  <button type="button" class="btn btn-secondary btn-sm" id="setVoicesSample" data-sound="none">${icon("play", "i-sm")}Hear a sample</button>
                  <button type="button" class="btn btn-secondary btn-sm hidden" id="setVoicesDownload">${icon("download", "i-sm")}Download the natural voices now</button>
                </div>
              </div>
            </section>
          </div>

          <div class="set-pane${activeTab === "system" ? " active" : " hidden"}" data-set-pane="system">
            ${updatesSectionHtml()}
            <section class="settings-section">
              <h4>Your data</h4>
              <p class="hint" id="setDataInfo">${desktop() ? "Units, settings and backups are saved on this computer." : "Units are saved in this browser's storage."}</p>
              ${desktop() ? `<div><button type="button" class="btn btn-secondary btn-sm" id="setDataFolder">${icon("folder", "i-sm")}Open data folder</button></div>` : ""}
            </section>
          </div>
        </div>
      </div>`,
    foot: `<button type="button" class="btn btn-danger-ghost btn-sm" id="setKeyRemove">Remove key</button>
      <span class="set-autosave hidden" id="setAutosave">${icon("check-circle", "i-sm")}Students &amp; teams are saved as you go</span>
      <span class="spacer"></span>
      <button type="button" class="btn btn-secondary" data-close>Close</button>
      <button type="button" class="btn btn-primary" id="setSave">Save changes</button>`,
    onMount(root, close) {
      const q = (s) => root.querySelector(s);
      const saveTeaching = mountTeaching(root, levelId);
      offRoster = mountRoster(root);
      wireUpdatesSection(root);
      const input = q("#setKey");
      const status = q("#setKeyStatus");
      const show = (cls, text) => {
        status.className = `key-status ${cls}`;
        status.innerHTML = `${icon(cls === "ok" ? "check-circle" : cls === "info" ? "info" : "alert", "i-sm")}<span>${esc(text)}</span>`;
      };
      const where = desktop() ? "encrypted on this computer" : "in this browser";
      const syncRemoveVisibility = () => {
        q("#setKeyRemove").classList.toggle("hidden", activeTab !== "ai" || provider === "chatgpt");
        q("#setAutosave")?.classList.toggle("hidden", activeTab !== "students");
      };
      const switchTab = (next) => {
        activeTab = next;
        root.querySelectorAll("[data-set-tab]").forEach((b) => {
          const on = b.dataset.setTab === activeTab;
          b.classList.toggle("active", on);
          b.setAttribute("aria-pressed", String(on));
        });
        root.querySelectorAll("[data-set-pane]").forEach((p) => {
          const on = p.dataset.setPane === activeTab;
          p.classList.toggle("active", on);
          p.classList.toggle("hidden", !on);
        });
        syncRemoveVisibility();
      };
      root.querySelectorAll("[data-set-tab]").forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.setTab)));
      const schoolInput = q("#setSchool");
      const schoolPreviewName = q("#setSchoolPreviewName");
      const syncSchoolPreview = () => {
        const val = schoolInput.value.trim();
        schoolPreviewName.textContent = val || "Your School Name";
        schoolPreviewName.classList.toggle("is-placeholder", !val);
      };
      schoolInput.addEventListener("input", syncSchoolPreview);
      syncSchoolPreview();
      q("#setSidebarPin")?.addEventListener("change", (e) => {
        prefs.sidebarCompact = !e.target.checked;
        prefs.sidebarPinned = e.target.checked;
        savePrefs();
        const compact = !!prefs.sidebarCompact || window.matchMedia("(max-width: 1100px)").matches;
        document.getElementById("app")?.classList.toggle("sb-compact", compact);
        document.getElementById("sbPin")?.setAttribute("aria-pressed", String(!compact));
      });
      const renderProvider = () => {
        const p = PROVIDERS[provider];
        root.querySelectorAll("[data-provider]").forEach((b) => { b.classList.toggle("active", b.dataset.provider === provider); b.setAttribute("aria-pressed", String(b.dataset.provider === provider)); });
        q("#apiKeySettings").classList.toggle("hidden", provider === "chatgpt");
        q("#chatgptSettings").classList.toggle("hidden", provider !== "chatgpt");
        syncRemoveVisibility();
        const navDot = q("#setNavAiDot");
        if (navDot) navDot.classList.toggle("on", provider === "chatgpt" ? getChatGPT().sharing : !!drafts[provider]);
        root.querySelectorAll("[data-provider-state]").forEach((s) => {
          if (s.dataset.providerState === "chatgpt") {
            s.textContent = getChatGPT().sharing ? "Plan connected" : getChatGPT().connected ? "Plan permission needed" : "Not connected";
            s.classList.toggle("has-key", getChatGPT().sharing);
            return;
          }
          s.textContent = drafts[s.dataset.providerState] ? "Key added" : "No key yet";
          s.classList.toggle("has-key", !!drafts[s.dataset.providerState]);
        });
        if (provider === "chatgpt") return;
        q("#setKeyLabel").textContent = `${p.name} API key`;
        input.placeholder = p.placeholder;
        input.value = drafts[provider];
        q("#setKeyRemove").disabled = !drafts[provider];
        status.className = "hidden";
        q("#setKeyHint").innerHTML = provider === "gemini"
          ? `Get a key at <a href="${p.keyUrl}" target="_blank" rel="noopener">${p.keyHost}</a>. Free tier limits or your project's billing apply. Eligible Google AI Pro developer credits can cover usage when activated for that project. Stored ${where}. The app sends your word lists and exercise instructions; avoid entering student data.`
          : `Stored ${where} and only ever sent to DeepSeek. Get a key at <a href="${p.keyUrl}" target="_blank" rel="noopener">${p.keyHost}</a>.`;
      };
      root.querySelectorAll("[data-provider]").forEach((b) => b.addEventListener("click", () => {
        if (provider !== "chatgpt") drafts[provider] = input.value.trim();
        provider = b.dataset.provider;
        renderProvider();
        if (provider === "chatgpt") chatgptPanel.load();
        else input.focus();
      }));
      input.addEventListener("input", () => {
        drafts[provider] = input.value.trim();
        edited.add(provider);
        q("#setKeyRemove").disabled = !drafts[provider];
        root.querySelector(`[data-provider-state="${provider}"]`).textContent = drafts[provider] ? "Key added" : "No key yet";
      });
      q("#setKeyEye").addEventListener("click", () => { input.type = input.type === "password" ? "text" : "password"; });
      q("#setKeyTest").addEventListener("click", async () => {
        const k = input.value.trim();
        if (!k) { show("error", `Paste your ${PROVIDERS[provider].name} key first.`); return; }
        const btn = q("#setKeyTest");
        btn.classList.add("is-loading");
        btn.disabled = true;
        show("info", `Checking with ${PROVIDERS[provider].name}…`);
        try {
          const res = await checkApiKey(k, provider);
          show(res.tone, res.message);
        } catch (e) {
          show("error", e.message || String(e));
        } finally {
          btn.classList.remove("is-loading");
          btn.disabled = false;
        }
      });
      root.querySelectorAll("[data-theme-opt]").forEach((b) => b.addEventListener("click", () => {
        prefs.theme = b.dataset.themeOpt;
        savePrefs();
        triggerThemeMorph(() => {
          applyTheme();
          root.querySelectorAll("[data-theme-opt]").forEach((x) => x.classList.toggle("active", x === b));
        }, b);
      }));
      // Sound settings apply at once, so the teacher hears the change.
      const applySound = () => { savePrefs(); configureAudio(soundPrefs()); };
      q("#setSfx").addEventListener("change", (e) => { prefs.sfx = e.target.checked; applySound(); if (prefs.sfx) play("correct"); });
      q("#setTts").addEventListener("change", (e) => { prefs.tts = e.target.checked; applySound(); });
      q("#setUiSounds").addEventListener("change", (e) => { prefs.uiSounds = e.target.checked; applySound(); });
      q("#setSoundQuality").addEventListener("change", (e) => { prefs.soundQuality = e.target.value; applySound(); });
      const volume = q("#setVolume");
      volume.addEventListener("input", () => {
        prefs.volume = Number(volume.value);
        q("#setVolumeVal").textContent = `${prefs.volume}%`;
        applySound();
      });
      volume.addEventListener("change", () => play("select"));
      q("#setSoundTest").addEventListener("click", () => {
        if (!prefs.volume) { toast("The volume is at 0%. Slide it up to hear sounds.", "info"); return; }
        play(prefs.sfx ? "correct" : "success") || play("success") || toast("Sounds are switched off. Turn on interface or game sounds.", "info");
      });
      mountVoiceSettings(q);
      q("#setDataFolder")?.addEventListener("click", () => desktop()?.openDataFolder());
      if (desktop()) {
        desktop().info().then((info) => {
          const p = q("#setDataInfo");
          if (p) p.textContent = `Saved in ${info.userData}`;
        }).catch(() => {});
      }
      q("#setKeyRemove").addEventListener("click", () => {
        setApiKey("", provider);
        drafts[provider] = "";
        edited.delete(provider);
        renderProvider();
        actions.setAiState();
        toast(`${PROVIDERS[provider].name} key removed.`, "info");
      });
      const save = () => {
        try { saveTeaching(); } catch { toast("Class settings could not be saved. Check storage space.", "error"); return; }
        for (const id of edited) setApiKey(drafts[id], id);
        setProvider(provider);
        prefs.schoolName = q("#setSchool").value.trim();
        prefs.pictureStyle = q("#setPics").value;
        savePrefs();
        actions.setAiState();
        actions.settingsSaved?.();
        close();
        if (activeTab === "teaching") { toast("Class preferences saved for future material.", "ok"); return; }
        toast(provider === "chatgpt" ? (chatgptReady() ? "Settings saved — using your ChatGPT plan." : "Settings saved — connect ChatGPT and choose a model to use AI.") : drafts[provider] ? `Settings saved — using ${PROVIDERS[provider].name}.` : `Settings saved — add a ${PROVIDERS[provider].name} key to use AI.`, "ok", { ms: 3000 });
      };
      q("#setSave").addEventListener("click", save);
      input.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); });
      renderProvider();
      // Keys that arrive from the account (key sync) while this is open show up at once, unless the teacher is editing that key.
      const onKeys = (e) => {
        const keys = e.detail?.keys || [];
        if (!keys.some((k) => k === PROVIDERS.deepseek.storageKey || k === PROVIDERS.gemini.storageKey)) return;
        for (const id of ["deepseek", "gemini"]) if (!edited.has(id)) drafts[id] = getApiKey(id);
        if (!root.isConnected) return;
        const keep = provider !== "chatgpt" && edited.has(provider);
        if (!keep) renderProvider();
        else root.querySelectorAll("[data-provider-state]").forEach((s) => { if (drafts[s.dataset.providerState] !== undefined) { s.textContent = drafts[s.dataset.providerState] ? "Key added" : "No key yet"; s.classList.toggle("has-key", !!drafts[s.dataset.providerState]); } });
      };
      window.addEventListener("vm-sync-changed", onKeys);
      offKeys = () => window.removeEventListener("vm-sync-changed", onKeys);
      chatgptPanel = mountChatGPTSettings(root, () => { renderProvider(); actions.setAiState(); });
      if (provider === "chatgpt") chatgptPanel.load();
      mountAccount(root);
    },
    onClose() { chatgptPanel?.close(); offKeys(); offRoster(); },
  });
}

export function openHelp() {
  const card = (ic, title, text) => `<div class="help-card"><span class="hc-ico">${icon(ic)}</span><div><h4>${title}</h4><p>${text}</p></div></div>`;
  const sc = (label, keys) => `<div><span>${label}</span><span>${keys.map((k) => `<kbd>${k}</kbd>`).join("")}</span></div>`;
  openDialog({
    title: "How Vocab Master works",
    subtitle: "Four steps from coursebook page to printed worksheets.",
    iconName: "graduation",
    size: "wide",
    body: `
      <div class="help-grid">
        ${card("book-open", "1 · Class & unit", "Pick the class level (A–E Senior) and a Cambridge Primary Path unit — the official words load instantly. Any other coursebook works too.")}
        ${card("list", "2 · Words", "Review the words. Each word shows its coursebook page. <strong>Fill everything with AI</strong> adds phrases, emojis and word families. Paste a list, drag to reorder, or describe the unit instead.")}
        ${card("layers", "3 · Exercises", "Use the smart mix or hand-pick formats. AI writes a Lingo Launcher study sheet, a Dictation test and an answer key.")}
        ${card("file", "4 · Your sheets", "Click any line on the sheet to edit it, or hover it for ✨ Remake to have Lingo write just that line again. Export Word + PDF, print, project it, or open the Lingo Arcade games.")}
      </div>
      <div class="settings-section">
        <h4>Keyboard shortcuts</h4>
        <div class="shortcut-list">
          ${sc("Quick jump", ["Ctrl", "K"])}
          ${sc("Toggle sidebar", ["Ctrl", "B"])}
          ${sc("New unit", ["Ctrl", "N"])}
          ${sc("Print current sheet", ["Ctrl", "P"])}
          ${sc("Next step / generate", ["Ctrl", "Enter"])}
          ${sc("Go to step 1–4", ["Alt", "1–4"])}
          ${sc("Next word (word list)", ["Enter"])}
          ${sc("Move word up / down", ["Alt", "↑↓"])}
          ${sc("This guide", ["?"])}
          ${sc("Close a window", ["Esc"])}
        </div>
      </div>`,
    foot: `<span class="spacer"></span><button type="button" class="btn btn-primary" data-close>Got it</button>`,
    onMount(root, close) {
    },
  });
}
