"""Kenapa Cacing Naik Habis Hujan (Colored Pencil) · score + rain + pencil foley + voice → out/mix.wav
(run from the library root with $LIB/.venv python; film.mjs build does it). Everything is placed from events.json (the page's EV).

  narration  out/vo/l1.wav … (ElevenLabs Depa or VoxCPM), compressed, ~10 dB over the bed; music ducks and gives up 300 Hz – 4 kHz under it.
  ambience   rain: hiss + drops, as much as the page says is falling in frame (cam.rain); a dull patter overhead underground (cam.under).
  foley      graphite writing / ruling, waxy colour-pencil hatching (as the demo), earth thuds while the ground shakes,
             a wet slither while the hero worm crawls, a lens tock for the magnifier.
  score      small acoustic, 104 bpm, built off the narration: a kalimba question (L1) → pizz + marimba guessing game, a sad
             two-note fall at each red cross → the descent (bass walks down, clarinet) → bowed vibraphone in the magnifier →
             marimba + kalimba run on the "toll road" → a suspended chord (still theories) → harp + glockenspiel resolve.
"""
import json, os, sys
import numpy as np, soundfile as sf, soxr
LIB = os.environ.get('LIB') or os.getcwd()
sys.path.insert(0, LIB)
from core.audio import sampler as S
from core.audio.sfx import SR, bp, lp, hp, add, compress, limit, click, whoosh

HERE = os.path.dirname(os.path.abspath(__file__))
D = json.load(open(os.path.join(HERE, 'events.json'), encoding='utf8'))
EV = D['ev']; DUR = float(D['dur'])
N = int(DUR * SR); tt = np.arange(N) / SR
rng = np.random.default_rng(7)
ev = lambda typ: [e for e in EV if e['type'] == typ]
first = lambda typ: next((e['t'] for e in EV if e['type'] == typ), None)
VO = {e['id']: e['t'] for e in ev('vo')}


