/* Practice — drawn art: trophy medals (one per trophy, in its colour; greyed while still to win) and the Practice
 * hero (a target with flying word cards). Plain SVG made here, so it is sharp on a projector and needs no files. */
import { esc } from "../html.js";
import { TROPHIES } from "../../studio/practice/score.js";

let uid = 0;
/** A trophy as a medal on a ribbon. locked: still to win (grey, with a lock). */
export function trophyBadge(id, { size = 48, locked = false, title = "" } = {}) {
  const t = TROPHIES[id];
  if (!t) return "";
  const n = `tb${++uid}`;
  const c = locked ? "#94a3b8" : t.color;
  return `<span class="px-medal${locked ? " locked" : ""}" style="--s:${size}px" ${title ? `title="${esc(title)}"` : ""} role="img" aria-label="${esc(t.name)}${locked ? " (not won yet)" : ""}">
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="${n}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".45" stop-color="${c}"/><stop offset="1" stop-color="${c}" stop-opacity=".85"/></linearGradient>
        <radialGradient id="${n}r" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset=".6" stop-color="#fff" stop-opacity=".18"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
      </defs>
      <path d="M20 4h9l5 16-9 5zM44 4h-9l-5 16 9 5z" fill="${c}" opacity=".75"/>
      <path d="M22 4h5l4 13-5 3zM42 4h-5l-4 13 5 3z" fill="#fff" opacity=".25"/>
      <circle cx="32" cy="40" r="20" fill="url(#${n}g)" stroke="${c}" stroke-width="2.5"/>
      <circle cx="32" cy="40" r="15.5" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="1.5" stroke-dasharray="2 3"/>
      <circle cx="32" cy="40" r="20" fill="url(#${n}r)"/>
    </svg>
    <span class="px-medal-i">${locked ? "🔒" : t.icon}</span>
  </span>`;
}

/** The hero art of the Practice start screen. */
export function heroArt() {
  return `<svg class="pr-hero-art" viewBox="0 0 320 220" aria-hidden="true">
    <defs>
      <radialGradient id="prh-glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#2dd4bf" stop-opacity=".35"/><stop offset="1" stop-color="#2dd4bf" stop-opacity="0"/></radialGradient>
      <linearGradient id="prh-card" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#eef2ff"/></linearGradient>
    </defs>
    <circle cx="160" cy="118" r="104" fill="url(#prh-glow)"/>
    <g class="prh-target">
      <circle cx="160" cy="120" r="70" fill="#ef4444"/><circle cx="160" cy="120" r="56" fill="#fff"/>
      <circle cx="160" cy="120" r="42" fill="#ef4444"/><circle cx="160" cy="120" r="28" fill="#fff"/>
      <circle cx="160" cy="120" r="14" fill="#ef4444"/>
    </g>
    <g class="prh-arrow"><path d="M160 120 L248 52" stroke="#334155" stroke-width="5" stroke-linecap="round"/><path d="M248 52 l-4 16 l14 -6 z M248 52 l-16 4 l6 -14 z" fill="#14b8a6"/><circle cx="160" cy="120" r="5" fill="#0f172a"/></g>
    <g class="prh-card c1" transform="translate(22 34) rotate(-10)"><rect width="86" height="40" rx="10" fill="url(#prh-card)" stroke="#c7d2fe" stroke-width="2"/><text x="43" y="26" text-anchor="middle" font-family="Fredoka, sans-serif" font-weight="600" font-size="17" fill="#4338ca">brave</text></g>
    <g class="prh-card c2" transform="translate(214 150) rotate(8)"><rect width="88" height="40" rx="10" fill="url(#prh-card)" stroke="#99f6e4" stroke-width="2"/><text x="44" y="26" text-anchor="middle" font-family="Fredoka, sans-serif" font-weight="600" font-size="17" fill="#0f766e">giraffe</text></g>
    <g class="prh-card c3" transform="translate(30 156) rotate(6)"><rect width="70" height="38" rx="10" fill="url(#prh-card)" stroke="#fde68a" stroke-width="2"/><text x="35" y="25" text-anchor="middle" font-family="Fredoka, sans-serif" font-weight="600" font-size="16" fill="#b45309">s_im</text></g>
    <g class="prh-star" transform="translate(262 22)"><path d="M14 0l4 9 10 1-7 7 2 10-9-5-9 5 2-10-7-7 10-1z" fill="#fbbf24"/></g>
    <g class="prh-star s2" transform="translate(110 8) scale(.7)"><path d="M14 0l4 9 10 1-7 7 2 10-9-5-9 5 2-10-7-7 10-1z" fill="#a78bfa"/></g>
  </svg>`;
}
