# Teacher intelligence — UX audit and redesign (2026-12-18)

Branch `codex/teacher-intelligence`. Renderer only (no shell, storage, sync or AI-logic changes; no paid calls).
Screenshots: `docs/screenshots/teacher-intelligence/` — `before-*` (1366×768, original code) and `final-*` (integrated production build) at 1024×700, 1280×720, 1366×768, 1440×900 and 1920×1080, plus dark-theme and dialog states at 1366×768.

## Audit findings (before)

| Area | Problem | Severity |
|---|---|---|
| My classes | Six dropdowns in a row; nothing visual tells A–E apart; class colours unused | High |
| My classes | Active group hidden inside a select; nothing shows which classes were customised | High |
| My classes | "Support example" was one grey sentence; Cambridge vs Michigan meaning not explained | Medium |
| My classes | No difference shown between class defaults and per-task choices | Medium |
| Assistant | Welcome screen was generic (big owl, gradient headline, six equal cards); repeat-format was a small grey chip | High |
| Assistant | While the AI worked, an **empty plan panel** appeared under the chat (bug) | High |
| Assistant | "Thinking" was three dots, with no hint of what had been understood | Medium |
| Assistant | Composer showed a second focus box inside the field | Low |
| Assistant | Plan header was a loud gradient per kind; class picker was bare letters; class defaults were a long button | Medium |
| Generation | Progress bars were fake percentages that crept towards 95%; no provider, no slow or offline state | Medium |
| Account | Signed-out view did not explain the Vocab Master account vs ChatGPT; changing computers was one sentence | Medium |
| System | Dark theme kept light-theme class colours (C Senior violet is low contrast on slate) | Low |

## What changed

**My classes** (`js/teaching-settings.js`, new `js/class-art.js`)
- Five class cards with original emblems (a learning journey: seedling, paper boat, kite, compass, lighthouse) in each class's colour. Cards show "Customised" or the active group.
- A class panel with a header in the class colour: level, aim and a status ("Standard settings" / "Your settings · 3 changes").
- Group 1–3 as a three-way selector, explaining what Group 1 includes and that other groups keep their own settings.
- Support as a three-step scale (more support → more challenge). Practice style as three cards whose description follows the level (Movers / Key / Preliminary style; MET Go!). Focus, context and instruction language as chips. Each field marks "Changed" against the standard setting.
- A live example: a slice of a printed sheet built from the chosen focus, context, support and instruction language (Greek line when it applies), with the task format of the practice style. A short note explains class default vs task override.
- Keyboard: every group is a radio group with roving tabindex (arrow keys, Home/End). Same storage keys and values as before; still saved only on **Save changes**.

**Lingo teacher assistant** (`js/views/assistant.js`)
- Welcome screen: Lingo's own violet identity, a greeting, "Last plan: …", then **Pick up where you left off** cards (one per class with a saved format, class emblem, "Unit 5 → Unit 6", a clear button), then ideas in a compact two-column list.
- Conversation: assistant text without a box, at 14.5/1.62, at most 66 characters per line; teacher messages as neutral bubbles.
- Thinking shows real state: what the local reading understood (class, book, units), which provider is filling in the rest, and what comes next. Send is disabled while it works.
- Plan: quiet header in the class colour, "Plan · editable", class + group badge; class picker with emblems; "Class defaults · Group N" row that opens My classes. **Create it now** stays pinned.
- Fixed: the empty plan panel no longer shows; no inner focus box in the composer.

**AI generation** (`js/views/studio-common.js` `busyOverlay`, `js/views/exercises.js`)
- Test Maker, Dictation (and Listening, which uses the same overlay) and Worksheets show the provider, a real elapsed clock (m:ss) and an indeterminate bar instead of a made-up percentage. After the usual time they say "Taking longer than usual — still working"; when the computer is offline they say so. Errors keep their existing retry flows.

**Account & sync** (`js/sync/account-ui.js`)
- Signed out: "Vocab Master account" (classes, saved work, settings on every computer) next to "ChatGPT (optional, connect on each computer)", then Google first.
- Signed in: "Signed in as", larger identity and a status badge; when everything is synced, a three-step "Using another computer?" guide that names the teacher's own sign-in method.

**Design system** (`styles/intelligence.css`, linked after `sync.css`)
- One shared `--lvl-ink` that keeps class colours readable in light and dark. Focus-visible outlines in the class colour. Reduced-motion rules for every new animation. The settings dialog is a little wider (1060px) so My classes has two columns from 1280px; it stacks below about 760px of content width.

