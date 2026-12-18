/* Sync — the engine: notices local edits, keeps an outbox, and merges remote records into localStorage.
   It knows nothing about Firebase or the DOM: `storage` is { get, set, remove } and the backend is
   { getIndex, getItems, putItems, getVault, putVault } (backend-firebase.js, or a fake in the tests).
   localStorage stays the source of truth; the app keeps reading and writing it exactly as before. */
import { SYNCED, SECRET } from "./registry.js";
import { explode, implode, hash, localChanges, beats, stamp, expiredTombstones, encodeSeg } from "./merge.js";
import { unlockKey, seal, open } from "./crypto.js";

export const STATE_KEY = "vm_sync_state";
const CHUNK_BYTES = 4 * 1024 * 1024;
// The account's limits (firebase/database.rules.json): a record over them can never upload.
const MAX_VALUE = 4000000;
const MAX_KEY = 64;
const MAX_ID = 400;

/** The database refused a write (security rules), as opposed to a dropped connection. */
export const isDenied = (err) => /permission.?denied/i.test(`${err?.code || ""} ${err?.message || ""}`);

/** Plain words for an error the teacher sees. */
export function friendlySyncError(err) {
  if (isDenied(err)) return "The sync service refused the upload (permission denied). Your changes are safe on this computer and upload once it accepts them.";
  return err?.message || String(err);
}

