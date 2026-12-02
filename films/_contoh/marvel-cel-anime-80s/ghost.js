// Zaa Office (Marvel Talk example): cel flames for the original "burning helmet" rider, drawn the 80s way: three flat colour
// layers (red edge, orange body, yellow core) with a dark outline on the outer layer, tongues re-drawn on twos (12 fps).
import { hash, rgba, TAU } from './cel.js';

export const FIRE = { f: 0 };   // current 12 fps drawing number (set by the page every frame)

// flame at (x, y) = centre of its base; h = height, w = base width; o.lean = sideways drift per unit of height (wind)
export function flame(g, x, y, h, w, ph = 0, o = {}) {
  if (h < 2) return;
  const lean = o.lean || 0, seed = o.seed || 1, n = o.n || 5, f = FIRE.f;
  const LAY = [['#e8321a', 1, '#3a0a04'], ['#ff8a1c', .72, null], ['#ffe27a', .44, null]];
  g.save();
  for (const [col, sc, edge] of LAY) {
    const ww = w * sc, hh = h * sc;
    g.beginPath();
    g.ellipse(x, y, ww * .55, ww * .32, 0, 0, TAU);
    for (let i = 0; i < n; i++) {
      const bx = x + (n > 1 ? i / (n - 1) - .5 : 0) * ww * .8;
      const r = hash(seed * 31 + i * 7.3 + f * .61);
      const hi = hh * (.5 + .5 * r) * (i === Math.floor(n / 2) ? 1.15 : 1);
      const wob = Math.sin(f * 1.7 + i * 2.3 + seed) * hi * .1;
      const tx = bx + lean * hi + wob, ty = y - hi, tw = ww / n * 1.25;
      g.moveTo(bx - tw, y);
      g.quadraticCurveTo(bx - tw * .9 + lean * hi * .35, y - hi * .55, tx, ty);
      g.quadraticCurveTo(bx + tw * .9 + lean * hi * .45, y - hi * .45, bx + tw, y);
      g.closePath();
    }
    g.fillStyle = col; g.fill('nonzero');
    if (edge) { g.strokeStyle = edge; g.lineWidth = (o.lw || 2.2); g.lineJoin = 'round'; g.stroke(); g.fillStyle = col; g.fill('nonzero'); }
  }
  g.restore();
}

// soft additive glow for the light layer
export function fireGlow(e, x, y, r, a = 1) {
  e.save(); e.globalCompositeOperation = 'lighter';
  const gr = e.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, rgba('#ffd27a', .75 * a)); gr.addColorStop(.35, rgba('#ff7a1c', .45 * a)); gr.addColorStop(1, rgba('#ff3a10', 0));
  e.fillStyle = gr; e.fillRect(x - r, y - r, r * 2, r * 2); e.restore();
}
