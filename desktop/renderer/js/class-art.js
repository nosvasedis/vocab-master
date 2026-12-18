/* Original class emblems for A–E Senior: one learning journey, from a first sprout to a lighthouse.
 * Drawn in the class colour (currentColor) on a soft tint (--art-soft); no external art, no emoji. */
const wrap = (body, label) => `<svg class="class-art" viewBox="0 0 64 64" role="img" aria-label="${label}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

const ART = {
  // A Senior: a seedling with two leaves and a first word-bud.
  A_SENIOR: [`<path d="M10 50c7-3 15-4 22-4s15 1 22 4" />
    <path d="M14 50c3 4 10 6 18 6s15-2 18-6" fill="var(--art-soft)" />
    <path d="M32 46V28" />
    <path d="M32 34c-9 1-15-4-16-12 8-1 15 3 16 12z" fill="var(--art-soft)" />
    <path d="M32 30c1-9 7-14 16-13-1 9-7 13-16 13z" fill="var(--art-soft)" />
    <circle cx="32" cy="20" r="3.2" fill="currentColor" stroke="none" />`, "Seedling"],
  // B Senior: a folded paper boat on two waves.
  B_SENIOR: [`<path d="M14 38h36l-6 9H20z" fill="var(--art-soft)" />
    <path d="M32 38V13l13 25" fill="var(--art-soft)" />
    <path d="M32 18l-11 20" />
    <path d="M8 52c4 0 4-3 8-3s4 3 8 3 4-3 8-3 4 3 8 3 4-3 8-3 4 3 8 3" />
    <path d="M16 58c3 0 3-2 6-2s3 2 6 2 3-2 6-2 3 2 6 2 3-2 6-2" opacity=".55" />`, "Paper boat"],
  // C Senior: a diamond kite with a ribbon tail.
  C_SENIOR: [`<path d="M38 8l12 14-12 16-12-16z" fill="var(--art-soft)" />
    <path d="M38 8v30M26 22h24" />
    <path d="M38 38c-2 5-8 5-10 9s-6 6-12 7" />
    <path d="M27 46l-3-4M21 51l-4-2" />
    <path d="M10 14h6M8 22h4" opacity=".55" />`, "Kite"],
  // D Senior: a compass rose over a dotted route.
  D_SENIOR: [`<circle cx="32" cy="30" r="18" fill="var(--art-soft)" />
    <path d="M32 16l5 14-5 14-5-14z" />
    <path d="M32 16l5 14h-10z" fill="currentColor" stroke="none" />
    <circle cx="32" cy="30" r="2" fill="var(--surface, #fff)" />
    <path d="M10 56c6-4 12 2 18-1s9-6 16-3 8 3 10 3" stroke-dasharray="1 5" />`, "Compass"],
  // E Senior: a lighthouse sending out its beam.
  E_SENIOR: [`<path d="M26 54l3-30h6l3 30z" fill="var(--art-soft)" />
    <path d="M27.5 40h9M28.4 32h7.2" />
    <path d="M27 24h10l-1.5-5h-7z" fill="currentColor" stroke="none" />
    <path d="M32 19v-4" />
    <path d="M38 20l16-7v14z" fill="var(--art-soft)" opacity=".9" />
    <path d="M26 20l-16-7v14z" fill="var(--art-soft)" opacity=".55" />
    <path d="M14 56h36" />`, "Lighthouse"],
};

export function classArt(levelId) {
  const [body, label] = ART[levelId] || ART.A_SENIOR;
  return wrap(body, label);
}
