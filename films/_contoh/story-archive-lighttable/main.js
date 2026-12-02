// Lawang Sewu (Archive Light Table) — entry
await Promise.all(['400 40px PM', '500 40px PM', '400 40px PS', '600 40px PS', '500 40px SS', 'italic 500 40px SS'].map(f => document.fonts.load(f)));
const m = await import('./film.js');
await m.init();
window.DUR = m.DUR(); window.EV = m.EV; window.TEXTS = m.TEXTS;
window.render = t => m.render(t);
window.READY = true;