def activity(kinds, k=0.9, sm=0.03):
    a = np.zeros(N); pw = np.zeros(N)
    for e in EV:
        if e['type'] not in kinds: continue
        i0 = int(e['t'] * SR); i1 = min(N, int((e['t'] + max(e.get('d', 0.05), 0.03)) * SR))
        if i1 <= i0 or i0 < 0: continue
        n = i1 - i0; env = np.ones(n); r = min(n // 3, int(0.02 * SR))
        if r > 0: env[:r] = np.linspace(0, 1, r); env[-r:] = np.linspace(1, 0, r)
        a[i0:i1] += env; pw[i0:i1] += env * e.get('pan', 0)
    pan = np.where(a > 1e-6, pw / np.maximum(a, 1e-6), 0)
    return smooth(1 - np.exp(-a * k), sm * SR), smooth(pan, sm * SR)


def scratch(lo, hi, grain_hz, depth, seed):
    r = np.random.default_rng(seed)
    x = bp(r.standard_normal(N), lo, hi, 2)
    g = lp(np.abs(r.standard_normal(N)), grain_hz, 1); g = g / (np.percentile(g, 95) + 1e-9)
    return x * ((1 - depth) + depth * g)


def wobble(rate, seed, power=1.0):
    r = np.random.default_rng(seed)
    ph = np.cumsum(rate * (1 + 2.5 * lp(r.standard_normal(N), 3, 1)) / SR) * 2 * np.pi
    return (0.5 + 0.5 * np.abs(np.sin(ph))) ** power


def pan_st(x, pan):
    th = (np.clip(pan, -1, 1) + 1) * np.pi / 4
    return np.stack([x * np.cos(th), x * np.sin(th)], 1)


def smooth(x, n):                                   # moving average via cumsum (np.convolve with long kernels is far too slow)
    n = max(1, int(n)); c = np.cumsum(np.concatenate([np.zeros(1), x])); y = (c[n:] - c[:-n]) / n
    pad = len(x) - len(y); return np.concatenate([np.full(pad // 2, y[0]), y, np.full(pad - pad // 2, y[-1])])


rms = lambda x: float(np.sqrt(np.mean(x ** 2)) + 1e-12)

# ---------------- foley ----------------
fx = np.zeros((N, 2))
lv, pn = activity({'write'}); fx += pan_st(scratch(2000, 6500, 800, 0.9, 1) * wobble(10, 2, 1.5) * lv, pn * 0.6) * 0.15
lv, pn = activity({'line'}); fx += pan_st(scratch(1800, 5200, 500, 0.7, 3) * wobble(4, 4) * lv, pn * 0.6) * 0.12
lv, pn = activity({'color'}, k=0.7, sm=0.08); fx += pan_st(scratch(600, 3200, 260, 0.75, 5) * wobble(7.5, 6, 2) * lv, pn * 0.7) * 0.18
lv, pn = activity({'crawl'}, k=0.6, sm=0.1)                                   # wet slither: soft squelchy band noise in pulses
fx += pan_st(scratch(300, 1600, 40, 0.9, 11) * wobble(2.2, 12, 3) * lv, pn * 0.5) * 0.10
lv, pn = activity({'water'}, k=0.6, sm=0.1); fx += pan_st(scratch(200, 900, 30, 0.8, 13) * wobble(1.5, 14, 2) * lv, pn * 0.4) * 0.12
for e in EV:
    p = e.get('pan', 0) * 0.6
    if e['type'] == 'tag': add(fx, lp(click(pitch=0.35, v=1.0), 2500) * 0.15, e['t'], 1.0, p)
    if e['type'] in ('write', 'line') and e.get('d', 0) > 0.1: add(fx, hp(click(pitch=0.6 + rng.random() * 0.2, v=1.0), 1500) * 0.04, e['t'], 1.0, p)
    if e['type'] == 'pop':
        add(fx, lp(click(pitch=0.22, v=1.0), 1800) * 0.35, e['t'], 1.0, p)
        add(fx, lp(whoosh(0.9, 1.0), 3000) * 0.10, e['t'] - 0.05, 1.0, 0)
    if e['type'] == 'thud':                                                        # the ground drumming
        n = int(0.35 * SR); x = lp(rng.standard_normal(n), 120, 2) * np.exp(-np.arange(n) / SR / 0.07)
        add(fx, x / (np.abs(x).max() + 1e-9) * 0.30, e['t'], 1.0, 0)
    if e['type'] in ('worm', 'mole'):
        n = int(0.25 * SR); x = bp(rng.standard_normal(n), 400, 1400) * np.sin(np.pi * np.arange(n) / n) ** 2
        add(fx, x * 0.05, e['t'], 1.0, p)

# ---------------- ambience: the rain ----------------
cam = sorted([(e['t'], e.get('rain', 0), e.get('under', 0)) for e in ev('cam')])
ct = [c[0] for c in cam]
rain_amt = np.interp(tt, ct, [c[1] for c in cam]); under = np.interp(tt, ct, [c[2] for c in cam])
rain_amt = smooth(rain_amt, 0.3 * SR); under = smooth(under, 0.3 * SR)
hiss = bp(rng.standard_normal(N), 900, 9000, 2) * (0.75 + 0.25 * lp(rng.standard_normal(N), 0.6, 1) * 20).clip(0.4, 1.2)
drops = np.zeros(N)
for i in np.nonzero(rng.random(N) < 140 / SR)[0]: drops[i] = rng.uniform(0.2, 1.0)
drops = bp(drops, 2500, 7000, 2) * 6
rain_open = (hiss * 0.03 + drops * 0.02) * rain_amt * (1 - under)
muff = lp(hiss, 300, 2) * 0.05 + lp(drops, 500, 2) * 0.03                          # underground: the rain as a dull patter overhead
rain_all = rain_open + muff * under * np.maximum(rain_amt, 0.6 * under)
fx += np.stack([rain_all, np.roll(rain_all, 557)], 1)

# ---------------- score ----------------
BEAT = 60 / 104
sc = []
def at(t, inst, p, d, v, pan=0.0, g=0.6): sc.append((t, inst, p, d, v, pan, g))
L = lambda i: VO.get(f'L{i}', 0)
# L1: the question (kalimba rises, stops on the 2nd)
for i, p in enumerate([72, 76, 79, 81, 79, 74]): at(L(1) + 0.2 + i * BEAT * 0.5, 'kalimba', p, 0.5, 0.42, 0.2, 0.55)
# L2–L4: the guessing game: pizz + marimba, light and bouncy; cut at every red cross
wrong = [e['t'] for e in ev('wrong')]
t = L(2) - 0.1; bass = [43, 50, 45, 50]; chords = [[67, 71, 74], [66, 69, 74], [64, 67, 72], [66, 69, 74]]; k = 0
while t < L(5) - 0.4:
    if not any(w - 0.05 <= t < w + 0.9 for w in wrong):
        bar = (k // 4) % 4
        if k % 2 == 0: at(t, 'contrabass_pizz', bass[bar], 0.5, 0.5, 0.0, 0.7)
        else:
            for p in chords[bar]: at(t, 'marimba', p, 0.3, 0.32, 0.25, 0.4)
    t += BEAT; k += 1
for w in wrong:                                     # wah-wah: a sad fall at each red cross
    at(w + 0.05, 'glockenspiel', 76, 0.4, 0.45, 0.2, 0.5); at(w + 0.32, 'glockenspiel', 71, 0.9, 0.42, 0.2, 0.5)
    at(w + 0.05, 'clarinet', 62, 0.3, 0.32, -0.2, 0.4); at(w + 0.32, 'clarinet', 58, 0.8, 0.30, -0.2, 0.4)
# L5–L6: the descent: the bass walks down, the clarinet follows; a harp line for the worms' home
for i, p in enumerate([43, 41, 40, 38, 36, 35, 33, 31]): at(L(5) + i * BEAT, 'contrabass_pizz', p, 1.0, 0.48, 0.0, 0.8)
for i, (p, d) in enumerate([(67, 1.1), (66, 1.1), (64, 1.1), (62, 1.6)]): at(L(5) + i * BEAT * 2, 'clarinet', p, d, 0.32, 0.2, 0.45)
for i, p in enumerate([62, 66, 69, 74, 69, 66]): at(L(6) + 0.2 + i * BEAT, 'harp', p, 1.0, 0.28, -0.2, 0.45)
# L7: inside the magnifier: bowed vibraphone, a low pulse under the thuds
pp = first('pop') or L(7)
at(pp, 'glockenspiel', 86, 1.5, 0.4, 0.3, 0.45)
for i, ch in enumerate([[50, 57, 62, 65], [48, 55, 60, 64]]):
    for p in ch: at(L(7) + i * 3.2, 'vibraphone_bowed', p, 3.4, 0.34, (p - 58) / 14, 0.5)
for e in ev('thud'): at(e['t'], 'contrabass_pizz', 31, 0.6, 0.45, 0.0, 0.6)
# L8: the toll road: marimba eighths, kalimba answers, pizz walking up
t = L(8) - 0.05; k = 0; run = [67, 71, 74, 79, 74, 71]
while t < L(9) - 0.4:
    if k % 2 == 0: at(t, 'contrabass_pizz', [43, 47, 50, 52][(k // 2) % 4], 0.5, 0.5, 0.0, 0.7)
    at(t, 'marimba', run[k % 6], 0.3, 0.30 + 0.04 * (k % 2 == 0), 0.25, 0.42)
    if k % 4 == 3: at(t + BEAT * 0.5, 'kalimba', run[(k + 2) % 6] + 12, 0.4, 0.34, -0.25, 0.45)
    t += BEAT * 0.5; k += 1
# L9–L10: still theories: a suspended chord, thin
for p in [55, 60, 62, 67]: at(L(9), 'vibraphone_bowed', p, 4.0, 0.32, (p - 60) / 14, 0.45)
at(L(9) + 1.0, 'clarinet', 67, 0.6, 0.30, 0.2, 0.42); at(L(9) + 1.6, 'clarinet', 69, 1.4, 0.30, 0.2, 0.42)
for p in [55, 59, 62, 67]: at(L(10), 'vibraphone_bowed', p, 3.0, 0.32, (p - 60) / 14, 0.45)
# L11 + tail: resolve on G: harp arpeggio, pizz, glockenspiel under the title
tt0 = first('title') or L(11)
for i, p in enumerate([43, 50, 55, 59, 62, 67, 71]): at(tt0 + i * 0.05, 'harp', p, 4.0, 0.48, -0.3 + i * 0.1, 0.7)
at(tt0, 'contrabass_pizz', 31, 1.5, 0.52, 0.0, 0.8)
for i, p in enumerate([79, 83, 86]): at(tt0 + 1.4 + i * 0.32, 'glockenspiel', p, 1.6, 0.34, 0.2 - 0.1 * i, 0.45)
for i, p in enumerate([72, 76, 79, 83]): at(DUR - 2.6 + i * BEAT * 0.5, 'kalimba', p, 0.8, 0.36, 0.2, 0.5)
S.seed(11)
music = S.render([e for e in sc if e[0] < DUR], dur=DUR + 4, master=False)[:N]
if len(music) < N: music = np.pad(music, ((0, N - len(music)), (0, 0)))
music = S.room(music, size=0.4, mix=0.18)
music *= (np.clip((DUR - tt) / 1.6, 0, 1) ** 1.3)[:, None]

# ---------------- narration ----------------
vo = np.zeros(N); voenv = np.zeros(N)
for e in ev('vo'):
    x, sr = sf.read(os.path.join(HERE, 'out', 'vo', e['id'].lower() + '.wav'), dtype='float32')
    if x.ndim > 1: x = x.mean(1)
    if sr != SR: x = soxr.resample(x, sr, SR)
    i = int(e['t'] * SR)
    if i >= N: continue
    n = min(len(x), N - i); vo[i:i + n] += x[:n]; voenv[i:i + n] = 1
vo = compress(hp(vo, 90), thr=0.12, ratio=3.0)
duck = np.clip(smooth(voenv, 0.25 * SR) * 1.6, 0, 1)
mid = np.stack([bp(music[:, c], 300, 4000, 2) for c in range(2)], 1)
music = music - mid * (0.55 * duck)[:, None]
music *= (1 - 0.45 * duck)[:, None]
bed = music * 0.8 + fx
if voenv.any():
    on = voenv > 0
    vo *= (rms(bed[on].mean(1)) * 10 ** (10 / 20)) / rms(vo[on])
mix = bed + np.stack([vo, vo], 1)

# ---------------- master ----------------
mix = np.stack([compress(mix[:, 0], thr=0.3, ratio=2.5), compress(mix[:, 1], thr=0.3, ratio=2.5)], 1)
ceil = min(0.9, rms(mix) * 10 ** (11 / 20))
mix = np.stack([limit(mix[:, 0], ceil=ceil), limit(mix[:, 1], ceil=ceil)], 1)
os.makedirs(os.path.join(HERE, 'out'), exist_ok=True)
sf.write(os.path.join(HERE, 'out', 'mix.wav'), mix.astype(np.float32), SR)
used = ['kalimba', 'contrabass_pizz', 'marimba', 'glockenspiel', 'clarinet', 'harp', 'vibraphone_bowed']
cr = S.credits(used)
open(os.path.join(HERE, 'out', 'music-credits.txt'), 'w', encoding='utf8').write('\n'.join(cr) if isinstance(cr, list) else str(cr))
print('mix', mix.shape, 'peak', round(float(np.abs(mix).max()), 3))
