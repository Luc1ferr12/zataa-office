// Ghost Rider (80s Cel Anime) — entry
await document.fonts.load('60px "Dela Gothic One"', 'ゴーストライダージョニー・ブレイズマーベル・トーク');
await Promise.all(['italic 900 56px Kanit', 'italic 800 56px Kanit', 'italic 600 56px Kanit', '500 40px "Barlow SC"', '600 40px "Barlow SC"', '700 40px "Barlow SC"'].map(f => document.fonts.load(f)));
const m = await import('./film.js');
await m.init();
window.DUR = m.DUR; window.EV = m.EV; window.TEXTS = m.TEXTS;
window.render = t => m.render(t);
window.READY = true;
