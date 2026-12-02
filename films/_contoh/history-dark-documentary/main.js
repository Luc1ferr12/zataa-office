// Ubar (Radar Sweep Documentary) — entry
await Promise.all(['200 40px Plex', '300 40px Plex', '600 40px Plex', '300 40px JBM', '500 40px JBM'].map(f => document.fonts.load(f)));
const m = await import('./film.js');
await m.init();
window.DUR = m.DUR; window.EV = m.EV; window.TEXTS = m.TEXTS;
window.render = t => m.render(t);
window.READY = true;
