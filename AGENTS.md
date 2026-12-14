# Vocab Master

First read the header through **Next** in `docs/roadmap/PROGRESS.md` (currently first 5 lines). Search for relevant sections by topic before working on them, including “Classroom pilot checklist” for the pilot. In that folder see PLAN.md for scope, RESUME.md for setup, secrets, budgets, resumable jobs and shipping, BUDGET.md for spend.

Greek-L1 ESL vocabulary, worksheets, animated lessons and live games for A–E Senior. Cambridge Primary Path 1–3 bank in `desktop/renderer/coursebook-data.js`.
- Never commit `.env.local` or print keys. Route paid calls through `scripts/lib/ledger.mjs`.
- Start each roadmap phase on a fresh branch from main. Finish with passing tests → update PROGRESS.md → `checkpoint:` commit. Ask before merging.

## Development
- `npm start` → localhost:8787 (proxy.js serves pages and proxies AI). `npm run desktop` needs Rust.
- `desktop/renderer/` plain ES modules, no bundler. js/main.js boots app.js engine, js/views/ screens, arcade/ projector games, js/voices/ Kokoro worker and Gemini (pure logic in studio/).
- `desktop/src-tauri/` Tauri 2. shim/desktop.js exposes window.desktop. Rust src/ covers window and commands (lib), app scheme (protocol), updates (live/exe), data (keychain/store), sign-ins (chatgpt/google), PDF (pdf).
- Pipelines in scripts/, config in content/, resumable state in work/state/.

## Production
Renderer pushes to main automatically reach teachers on restart. Use branches for experiments. Before pushing main require green `npm test`, plus `npm run smoke` for startup changes and `npm run test:shell` for shell changes.
- Preserve startup `initUpdates()` → `window.desktop.updates.alive()` (js/main.js, js/updates.js) to prevent rollback.
- Pages alone need no exe. If pages require new shell features, bump SHELL_API in src-tauri/src/live.rs and renderer/live-requires.json together (both under desktop/) and release an exe.
- For any desktop/src-tauri/ change or untracked assets/audio/*.ogg clip change, bump both root and desktop package.json versions and exe names in both READMEs. Commit, push, then `npm run release [-- --notes file.md]` (scripts/release.mjs, desktop/scripts/dist.mjs). It tests, builds, smoke-tests and publishes to GitHub. Always include signed latest.json. Never commit `~/.tauri/vocab-master-updater.key`.
