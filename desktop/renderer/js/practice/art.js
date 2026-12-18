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

/** Crisp 3-tier vector streak flame (tier 0 = dim, 1 = amber, 2 = coral, 3 = golden-violet). */
export function flameIcon(tier = 0) {
  const n = `fl${++uid}`;
  const palettes = [
    ["#cbd5e1", "#94a3b8", "#e2e8f0"],
    ["#ffd43b", "#f76707", "#fff3bf"],
    ["#ff922b", "#e03131", "#ffe066"],
    ["#ffe066", "#ae3ec9", "#fff9db"],
  ];
  const [c1, c2, c3] = palettes[Math.min(3, Math.max(0, tier))];
  return `<svg class="px-svg-flame" viewBox="0 0 28 28" aria-hidden="true">
    <defs><linearGradient id="${n}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
    <path d="M14.6 2.2c.4 4.2 3.8 6.4 5.4 9.7 1.3 2.7 1.1 6.3-.8 8.8-1.8 2.4-4.7 3.8-7.5 3.6-3.7-.2-6.8-2.9-7.4-6.6-.4-2.5.4-5.1 2-7 .4-.5 1.2-.2 1.1.5-.2 1.4.4 2.5 1.3 3.1-.3-3.8 1.5-8.2 5-11.9.4-.4 1-.2.9.2z" fill="url(#${n})"/>
    <path d="M14.2 12.6c1.6 2.2 2.9 3.6 2.8 5.9-.1 2.2-1.8 3.9-3.9 3.8-1.9-.1-3.3-1.6-3.3-3.5 0-1.9 1.5-3.4 2.9-4.9.5-.5 1.1-1.1 1.5-1.3z" fill="${c3}" opacity=".9"/>
  </svg>`;
}

/** Glossy vector heart for solo/class lives. */
export function heartSvg() {
  const n = `ht${++uid}`;
  return `<svg class="px-svg-heart" viewBox="0 0 28 28" aria-hidden="true">
    <defs><linearGradient id="${n}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff8787"/><stop offset="1" stop-color="#e03131"/></linearGradient></defs>
    <path class="ht-body" d="M14 24.4s-9.6-5.9-11-12.1C2 7.8 5.2 4.4 9.2 4.4c2.1 0 3.8 1.1 4.8 2.7 1-1.6 2.7-2.7 4.8-2.7 4 0 7.2 3.4 6.2 7.9-1.4 6.2-11 12.1-11 12.1z" fill="url(#${n})"/>
    <path class="ht-shine" d="M6.8 9.8c.2-1.5 1.5-2.6 3-2.6" stroke="#fff" stroke-width="2" stroke-linecap="round" fill="none" opacity=".7"/>
  </svg>`;
}

/** Beveled 3D star for the Results screen. */
export function starSvg(on = false) {
  const n = `st${++uid}`;
  return `<svg class="px-svg-star" viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <linearGradient id="${n}g" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="${on ? "#fff3bf" : "rgba(255,255,255,0.22)"}"/>
        <stop offset="0.55" stop-color="${on ? "#fcc419" : "rgba(255,255,255,0.14)"}"/>
        <stop offset="1" stop-color="${on ? "#f08c00" : "rgba(255,255,255,0.08)"}"/>
      </linearGradient>
    </defs>
    <path d="M32 4.5l8.1 16.4 18.1 2.6-13.1 12.8 3.1 18-16.2-8.5-16.2 8.5 3.1-18L5.8 23.5l18.1-2.6z" fill="url(#${n}g)" stroke="${on ? "#d9480f" : "rgba(255,255,255,0.18)"}" stroke-width="${on ? "2.4" : "1.5"}" stroke-linejoin="round"/>
    ${on ? `<path d="M32 10.5l5.4 11 12 1.8-8.7 8.4-8.7-21.2z" fill="#fff" opacity=".32"/>` : ""}
  </svg>`;
}

/** Floating gold crown for 1st place on the podium. */
export function crownSvg() {
  const n = `cr${++uid}`;
  return `<svg class="px-crown" viewBox="0 0 56 36" aria-hidden="true">
    <defs><linearGradient id="${n}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3bf"/><stop offset="0.55" stop-color="#fcc419"/><stop offset="1" stop-color="#e67700"/></linearGradient></defs>
    <path d="M6 28L3 10l13 8 12-14 12 14 13-8-3 18z" fill="url(#${n})" stroke="#d9480f" stroke-width="2" stroke-linejoin="round"/>
    <rect x="6" y="28" width="44" height="5" rx="2.5" fill="#f59f00" stroke="#d9480f" stroke-width="1.5"/>
    <circle cx="28" cy="4" r="3" fill="#fff3bf" stroke="#d9480f" stroke-width="1.5"/>
    <circle cx="3" cy="10" r="2.5" fill="#fff3bf" stroke="#d9480f" stroke-width="1.5"/>
    <circle cx="53" cy="10" r="2.5" fill="#fff3bf" stroke="#d9480f" stroke-width="1.5"/>
    <circle cx="28" cy="21" r="2.8" fill="#e03131"/><circle cx="17" cy="22" r="2" fill="#339af0"/><circle cx="39" cy="22" r="2" fill="#20c997"/>
  </svg>`;
}

