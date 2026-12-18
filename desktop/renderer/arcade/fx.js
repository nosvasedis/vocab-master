/* Lingo Arcade — visual effects: 3D-tumbling canvas confetti (paper, stars, diamonds, ribbons)
   and floating score popups. Big-screen moments (title screens, round cards, sparks) live in showtime.js. */

const COLORS = ["#14b8a6", "#2dd4bf", "#fbbf24", "#f26b3a", "#6366f1", "#fb7185", "#38bdf8", "#fef3c7"];

/** A five-pointed star of radius r around (0, 0). */
function star(c, r) {
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const d = i % 2 ? r * 0.44 : r;
    i ? c.lineTo(Math.cos(a) * d, Math.sin(a) * d) : c.moveTo(Math.cos(a) * d, Math.sin(a) * d);
  }
  c.closePath();
  c.fill();
}

/** A crisp 4-point sparkle diamond. */
function diamond(c, r) {
  c.beginPath();
  c.moveTo(0, -r);
  c.quadraticCurveTo(r * 0.22, -r * 0.22, r, 0);
  c.quadraticCurveTo(r * 0.22, r * 0.22, 0, r);
  c.quadraticCurveTo(-r * 0.22, r * 0.22, -r, 0);
  c.quadraticCurveTo(-r * 0.22, -r * 0.22, 0, -r);
  c.closePath();
  c.fill();
}

export function confetti(host, { count = 140, originX = 0.5, originY = 0.35, spread = 1 } = {}) {
  if (!host || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const canvas = document.createElement("canvas");
  canvas.className = "arc-confetti";
  const rect = host.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  host.appendChild(canvas);
  const c = canvas.getContext("2d");
  c.scale(dpr, dpr);
  const parts = Array.from({ length: count }, () => {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.15 * spread;
    const speed = 7.5 + Math.random() * 12;
    const r = Math.random();
    return {
      x: rect.width * originX + (Math.random() - 0.5) * 40,
      y: rect.height * originY,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      w: 6 + Math.random() * 7,
      h: 8 + Math.random() * 11,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.22,
      tilt: Math.random() * Math.PI * 2,
      vtilt: 0.12 + Math.random() * 0.22,
      swayAmp: 0.4 + Math.random() * 0.9,
      swayFreq: 0.04 + Math.random() * 0.05,
      color: COLORS[(Math.random() * COLORS.length) | 0],
      shape: r < 0.16 ? "circle" : r < 0.34 ? "star" : r < 0.48 ? "diamond" : r < 0.64 ? "ribbon" : "rect",
      life: 0,
    };
  });
  let frame;
  const step = () => {
    if (!canvas.isConnected) return;
    c.clearRect(0, 0, rect.width, rect.height);
    let alive = 0;
    for (const p of parts) {
      p.life++;
      p.vy += 0.29;
      p.vx *= 0.984;
      p.vy *= 0.986;
      p.x += p.vx + Math.sin(p.life * p.swayFreq + p.tilt) * p.swayAmp;
      p.y += p.vy;
      p.rot += p.vr;
      p.tilt += p.vtilt;
      if (p.y > rect.height + 36) continue;
      alive++;
      const flip = Math.cos(p.tilt);
      c.save();
      c.globalAlpha = Math.max(0, Math.min(1, 1.65 - p.life / 120));
      c.translate(p.x, p.y);
      c.rotate(p.rot);
      c.fillStyle = p.color;
      if (p.shape === "circle") { c.beginPath(); c.arc(0, 0, p.w / 2, 0, Math.PI * 2); c.fill(); }
      else if (p.shape === "star") star(c, p.w * 0.78);
      else if (p.shape === "diamond") diamond(c, p.w * 0.85);
      else if (p.shape === "ribbon") c.fillRect(-p.w / 5, -p.h, p.w / 2.4, p.h * 2 * Math.max(0.18, Math.abs(flip)));
      else c.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.max(0.15, Math.abs(flip)));
      c.restore();
    }
    if (alive && parts[0].life < 260) frame = requestAnimationFrame(step);
    else canvas.remove();
  };
  frame = requestAnimationFrame(step);
  return () => { cancelAnimationFrame(frame); canvas.remove(); };
}

/** Float a "+10" style label from an element. */
export function floatText(fromEl, text, { color = "#34d399" } = {}) {
  if (!fromEl) return;
  const r = fromEl.getBoundingClientRect();
  const n = document.createElement("div");
  n.className = "arc-float";
  n.textContent = text;
  n.style.left = `${r.left + r.width / 2}px`;
  n.style.top = `${r.top}px`;
  n.style.color = color;
  document.body.appendChild(n);
  setTimeout(() => n.remove(), 1200);
}
