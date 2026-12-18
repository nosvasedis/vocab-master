/* Sync — which localStorage keys travel with an account, and how each one merges.
   kind "list":   an array of records with an id; each record syncs on its own (last write wins per record).
   kind "object": a plain object; each field syncs on its own.
   kind "value":  the whole stored string syncs as one item.
   tests/sync.test.mjs fails when the renderer uses a vm_* / lingo_* key that is in neither SYNCED nor LOCAL_ONLY. */

export const SYNCED = {
  lingo_maker_saves: { kind: "list", id: "id", label: "Saved worksheets", newestFirst: "savedAt" },
  vm_classes: { kind: "list", id: "id", label: "Classes" },
  vm_turns_v1: { kind: "object", label: "Fair turns in games, by class" },
  vm_studio_docs_v1: { kind: "list", id: "id", label: "Tests and practice sets", newestFirst: "savedAt" },
  vm_arcade_decks: { kind: "list", id: "id", label: "Saved word decks", newestFirst: "at" },
  vm_arcade_played: { kind: "object", label: "Words played recently" },
  lingo_maker_signatures: { kind: "object", label: "Worksheet history" },
  vm_prefs_v2: { kind: "object", label: "Settings" },
  vm_teaching_v1: { kind: "object", label: "Teaching preferences by class" },
  vm_ai_provider: { kind: "value", label: "AI service" },
  vm_practice_prefs_v1: { kind: "value", label: "Practice settings" },
  vm_tests_prefs_v1: { kind: "value", label: "Test settings" },
  vm_tests_source_v1: { kind: "value", label: "Test Maker: unit, topic and words chosen" },
  vm_practice_source_v1: { kind: "value", label: "Practice: unit and words chosen" },
  vm_practice_progress_v1: { kind: "object", label: "Practice: each child's level, trophies and words" },
  vm_assistant_formats_v1: { kind: "object", label: "Assistant formats by class and group" },
  vm_assistant_last_v1: { kind: "value", label: "Assistant: the class and unit it used last" },
  vm_lessons_book_v1: { kind: "value", label: "Lessons: the book shown" },
  vm_class_memory_v1: { kind: "value", label: "Class memory" },
  vm_dp_filters: { kind: "value", label: "Game settings" },
  vm_arcade_mode: { kind: "value", label: "Game settings" },
  vm_arcade_class: { kind: "value", label: "Game settings" },
  vm_arcade_greek: { kind: "value", label: "Game settings" },
  vm_arcade_pick: { kind: "value", label: "Game settings" },
  vm_live_prefs: { kind: "value", label: "Game settings" },
  vm_board_timer: { kind: "value", label: "Game settings" },
  vm_quiz_timer: { kind: "value", label: "Game settings" },
  vm_fc_front: { kind: "value", label: "Game settings" },
  vm_mem_mode: { kind: "value", label: "Game settings" },
  vm_mem_pairs: { kind: "value", label: "Game settings" },
  vm_taboo_secs: { kind: "value", label: "Game settings" },
};

/** AI keys: synced only inside the end-to-end encrypted vault (crypto.js), never as plain items. */
export const SECRET = { lingo_maker_api_key: "deepseek", vm_gemini_api_key: "gemini" };

/** Keys that stay on this computer, and why. */
export const LOCAL_ONLY = {
  vm_draft_v2: "the unsaved worksheet being built; saved worksheets sync",
  vm_open_docs_v1: "which test and practice set are open on this computer; the items themselves sync",
  vm_maker_drafts_v1: "which maker has a test or practice set being set up here, and on which step (start screens)",
  vm_practice_history_v1: "the Practice rounds played (children's first names and scores): kept on this computer only, like game results",
  vm_fc_retry: "a one-off flashcard retry list",
  vm_arcade_teams: "legacy, read once to pick a game mode",
  vm_sync_state: "sync bookkeeping for the active profile",
  vm_sync_profiles: "the profiles that use this computer",
  vm_sync_emulator: "developer switch: use the Firebase emulators",
  vm_game_results_v1: "results of Lingo Live and Quiz Show games (student nicknames): kept on this computer only, saved as CSV by the teacher",
  vm_projector_v1: "the projector's Paper / Focus choice and text size, fitted to this computer's screen",
  vm_agent_inbox_since: "when this computer last took worksheets from its own Agent Bridge (the worksheets themselves sync)",
};

export const isSynced = (key) => Object.prototype.hasOwnProperty.call(SYNCED, key);
export const isSecret = (key) => Object.prototype.hasOwnProperty.call(SECRET, key);
/** Every key a profile owns on this computer (moved aside when another teacher switches in). */
export const PROFILE_KEYS = [...Object.keys(SYNCED), ...Object.keys(SECRET), "vm_draft_v2", "vm_open_docs_v1", "vm_maker_drafts_v1", "vm_fc_retry", "vm_sync_state", "vm_practice_history_v1"];
