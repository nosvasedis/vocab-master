# Teacher intelligence · visual handoff

The implementation branch is `codex/intelligence-assets`. The shared base is `14045fa`. Work on a separate visual branch. Do not merge either branch yet.

## Asset pack

The source of truth is `desktop/renderer/assets/teacher/manifest.json`. All 34 drawings are standalone transparent, square SVG images with a 320-unit viewBox. Regenerate with `node scripts/build-teacher-art.mjs`. The generator imports the existing mascot artwork from `lesson/lingo-art.js`. It does not need a model or network access.

Use the SVGs as images rather than concatenating SVG markup. Each image then has isolated gradient and clip-path IDs. The five motion files respect reduced motion. Provide alt text for meaningful standalone images and empty alt text for decorative images next to a label.

| Files | Suggested use |
| --- | --- |
| class-a through class-e | My classes selector, 44–72 px, with visible class and CEFR labels |
| feature-vocabulary, sentence, worksheet, test, dictation, listening | Maker cards, 36–64 px |
| feature-adaptive, memory, revision, preferences, sync, quality | Teaching actions and account tools, 28–48 px |
| lingo-welcome, thinking, writing, reading, checking, listening, celebrating, suggesting, remembering, offline, syncing, helping | One relevant state per surface, 80–160 px |
| motion-thinking, writing, book, sync, check | Use only during the matching real state. Pair with text and keep reduced motion available. |

For a local preview on a design branch, extract the package and copy only the teacher directory under desktop/renderer/assets. Keep filenames unchanged. Coordinate ownership of these files before integrating. The ZIP also includes a preview and this guide.

## Behaviour to preserve

- Home uses `data-hm="daily"`. The assistant uses `data-open-daily` and exports `dailyAssistant()`. Keep a route to both. The new dialog lives in `js/views/daily.js`. Keep the data attributes when styling. Never launch a provider call on opening the dialog.
- The class selector shows the active group for each level. Choose a different group in My classes. Continue opens the latest saved material for that group, falling back to the last reusable assistant format. It preserves the Library's existing unsaved-work checks.
- Lesson planning is local. The 20-minute plan uses lesson focus words, a suitable coursebook example when available, pair practice and an exit check. The revision shortcut uses the existing time estimator, with a ten-minute target. These times are estimates.
- With class memory enabled, three matching task sequences and at least 60% of the last eight saved tests in this school year unlock a suggested format. Reuse IDs, counts, versions and difficulty only. The duration shown is the typical saved estimate. All plans remain editable.
- Difficult words lets the teacher deliberately select a local game by date, or mark missed words from a test's vocabulary list. A game contributes aggregate attempted answers only for words in group memory. No game nicknames, scores or raw records are copied into prompts. The app does not infer a test mark from a saved paper.
- Dictation feedback is reversible and lives on the saved document. With class memory on, three Too hard ratings among the latest four rated documents encourage shorter sentences for balanced support. Explicit teaching choices take priority. Turning memory off stops use of feedback and routine inference.
- Sentence suggestions are heuristic editorial checks. Keep them separate from grading and blocking errors. Tests show them under Language suggestions. Worksheets surface them in validation notes. Dictation displays them beside other review points. Preserve the existing retry limits.
- Shared code surfaces for integration are home.js, assistant.js, dictation.js, studio-common.js and tests.js in js/views. The standalone modules in studio are daily-teaching.js and sentence-coach.js. Preserve the settings and sync work already in the base.
