// Kadmos & Naga Ares (Stained Glass) — entry
await Promise.all(['40px Cinzel', '600 40px Cinzel', '40px "IM Fell English"'].map(f => document.fonts.load(f)));
const m = await import('./film.js');
await m.init();
window.DUR = m.DUR; window.EV = m.EV; window.TEXTS = m.TEXTS;
window.render = t => m.render(t);
window.READY = true;
