# Teacher intelligence — UX audit and redesign (2026-12-18)

Branch `codex/teacher-intelligence`. Renderer only (no shell, storage, sync or AI-logic changes; no paid calls).
Screenshots: `docs/screenshots/teacher-intelligence/` — `before-*` (1366×768, original code) and `after-*` at 1024×700, 1280×720, 1366×768, 1440×900 and 1920×1080.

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
- Not redesigned in this pass: Lingo's check / AI correction list and review-suggestion toasts (they keep their current look).