/** Glossy vector balloon for Balloon Rescue. */
export function balloonSvg(k = 0) {
  const hue = (k * 52 + 340) % 360;
  const n = `bl${++uid}`;
  return `<svg class="pq-bl-svg" viewBox="0 0 54 90" aria-hidden="true">
    <defs><radialGradient id="${n}" cx=".34" cy=".28" r=".72"><stop offset="0" stop-color="#fff" stop-opacity=".85"/><stop offset=".35" stop-color="hsl(${hue} 90% 66%)"/><stop offset="1" stop-color="hsl(${hue} 80% 44%)"/></radialGradient></defs>
    <path class="bl-string" d="M27 59 C23 68, 31 74, 27 86" fill="none" stroke="rgba(100,116,139,.65)" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M24 58 L30 58 L28 62 L26 62 Z" fill="hsl(${hue} 78% 42%)"/>
    <ellipse cx="27" cy="30" rx="22" ry="27" fill="url(#${n})"/>
    <ellipse cx="19" cy="20" rx="4.5" ry="9" transform="rotate(24 19 20)" fill="#fff" opacity=".55"/>
  </svg>`;
}

/** Layered sky clouds & grassy hills backdrop for Word Rain. */
export function rainSceneSvg() {
  return `<svg class="pq-sky-scene" viewBox="0 0 800 320" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <g class="pq-cloud c1" fill="#fff" opacity=".82">
      <ellipse cx="120" cy="64" rx="52" ry="22"/><ellipse cx="156" cy="54" rx="36" ry="22"/><ellipse cx="86" cy="66" rx="28" ry="16"/>
    </g>
    <g class="pq-cloud c2" fill="#fff" opacity=".72">
      <ellipse cx="560" cy="48" rx="48" ry="18"/><ellipse cx="598" cy="42" rx="30" ry="18"/><ellipse cx="526" cy="52" rx="26" ry="14"/>
    </g>
    <g class="pq-cloud c3" fill="#fff" opacity=".58">
      <ellipse cx="360" cy="94" rx="36" ry="14"/><ellipse cx="386" cy="88" rx="22" ry="14"/>
    </g>
    <path d="M0 282 Q160 250 320 278 T640 272 T800 280 L800 320 L0 320 Z" fill="#8ce99a" opacity=".75"/>
    <path d="M0 294 Q200 272 420 292 T800 286 L800 320 L0 320 Z" fill="#40c057"/>
    <circle cx="96" cy="296" r="3.5" fill="#fff"/><circle cx="242" cy="292" r="3" fill="#ffe066"/>
    <circle cx="518" cy="297" r="3.5" fill="#fff"/><circle cx="688" cy="291" r="3" fill="#ffdeeb"/>
  </svg>`;
}

/** Crisp teardrop icon for Word Rain drop pills. */
export function dropSvg() {
  return `<svg class="pq-drop-ico" viewBox="0 0 18 22" aria-hidden="true"><path d="M9 1.5C9 1.5 2 9.4 2 14a7 7 0 0 0 14 0C16 9.4 9 1.5 9 1.5z" fill="#339af0"/><ellipse cx="6.5" cy="13.2" rx="1.5" ry="2.6" transform="rotate(-18 6.5 13.2)" fill="#fff" opacity=".72"/></svg>`;
}

/** Small woven basket icon for Sort headers. */
export function basketSvg(idx = 0) {
  const c = idx === 0 ? "#0ca678" : "#f76707";
  const c2 = idx === 0 ? "#63e6be" : "#ffc078";
  return `<svg class="pq-basket-ico" viewBox="0 0 36 28" aria-hidden="true">
    <path d="M10 11L15 3M26 11L21 3" stroke="${c}" stroke-width="2.5" stroke-linecap="round"/>
    <path d="M4 11h28l-3 14a2 2 0 0 1-2 1.6H9a2 2 0 0 1-2-1.6z" fill="${c2}" stroke="${c}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M3 11h30" stroke="${c}" stroke-width="3" stroke-linecap="round"/>
    <path d="M12 16v6M18 16v6M24 16v6" stroke="${c}" stroke-width="1.8" stroke-linecap="round" opacity=".55"/>
  </svg>`;
}

/** Crisp inline SVG UK flag (Windows renders emoji flags as plain "GB"). */
export function ukFlagSvg() {
  return `<svg class="px-flag-svg" viewBox="0 0 32 22" aria-hidden="true">
    <rect width="32" height="22" rx="3" fill="#012169"/>
    <path d="M0 0L32 22M32 0L0 22" stroke="#fff" stroke-width="4.4"/>
    <path d="M0 0L32 22M32 0L0 22" stroke="#C8102E" stroke-width="2"/>
    <path d="M16 0v22M0 11h32" stroke="#fff" stroke-width="6.5"/>
    <path d="M16 0v22M0 11h32" stroke="#C8102E" stroke-width="3.6"/>
  </svg>`;
}