const randomId = (prefix) => `${prefix}${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
const freshState = () => ({ v: 1, device: randomId("d"), items: {}, dirty: {}, vault: { on: false }, lastSync: 0 });

function validRec(spec, rec) {
  if (!rec || typeof rec.t !== "number" || !Number.isFinite(rec.t)) return false;
  if (rec.del) return true;
  if (typeof rec.v !== "string") return false;
  if (spec.kind === "value") return true;
  try { JSON.parse(rec.v); return true; } catch { return false; }
}

/**
 * @param {{ storage: { get(k): string|null, set(k, v): void, remove(k): void }, now?: () => number, onChange?: (keys: string[]) => void, onStatus?: (s: object) => void,
 *   vaultKeys?: { get(uid): Promise<object|null>, set(uid, handle): Promise<void>, clear(uid): Promise<void> } }} opts
 *   vaultKeys: where this computer remembers the unlocked vault key (vault-keys.js), so the passphrase is typed once per computer.
 */
export function createEngine({ storage, now = Date.now, onChange = () => {}, onStatus = () => {}, vaultKeys = null }) {
  let st = load();
  let backend = null;
  let uid = "";
  let offset = 0;
  let vaultHandle = null;
  let pushing = null;
  let pulling = null;
  let remoteVault = null; // does the account hold a vault? null = not known yet
  let vaultNote = "";     // a one-off line for the AI keys panel (e.g. turned off on another computer)
  let status = { phase: "local", error: "", vault: st.vault.on ? "on" : "off" };

  function load() {
    try {
      const s = JSON.parse(storage.get(STATE_KEY) || "null");
      if (s && s.v === 1 && s.items && s.dirty && s.device) return { vault: { on: false }, lastSync: 0, ...s };
    } catch { /* corrupt: start over (local data is untouched) */ }
    return freshState();
  }
  const save = () => storage.set(STATE_KEY, JSON.stringify(st));
  const time = () => now() + offset;
  const metaOf = (key) => (st.items[key] ||= {});
  const markDirty = (key, id) => { (st.dirty[key] ||= {})[id] = 1; };
  const clearDirty = (key, id) => { if (st.dirty[key]) { delete st.dirty[key][id]; if (!Object.keys(st.dirty[key]).length) delete st.dirty[key]; } };
  const pendingCount = () => Object.values(st.dirty).reduce((n, d) => n + Object.keys(d).length, 0) + (st.vault.on && st.vault.dirty ? 1 : 0);
  const vaultFields = () => ({ vault: vaultState(), vaultChanged: !!(st.vault.on && st.vault.waiting === "changed"), vaultRemote: remoteVault, vaultNote });
  const setStatus = (patch) => { status = { ...status, ...patch, pending: pendingCount(), lastSync: st.lastSync, ...vaultFields() }; onStatus(status); };
  const vaultState = () => (!st.vault.on ? "off" : st.vault.waiting || (st.vault.dirty && !vaultHandle) ? "locked" : "on");
  const rememberKey = (handle) => { if (vaultKeys && uid) vaultKeys.set(uid, handle).catch(() => {}); };
  const forgetKey = (who = uid) => { if (vaultKeys && who) vaultKeys.clear(who).catch(() => {}); };
  // Vault reads and writes run one at a time: a live update, an upload and an unlock must never interleave.
  let vaultQueue = Promise.resolve();
  const serial = (fn) => { const run = vaultQueue.then(fn); vaultQueue = run.catch(() => {}); return run; };

  /* ── local edits ─────────────────────────────────────────────── */
  function secretsNow() {
    const out = {};
    for (const [k, name] of Object.entries(SECRET)) out[name] = storage.get(k) || "";
    return out;
  }

  /**
   * Each provider's key is its own item inside the vault: { t, h, by } per provider in st.vault.keys.
   * At start-up (boot) a key that vanished while the app was closed is not a teacher's removal (the app records those as they
   * happen): it would erase the key on every computer. Instead the account's copy is fetched again.
   */
  function captureSecrets({ boot = false } = {}) {
    if (!st.vault.on) return false;
    const keys = (st.vault.keys ||= {});
    let changed = false;
    for (const [name, v] of Object.entries(secretsNow())) {
      const h = hash(v);
      if (keys[name]?.h === h) continue;
      if (boot && !v) { keys[name] = { t: 0, h, by: "" }; st.vault.refetch = true; continue; }
      keys[name] = { t: stamp(time(), keys[name]), h, by: st.device };
      changed = true;
    }
    if (changed) st.vault.dirty = true;
    return changed;
  }

  /** Record what changed in one key since sync last looked. Returns the number of items stamped. */
  function captureKey(key, { persist = true } = {}) {
    if (SECRET[key]) { const c = captureSecrets(); if (c && persist) { save(); setStatus({}); } return c ? 1 : 0; }
    const spec = SYNCED[key];
    if (!spec) return 0;
    const items = explode(spec, storage.get(key));
    const meta = metaOf(key);
    const { changed, removed } = localChanges(items, meta);
    for (const id of changed) { meta[id] = { t: stamp(time(), meta[id]), h: hash(items.get(id)), by: st.device }; markDirty(key, id); }
    for (const id of removed) { meta[id] = { t: stamp(time(), meta[id]), by: st.device, del: true }; markDirty(key, id); }
    const n = changed.length + removed.length;
    if (n && persist) { save(); setStatus({}); }
    return n;
  }

  let booted = false;
  function captureAll() {
    let n = 0;
    for (const key of Object.keys(SYNCED)) n += captureKey(key, { persist: false });
    if (captureSecrets({ boot: !booted })) n++;
    booted = true;
    const t = time();
    for (const key of Object.keys(st.items)) {
      for (const id of expiredTombstones(st.items[key], t)) if (!st.dirty[key]?.[id]) delete st.items[key][id];
    }
    save();
    setStatus({});
    return n;
  }

  /* ── records from elsewhere (the account, or a backup file) ─────── */
  /**
   * Merge records into localStorage. Remote records clear the outbox for what they replace;
   * imported ones (fromRemote: false) are new local changes and go into the outbox.
   * @param {{ key: string, id: string, rec: { t: number, by?: string, v?: string, del?: boolean } }[]} list
   * @returns {string[]} keys whose stored value changed
   */
  function applyRecords(list, { fromRemote = true } = {}) {
    const byKey = new Map();
    for (const r of list) if (SYNCED[r.key]) (byKey.get(r.key) || byKey.set(r.key, []).get(r.key)).push(r);
    const changedKeys = [];
    const changedIds = {};
    for (const [key, recs] of byKey) {
      const spec = SYNCED[key];
      captureKey(key, { persist: false }); // never overwrite an edit sync hasn't recorded yet
      const current = storage.get(key);
      const items = explode(spec, current);
      const meta = metaOf(key);
      let changed = false;
      for (const { id, rec } of recs) {
        if (!validRec(spec, rec)) continue;
        const incoming = { t: rec.t, by: rec.by || "", del: !!rec.del };
        if (!beats(incoming, meta[id])) {
          if (fromRemote && beats(meta[id], incoming)) markDirty(key, id); // ours is newer: make sure it uploads
          continue;
        }
        if (incoming.del) {
          if (items.has(id)) { changed = true; (changedIds[key] ||= []).push(id); }
          items.delete(id);
          meta[id] = { t: incoming.t, by: incoming.by, del: true };
        } else {
          if (items.get(id) !== rec.v) { changed = true; (changedIds[key] ||= []).push(id); }
          items.set(id, rec.v);
          meta[id] = { t: incoming.t, by: incoming.by, h: hash(rec.v) };
        }
        if (fromRemote) clearDirty(key, id);
        else markDirty(key, id);
      }
      if (changed) {
        const raw = implode(spec, items, current);
        if (raw == null) storage.remove(key);
        else storage.set(key, raw);
        changedKeys.push(key);
      }
    }
    save();
    setStatus({});
    // Which records changed, too: a screen that has one of them open loads the new version (js/made.js).
    if (changedKeys.length) onChange(changedKeys, changedIds);
    return changedKeys;
  }

  /** Everything this computer holds, as records (for backups). */
  function snapshot() {
    captureAll();
    const out = [];
    for (const key of Object.keys(SYNCED)) {
      const items = explode(SYNCED[key], storage.get(key));
      for (const [id, m] of Object.entries(st.items[key] || {})) {
        if (m.del) out.push({ key, id, rec: { t: m.t, by: m.by, del: true } });
        else if (items.has(id)) out.push({ key, id, rec: { t: m.t, by: m.by, v: items.get(id) } });
      }
    }
    return out;
  }

  /* ── talking to the account ───────────────────────────────────── */
  function attach(nextBackend, nextUid) {
    backend = nextBackend;
    uid = nextUid;
    setStatus({ phase: "syncing", error: "" });
  }
  function detach() {
    backend = null;
    uid = "";
    vaultHandle = null;
    remoteVault = null;
    vaultNote = "";
    setStatus({ phase: "local", error: "" });
  }

  /** Take the vault key this computer remembered for this account (if it still fits the vault). Call after attach. */
  async function restoreVaultKey() {
    if (!vaultKeys || !uid || !st.vault.on || vaultHandle) return false;
    const who = uid;
    const handle = await vaultKeys.get(who).catch(() => null);
    if (who !== uid || !handle?.key || !handle.salt) return false;
    if (st.vault.salt && handle.salt !== st.vault.salt) return false;
    vaultHandle = handle;
    setStatus({});
    return true;
  }

  /** The account's vault time from the live watch (null = no vault in the account). */
  function noteRemoteVault(t) {
    const has = t != null;
    if (remoteVault === has) return;
    remoteVault = has;
    setStatus({});
  }

  /** Forget the remembered vault key of an account (sign-out with removal, removing a profile). */
  const forgetVaultKey = (who) => forgetKey(who);
  const setClockOffset = (ms) => { offset = Number(ms) || 0; };

  /** Compare the account's index with ours: fetch what's newer there, queue what's newer here. */
  async function reconcile(index) {
    const need = [];
    for (const key of Object.keys(SYNCED)) {
      const remote = index[key] || {};
      const meta = metaOf(key);
      for (const [id, t] of Object.entries(remote)) {
        if (!meta[id] || t > meta[id].t) need.push({ key, id });
      }
      for (const [id, m] of Object.entries(meta)) {
        if (!(id in remote) || m.t > remote[id]) markDirty(key, id);
      }
    }
    if (need.length) {
      const source = backend;
      const records = await source.getItems(need);
      if (source === backend) applyRecords(records);
    }
    else { save(); setStatus({}); }
  }

  /** Fetch what's new in the account, then upload. @param {{ retryRefused?: boolean }} opts see push() */
  async function pull({ retryRefused = false } = {}) {
    if (!backend) return;
    if (pulling) return pulling;
    const source = backend;
    pulling = (async () => {
      try {
        captureAll();
        setStatus({ phase: "syncing" });
        const index = await source.getIndex();
        if (source !== backend) return;
        await reconcile(index);
        if (source !== backend) return;
        await pullVault();
        if (source !== backend) return;
        await push({ retryRefused });
      } catch (err) {
        setStatus({ phase: "error", error: friendlySyncError(err) });
        throw err;
      } finally {
        pulling = null;
      }
    })();
    return pulling;
  }

  async function onRemoteIndex(index) {
    if (!backend) return;
    const source = backend;
    try {
      await reconcile(index);
      if (source !== backend) return;
      if (pendingCount()) await push();
      else { st.lastSync = time(); save(); setStatus({ phase: "synced", error: "" }); }
    } catch (err) {
      setStatus({ phase: "error", error: friendlySyncError(err) });
    }
  }

  /** Records the account refused, `${key}\u0001${id}` → the version refused; retried only when they change or on "Sync now". */
  const refused = new Map();
  const refusedKey = (key, id) => `${key}\u0001${id}`;
  const tooBig = ({ key, id, rec }) => encodeSeg(key).length > MAX_KEY || encodeSeg(id).length > MAX_ID || (rec.v?.length || 0) > MAX_VALUE;

  function refusedMessage() {
    const labels = [...new Set([...refused.keys()].map((k) => SYNCED[k.split("\u0001")[0]]?.label).filter(Boolean))];
    const n = refused.size;
    return `${n} item${n === 1 ? "" : "s"} couldn't upload (${labels.join(", ")}): the sync service refused ${n === 1 ? "it" : "them"}. ${n === 1 ? "It stays" : "They stay"} on this computer; everything else syncs.`;
  }

  /**
   * Upload the outbox. One write per ~4 MB; if the account refuses a write, each record is tried alone so a
   * single bad record (too big, or breaking a rule) can't hold every other change back.
   * @param {{ retryRefused?: boolean }} opts retryRefused: try refused records again even if unchanged ("Sync now")
   */
  async function push({ retryRefused = false } = {}) {
    if (!backend) return;
    if (pushing) return pushing;
    const destination = backend;
    if (retryRefused) refused.clear();
    pushing = (async () => {
      try {
        captureAll();
        const batch = [];
        for (const [key, ids] of Object.entries(st.dirty)) {
          if (!SYNCED[key]) { delete st.dirty[key]; continue; }
          const items = explode(SYNCED[key], storage.get(key));
          for (const id of Object.keys(ids)) {
            const m = st.items[key]?.[id];
            if (!m) { clearDirty(key, id); continue; }
            const rec = m.del ? { t: m.t, by: m.by, del: true } : items.has(id) ? { t: m.t, by: m.by, v: items.get(id) } : null;
            if (!rec) { clearDirty(key, id); continue; }
            const rk = refusedKey(key, id);
            if (refused.has(rk) && refused.get(rk) === rec.t) continue; // unchanged since it was refused
            refused.delete(rk);
            const entry = { key, id, rec };
            if (tooBig(entry)) refused.set(rk, rec.t);
            else batch.push(entry);
          }
        }
        const sentOk = (sent) => {
          if (destination !== backend) return;
          for (const { key, id, rec } of sent) if (st.items[key]?.[id]?.t === rec.t) clearDirty(key, id);
          save();
          setStatus({});
        };
        let chunk = [];
        let bytes = 0;
        const flush = async () => {
          if (!chunk.length || destination !== backend) return;
          const sent = chunk;
          chunk = [];
          bytes = 0;
          try {
            await backend.putItems(sent);
            sentOk(sent);
          } catch (err) {
            if (!isDenied(err)) throw err;
            if (sent.length === 1) { refused.set(refusedKey(sent[0].key, sent[0].id), sent[0].rec.t); return; }
            let accepted = 0;
            for (const entry of sent) {
              if (destination !== backend) return;
              try { await backend.putItems([entry]); sentOk([entry]); accepted++; } catch (e) {
                if (!isDenied(e)) throw e;
                refused.set(refusedKey(entry.key, entry.id), entry.rec.t);
              }
            }
            // Nothing at all accepted: the account itself refuses writes, not one record.
            if (!accepted) { for (const e of sent) refused.delete(refusedKey(e.key, e.id)); throw err; }
          }
        };
        for (const entry of batch) {
          const size = (entry.rec.v?.length || 0) + 200;
          if (bytes + size > CHUNK_BYTES) await flush();
          chunk.push(entry);
          bytes += size;
        }
        await flush();
        if (destination !== backend) return;
        await pushVault();
        if (destination !== backend) return;
        st.lastSync = time();
        save();
        if (refused.size) setStatus({ phase: "error", error: refusedMessage() });
        else setStatus({ phase: "synced", error: "" });
      } catch (err) {
        setStatus({ phase: "error", error: friendlySyncError(err) });
        throw err;
      } finally {
        pushing = null;
      }
    })();
    return pushing;
  }

  /* ── the AI-key vault ─────────────────────────────────────────── */
  // Decrypted vault: { deepseek: { v, t, by }, gemini: { v, t, by } }; each key merges on its own (later wins).
  const NAMES = Object.values(SECRET);
  const keyName = (name) => Object.keys(SECRET).find((k) => SECRET[k] === name);

  function setSecret(name, v) {
    const k = keyName(name);
    if (v) storage.set(k, v);
    else storage.remove(k);
  }

  /** Merge a decrypted vault into this computer. Returns true if this computer still has something newer. */
  function mergeVault(remoteKeys) {
    captureSecrets();
    const keys = (st.vault.keys ||= {});
    let applied = false;
    let ahead = false;
    for (const name of NAMES) {
      const r = remoteKeys?.[name];
      const rec = r && typeof r.t === "number" ? { t: r.t, by: r.by || "" } : null;
      if (beats(rec, keys[name])) {
        const v = typeof r.v === "string" ? r.v.trim() : "";
        setSecret(name, v);
        keys[name] = { ...rec, h: hash(v) };
        applied = true;
      } else if (beats(keys[name], rec)) {
        ahead = true;
      }
    }
    if (applied) onChange(Object.keys(SECRET));
    return ahead;
  }

  async function pullVaultNow() {
    if (!st.vault.on || !backend) return;
    const source = backend;
    const remote = await backend.getVault();
    if (source !== backend) return;
    remoteVault = !!remote;
    if (!remote) {
      // The vault was there and is gone: key sync was turned off on another computer. Follow it (the keys stay here)
      // instead of uploading this computer's keys again.
      if (st.vault.seen) {
        vaultHandle = null;
        forgetKey();
        st.vault = { on: false };
        vaultNote = "Key sync was turned off on another computer. Your keys are still on this computer.";
        save();
        setStatus({});
      }
      return;
    }
    if (remote.t === st.vault.seen && !st.vault.waiting && !st.vault.refetch) return;
    if (!vaultHandle || vaultHandle.salt !== remote.salt) {
      // A different salt means the passphrase was changed (Forgot it?) on another computer.
      const changed = !!(vaultHandle || st.vault.salt) && (vaultHandle?.salt || st.vault.salt) !== remote.salt;
      st.vault.waiting = changed ? "changed" : true;
      vaultHandle = null;
      save();
      setStatus({});
      return;
    }
    const keys = await open(vaultHandle, remote, uid);
    if (source !== backend) return;
    const ahead = mergeVault(keys);
    st.vault = { ...st.vault, seen: remote.t, salt: remote.salt, waiting: false, refetch: false, dirty: st.vault.dirty || ahead };
    save();
    setStatus({});
  }

  async function pushVaultNow() {
    if (!st.vault.on || !st.vault.dirty || !vaultHandle || !backend) return;
    const destination = backend;
    captureSecrets();
    const now = secretsNow();
    const payload = {};
    for (const name of NAMES) payload[name] = { v: now[name], ...(st.vault.keys?.[name] ? { t: st.vault.keys[name].t, by: st.vault.keys[name].by } : { t: 0, by: "" }) };
    const marks = JSON.stringify(st.vault.keys);
    const sealed = await seal(vaultHandle, payload, uid);
    if (destination !== backend) return;
    const t = stamp(time(), st.vault.seen ? { t: st.vault.seen } : null);
    await backend.putVault({ ...sealed, t, by: st.device });
    if (destination !== backend) return;
    remoteVault = true;
    st.vault = { ...st.vault, seen: t, salt: sealed.salt, dirty: JSON.stringify(st.vault.keys) !== marks };
    save();
  }
  const pullVault = () => serial(pullVaultNow);
  const pushVault = () => serial(pushVaultNow);

  /** A fresh vault's entry for a key: an empty key gets time 0, so it never erases another computer's key. */
  const freshMark = (v, t) => (v ? { t, h: hash(v), by: st.device } : { t: 0, h: hash(v), by: "" });

  /**
   * Turn key sync on, or unlock it on this computer. With a vault already in the account, the passphrase
   * must open it; the account's keys win, and a key only this computer has is kept and uploaded.
   */
  function unlockVault(passphrase) {
    return serial(async () => {
      if (!backend) throw new Error("Sign in first.");
      const remote = await backend.getVault();
      remoteVault = !!remote;
      const local = secretsNow();
      if (remote) {
        const handle = await unlockKey(passphrase, remote);
        const remoteKeys = await open(handle, remote, uid);
        vaultHandle = handle;
        if (!st.vault.on) {
          // First time on this computer: its keys only count where the account has none.
          const keys = {};
          for (const name of NAMES) keys[name] = local[name] && !remoteKeys?.[name]?.v ? { t: stamp(time(), remoteKeys?.[name]), h: hash(local[name]), by: st.device } : { t: 0, h: hash(local[name]), by: "" };
          st.vault = { on: true, keys };
        }
        const ahead = mergeVault(remoteKeys);
        st.vault = { ...st.vault, on: true, seen: remote.t, salt: remote.salt, waiting: false, refetch: false, dirty: !!st.vault.dirty || ahead };
      } else {
        vaultHandle = await unlockKey(passphrase);
        const keys = {};
        for (const name of NAMES) keys[name] = freshMark(local[name], time());
        st.vault = { on: true, keys, salt: vaultHandle.salt, dirty: true, seen: 0 };
      }
      vaultNote = "";
      rememberKey(vaultHandle);
      save();
      await pushVaultNow();
      setStatus({});
    });
  }

  /**
   * Forgot the passphrase: replace the account's vault with this computer's keys under a new one.
   * A key this computer doesn't have goes in empty with time 0, so another computer that has it uploads it again.
   */
  function resetVault(passphrase) {
    return serial(async () => {
      if (!backend) throw new Error("Sign in first.");
      const remote = await backend.getVault();
      vaultHandle = await unlockKey(passphrase);
      const keys = {};
      const local = secretsNow();
      const t = stamp(time(), remote ? { t: remote.t } : null);
      for (const name of NAMES) keys[name] = freshMark(local[name], t);
      st.vault = { on: true, keys, salt: vaultHandle.salt, dirty: true, seen: remote?.t || 0 };
      vaultNote = "";
      rememberKey(vaultHandle);
      save();
      await pushVaultNow();
      setStatus({});
    });
  }

  function disableVault() {
    return serial(async () => {
      vaultHandle = null;
      forgetKey();
      st.vault = { on: false };
      vaultNote = "";
      save();
      if (backend) { await backend.putVault(null); remoteVault = false; }
      setStatus({});
    });
  }

  /** Forget everything sync knows (the data itself stays): used when a profile's data is replaced. */
  function reset() {
    st = { ...freshState(), device: st.device };
    save();
    setStatus({});
  }

  return {
    captureKey, captureAll, applyRecords, snapshot, attach, detach, setClockOffset,
    pull, push, onRemoteIndex, pullVault, unlockVault, resetVault, disableVault, reset,
    restoreVaultKey, noteRemoteVault, forgetVaultKey,
    get status() { return { ...status, pending: pendingCount(), lastSync: st.lastSync, ...vaultFields() }; },
    get device() { return st.device; },
    get vaultOn() { return !!st.vault.on; },
    get vaultUnlocked() { return !!vaultHandle; },
    /** Worksheets or classes on this computer (settings alone don't count). */
    hasLocalData: () => Object.keys(SYNCED).some((k) => SYNCED[k].kind === "list" && explode(SYNCED[k], storage.get(k)).size > 0),
    setStatus,
  };
}
