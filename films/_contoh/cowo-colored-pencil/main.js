// Kenapa Cacing Naik Habis Hujan (Colored Pencil) — entry
await document.fonts.load('40px WK', 'ABCabc');
const m = await import('./film.js');
await m.init();
window.DUR = m.DUR; window.EV = m.EV; window.TEXTS = m.TEXTS;
window.render = t => m.render(t);
window.READY = true;