## Verified
- `npm test`: 822 pass, 0 fail (1 skipped). `npm run smoke`: all checks true (editor, account, packs, voices, protocol).
- Headless Edge at the five viewports, light and dark; Chromium pane: arrow-key navigation, group switch, save → reload → the assistant plan shows "C Senior · G2 · More challenge · Michigan-style"; repeat card → plan for Unit 6; Edit opens My classes on the right class. Thinking state seen with the network stubbed (no AI request was sent).

## Not verified
- Signed-in account screens (they need a real sync account), two-PC sync, screen readers, the installed app's window at 1024×700. The `codex/intelligence-assets` worktree had no new assets, so the class emblems are drawn here as inline SVG.

## Integration pass (codex/teacher-intelligence-production)

Merged the visual branch (`d8d9176`) and the intelligence branch (`1113bb7`) onto `origin/main`. Conflicts: `js/views/assistant.js` (welcome screen: kept the redesign, added a Today's teaching card on `data-open-daily`; thinking state now shows `motion-thinking`) and `docs/roadmap/PROGRESS.md` (both entries kept). Every intelligence hook stays (`dailyAssistant`, `openDaily`, habit/minutes resets, `revisionTask`/`timeBox`, sentence feedback, `supportSignal`, `testAdvice`, `recentSentences`).

- **Today's teaching** (`js/views/daily.js`): class cards with the class illustrations and arrow keys, book/unit, seven action cards with an illustration, what each gives and an honest time hint (only the 20-minute plan and the 10-minute revision carry minutes), a "Suggested for this group" card that says why it appeared, a class-memory row with on/off, and a note that nothing is generated before **Create it now**. Lesson plan dialog as numbered timed steps; difficult-words dialog as selectable word cards with the reason for each, and an empty state.
- **Lingo's check** (`js/quality-ui.js`): Test Maker and Dictation show one panel with three tiers: *Ready to use*, *Optional improvements* (language advice, collapsed when there is a real problem, never blocking, never a paid retry) and *Needs a fix* (with the existing Fix buttons).
- **Review messages**: the review-word toast says how many words, why they were added and that they can be removed; the empty cases say what to do next. Dictation feedback (Too hard / Just right) is a labelled, reversible group.
- **Assets** (`js/teacher-art.js`): every one of the 34 files has one role; `<img>`/`<picture>` keeps each SVG's ids isolated; motion files fall back to a still under reduced motion. `tests/teacher-art.test.mjs` checks manifest ↔ map, files, local-only content and that each one is used. Large surfaces use the detailed class illustrations; 20px badges keep the compact emblems from `js/class-art.js`.

### Asset coverage

| File | Role | State that shows it | Light theme | Dark theme | Accessibility | Motion |
|---|---|---|---|---|---|---|
| feature-vocabulary.svg | Assistant idea: vocabulary quiz | Always shown on that surface | screenshot | not shot | alt="" beside a visible label (decorative) | Static |
| feature-sentence.svg | Today's teaching: homework | Always shown on that surface | screenshot | screenshot | alt="" beside a visible label (decorative) | Static |
| feature-worksheet.svg | Today's teaching: lesson; assistant idea: worksheets | Always shown on that surface | screenshot | screenshot | alt="" beside a visible label (decorative) | Static |
| feature-test.svg | Today's teaching: A/B test; assistant idea: test | Always shown on that surface | screenshot | screenshot | alt="" beside a visible label (decorative) | Static |
| feature-dictation.svg | Assistant idea: dictation | Always shown on that surface | screenshot | not shot | alt="" beside a visible label (decorative) | Static |
| feature-listening.svg | Assistant idea: skills test with listening | Always shown on that surface | screenshot | not shot | alt="" beside a visible label (decorative) | Static |
| feature-adaptive.svg | Today's teaching: make it easier; Home shortcut | Always shown on that surface | screenshot | screenshot | alt="" beside a visible label (decorative) | Static |
| feature-memory.svg | Today's teaching: continue and class memory | Always shown on that surface | screenshot | screenshot | alt="" beside a visible label (decorative) | Static |
| feature-revision.svg | Today's teaching: 10-minute revision; assistant entry | Always shown on that surface | screenshot | screenshot | alt="" beside a visible label (decorative) | Static |
| feature-preferences.svg | Assistant plan: class defaults; My classes header | Always shown on that surface | screenshot | screenshot | alt="" beside a visible label (decorative) | Static |
| feature-sync.svg | Account & sync header | Always shown on that surface | screenshot | not shot | alt="" beside a visible label (decorative) | Static |
| feature-quality.svg | Today's teaching: difficult words; quality review header | Always shown on that surface | screenshot | screenshot | alt="" beside a visible label (decorative) | Static |
| class-a.svg | My classes and Today's teaching class cards | Always shown on that surface | screenshot | screenshot | alt="" beside a visible label (decorative) | Static |
| class-b.svg | My classes and Today's teaching class cards | Always shown on that surface | screenshot | screenshot | alt="" beside a visible label (decorative) | Static |
| class-c.svg | My classes and Today's teaching class cards | Always shown on that surface | screenshot | screenshot | alt="" beside a visible label (decorative) | Static |
| class-d.svg | My classes and Today's teaching class cards | Always shown on that surface | screenshot | screenshot | alt="" beside a visible label (decorative) | Static |
| class-e.svg | My classes and Today's teaching class cards | Always shown on that surface | screenshot | screenshot | alt="" beside a visible label (decorative) | Static |
| motion-writing.svg | Worksheet generation (real request) | Worksheet generation running | not shot | not shot | alt="" beside a visible label (decorative) | Still: lingo-writing.svg via <picture> |
| motion-book.svg | Assistant plan: loading the unit's key words | Unit key words loading | not shot | not shot | alt="" beside a visible label (decorative) | Still: feature-worksheet.svg via <picture> |
| motion-sync.svg | Account: syncing | Sync phase syncing / changes pending | not shot | not shot | alt="" beside a visible label (decorative) | Still: feature-sync.svg via <picture> |
| motion-check.svg | Quality review: no issues found | Quality review: no issues | screenshot | not shot | alt="" beside a visible label (decorative) | Still: feature-quality.svg via <picture> |
| lingo-welcome.svg | Assistant welcome screen | Assistant opened with no conversation | screenshot | not shot | alt="" beside a visible label (decorative) | Static |
| lingo-thinking.svg | Assistant thinking, reduced-motion still | AI request in progress, reduced motion on | screenshot | not shot | alt="" beside a visible label (decorative) | Static |
| lingo-writing.svg | Test Maker and worksheet generation overlay | Test Maker generating (overlay) | not shot | not shot | alt="" beside a visible label (decorative) | Static |
| lingo-reading.svg | Today's teaching: 20-minute lesson plan | 20-minute lesson dialog open | screenshot | not shot | alt="" beside a visible label (decorative) | Static |
| lingo-checking.svg | Quality review with something to fix | Paper has problems that need a fix | screenshot | not shot | alt="" beside a visible label (decorative) | Static |
| lingo-listening.svg | Dictation generation overlay | Dictation generating (overlay) | not shot | not shot | alt="" beside a visible label (decorative) | Static |
| lingo-celebrating.svg | Quality review: ready to use | Paper checked, nothing to fix | screenshot | not shot | alt="" beside a visible label (decorative) | Static |
| lingo-suggesting.svg | Today's teaching: usual test suggestion | Class memory on and a usual format found (≥3 similar of last 8 tests, ≥60%) | not shot | not shot | alt="" beside a visible label (decorative) | Static |
| lingo-remembering.svg | Review difficult words dialog | Review difficult words dialog | not shot | not shot | alt="" beside a visible label (decorative) | Static |
| lingo-offline.svg | Generation overlay while offline | navigator.onLine false during generation | not shot | not shot | alt="" beside a visible label (decorative) | Static |
| lingo-syncing.svg | Account: using another computer | Signed in and fully synced | not shot | not shot | alt="" beside a visible label (decorative) | Static |
| lingo-helping.svg | Account: before signing in | Signed out | screenshot | not shot | alt="" beside a visible label (decorative) | Static |
| motion-thinking.svg | Assistant thinking (real AI request) | Real AI request from the assistant | screenshot | not shot | alt="" beside a visible label (decorative) | Still: lingo-thinking.svg via <picture> |

Light and dark were checked in screenshots on the surfaces that are reachable without an account or a live AI call. The states that need real conditions (offline during a request, synced account, usual-format suggestion) are covered by code paths and unit tests, not screenshots.
