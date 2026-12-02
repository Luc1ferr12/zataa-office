"""Berkas: Villain Pengganti (Halftone Dossier) · synth pop-print score + print foley + voice -> out/mix.wav
(run from the library root with $LIB/.venv python; film.mjs build does it). Everything is placed from events.json (the page's EV).

  instruments  kick, snare, clap, hat, marimba pluck, music-box bell, square bass, pizzicato, triangle pad and the foley
               (stamp, shutter, boing, pop, whoosh, key click, sparkle) are the library demo's synths
               (styles/halftone-dossier/demo/music.py, MIT), unchanged.
  score        120 BPM, laid on the film's own cuts: groove under the exhibits, a pizzicato + snap 'secret' under the night
               title page and the theory board, a snare roll + sweep into the date, the drop on the TAYANG stamp,
               bells on the end card. The music empties just before every stamp so it lands alone.
  narration    out/vo/l1.wav ... (ElevenLabs Indah / any engine), ~9 dB over the bed; the music ducks under it.
"""
import json, os, sys
import numpy as np, soundfile as sf, soxr
from scipy.signal import lfilter, butter
HERE = os.path.dirname(os.path.abspath(__file__))
D = json.load(open(os.path.join(HERE, 'events.json'), encoding='utf8'))
EV = D['ev']; DUR = float(D['dur'])
SR = 44100; N = int(SR * DUR)
L = np.zeros(N); R = np.zeros(N)
rng = np.random.default_rng(7)
BEAT = 0.5; BAR = 2.0
def mtof(m): return 440.0 * 2 ** ((m - 69) / 12)

def add(sig, t0, gain=1.0, pan=0.0):
    i = int(t0 * SR)
    if i >= N or i < 0: return
    sig = sig[: N - i] * gain
    l = np.cos((pan + 1) * np.pi / 4); r = np.sin((pan + 1) * np.pi / 4)
    L[i:i + len(sig)] += sig * l * 1.414
    R[i:i + len(sig)] += sig * r * 1.414

def env(n, a=0.002, d=0.2, s=0.0, rel=0.05, hold=None):
    t = np.arange(n) / SR
    e = np.minimum(1, t / max(a, 1e-4))
    if hold is None:
        e = e * np.exp(-np.maximum(0, t - a) / d)
    else:
        e = np.where(t < hold, e, e * np.exp(-(t - hold) / rel))
    return e

def lp(x, fc, order=2):
    b, a = butter(order, min(fc / (SR / 2), 0.99)); return lfilter(b, a, x)
def hp(x, fc, order=2):
    b, a = butter(order, fc / (SR / 2), 'high'); return lfilter(b, a, x)
def bp(x, lo, hi, order=2):
    b, a = butter(order, [lo / (SR / 2), hi / (SR / 2)], 'band'); return lfilter(b, a, x)

# ---------- instruments ----------
def kick(g=1.0):
    n = int(0.35 * SR); t = np.arange(n) / SR
    f = 48 + 110 * np.exp(-t * 28)
    ph = 2 * np.pi * np.cumsum(f) / SR
    s = np.sin(ph) * np.exp(-t * 9) + 0.25 * np.exp(-t * 300) * rng.standard_normal(n) * 0.3
    return np.tanh(s * 1.6) * g

def snare():
    n = int(0.22 * SR); t = np.arange(n) / SR
    noise = bp(rng.standard_normal(n), 1500, 8000) * np.exp(-t * 18)
    tone = np.sin(2 * np.pi * 190 * t) * np.exp(-t * 30)
    return noise * 0.7 + tone * 0.5

def clap():
    n = int(0.25 * SR); out = np.zeros(n)
    for k, off in enumerate([0, 0.011, 0.022]):
        i = int(off * SR); m = n - i; t = np.arange(m) / SR
        out[i:] += bp(rng.standard_normal(m), 900, 5000) * np.exp(-t * (60 if k < 2 else 16))
    return out * 0.6

def snap():
    n = int(0.08 * SR); t = np.arange(n) / SR
    return bp(rng.standard_normal(n), 2000, 7000) * np.exp(-t * 70) * 0.8

def hat(open_=False):
    n = int((0.18 if open_ else 0.05) * SR); t = np.arange(n) / SR
    return hp(rng.standard_normal(n), 7000) * np.exp(-t * (18 if open_ else 90)) * 0.35

def pluck(m, dur=0.35, bright=1.0):
    # xylophone/marimba feel: fundamental + 4× overtone with fast decay
    n = int(dur * SR); t = np.arange(n) / SR; f = mtof(m)
    s = (np.sin(2 * np.pi * f * t) * np.exp(-t * 7)
         + 0.35 * bright * np.sin(2 * np.pi * f * 3.99 * t) * np.exp(-t * 30)
         + 0.12 * np.sin(2 * np.pi * f * 2 * t) * np.exp(-t * 12))
    return s * np.minimum(1, t / 0.002)

def bell(m, dur=1.6):
    # music box
    n = int(dur * SR); t = np.arange(n) / SR; f = mtof(m)
    s = (np.sin(2 * np.pi * f * t) * np.exp(-t * 2.6)
         + 0.4 * np.sin(2 * np.pi * f * 2.76 * t) * np.exp(-t * 6)
         + 0.2 * np.sin(2 * np.pi * f * 5.4 * t) * np.exp(-t * 11))
    return s * np.minimum(1, t / 0.001)

def bass(m, dur=0.22):
    n = int(dur * SR); t = np.arange(n) / SR; f = mtof(m)
    ph = 2 * np.pi * f * t
    s = np.sin(ph) + 0.3 * np.sign(np.sin(ph)) * 0.5
    s = lp(s, 900)
    return s * env(n, 0.004, 0.18, hold=dur * 0.7, rel=0.03)

def pizz(m, dur=0.18):
    n = int(dur * SR); t = np.arange(n) / SR; f = mtof(m)
    s = lp(np.sign(np.sin(2 * np.pi * f * t)) * 0.6 + np.sin(2 * np.pi * f * t), 1400)
    return s * np.exp(-t * 16) * np.minimum(1, t / 0.003)

def pad(ms, dur):
    n = int(dur * SR); t = np.arange(n) / SR; s = np.zeros(n)
    for m in ms:
        f = mtof(m)
        for det in (-0.12, 0.12):
            ph = 2 * np.pi * f * (1 + det / 100) * t
            s += 2 / np.pi * np.arcsin(np.sin(ph))  # triangle wave
    s = lp(s / (len(ms) * 2), 2200)
    a = np.minimum(1, t / 0.08); r = np.minimum(1, (dur - t) / 0.15)
    return s * a * np.clip(r, 0, 1)

# ---------- sound effects ----------
def stamp(big=False):
    n = int(0.9 * SR); t = np.arange(n) / SR
    f = 40 + 90 * np.exp(-t * 18)
    boom = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * (4 if big else 7))
    click = lp(rng.standard_normal(n), 3000) * np.exp(-t * 55)
    s = np.tanh((boom * 1.4 + click * 0.9) * 1.5)
    if big:
        cr = hp(rng.standard_normal(n), 4000) * np.exp(-t * 3.2) * 0.35
        s = s + cr
    return s

def shutter():
    n = int(0.16 * SR); out = np.zeros(n)
    for off in (0, 0.06):
        i = int(off * SR); m = n - i; t = np.arange(m) / SR
        out[i:] += bp(rng.standard_normal(m), 1200, 6000) * np.exp(-t * 110)
    return out * 0.9

def boing(f0=220, f1=520, dur=0.4):
    n = int(dur * SR); t = np.arange(n) / SR
    f = f0 + (f1 - f0) * (1 - np.exp(-t * 14)) + 25 * np.sin(2 * np.pi * 18 * t) * np.exp(-t * 6)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 7) * 0.7

def pop(f=900):
    n = int(0.12 * SR); t = np.arange(n) / SR
    fr = f * (1 + 1.2 * np.exp(-t * 60))
    return np.sin(2 * np.pi * np.cumsum(fr) / SR) * np.exp(-t * 35)

def clink(f=2600):
    n = int(0.3 * SR); t = np.arange(n) / SR
    return (np.sin(2 * np.pi * f * t) + 0.5 * np.sin(2 * np.pi * f * 2.3 * t)) * np.exp(-t * 22) * 0.4

def crash_glass():
    n = int(1.1 * SR); t = np.arange(n) / SR
    s = hp(rng.standard_normal(n), 2500) * np.exp(-t * 7) * 0.6
    s += lp(rng.standard_normal(n), 400) * np.exp(-t * 25) * 0.8
    for k in range(14):
        f = rng.uniform(2200, 7500); d = rng.uniform(0, 0.25)
        i = int(d * SR); m = n - i; tt = np.arange(m) / SR
        s[i:] += np.sin(2 * np.pi * f * tt) * np.exp(-tt * rng.uniform(10, 25)) * 0.18
    return s

def whoosh(dur=0.55, up=True):
    n = int(dur * SR); t = np.arange(n) / SR
    x = rng.standard_normal(n); out = np.zeros(n)
    seg = 512
    for i in range(0, n, seg):
        p = i / n; fc = 400 + 3500 * (p if up else 1 - p)
        out[i:i + seg] = bp(x[max(0, i - 2048):i + seg], fc * 0.7, fc * 1.3)[-len(x[i:i + seg]):]
    return out * np.sin(np.pi * t / dur) ** 2 * 1.2

def plop():
    n = int(0.25 * SR); t = np.arange(n) / SR
    f = 260 * np.exp(-t * 6) + 80
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 14) * 0.9

def key_click():
    n = int(0.04 * SR); t = np.arange(n) / SR
    return bp(rng.standard_normal(n), 2500, 9000) * np.exp(-t * 160) * 0.5

def sparkle():
    out = np.zeros(int(0.9 * SR))
    for k, m in enumerate([84, 88, 91, 96, 100]):
        b = bell(m, 0.7) * 0.35; i = int(k * 0.045 * SR)
        out[i:i + len(b)] += b[: len(out) - i]
    return out

def meow(dur=0.5, f0=640, gain=0.6):
    n = int(dur * SR); t = np.arange(n) / SR; p = t / dur
    f = f0 * (0.9 + 0.45 * np.sin(np.pi * np.clip(p * 1.25, 0, 1)) - 0.25 * p) * (1 + 0.012 * np.sin(2 * np.pi * 6 * t))
    ph = 2 * np.pi * np.cumsum(f) / SR
    # formants glide /i/ → /a/ → /u/
    F1 = np.interp(p, [0, .35, 1], [350, 850, 400]); F2 = np.interp(p, [0, .35, 1], [2300, 1400, 900])
    s = np.zeros(n)
    for h in range(1, 16):
        fh = f * h
        a = np.exp(-((fh - F1) / 260) ** 2) + 0.7 * np.exp(-((fh - F2) / 380) ** 2) + 0.05
        s += a * np.sin(ph * h) / h ** 0.3
    s += 0.02 * hp(rng.standard_normal(n), 3000)
    e = np.minimum(1, t / 0.03) * np.clip((dur - t) / 0.12, 0, 1)
    return s / 6 * e * gain

def roll(t0, t1):
    # snare roll, accelerando + crescendo
    t = t0
    while t < t1:
        p = (t - t0) / (t1 - t0)
        add(snare(), t, 0.15 + 0.5 * p, pan=rng.uniform(-.2, .2))
        t += 0.125 * (1 - p) + 0.03 * p


# ---------- foley from the page's events ----------
ev = lambda typ: [e for e in EV if e['type'] == typ]
STAMPS = [e['t'] for e in ev('stamp')]
for e in EV:
    t0, k = e['t'], e['type']
    if k == 'pops':
        for i in range(e.get('n', 5)): add(pop((900 if e.get('hi') else 560) + 80 * i), t0 + i * .06, .22, -.3 + .1 * (i % 6))
    elif k == 'stamp': add(stamp(big=bool(e.get('big'))), t0, .55 if e.get('small') else (.9 if e.get('big') else .75))
    elif k == 'shutter': add(shutter(), t0, .6)
    elif k == 'boing': add(boing(260, 620), t0, .45)
    elif k == 'whoosh': add(whoosh(.4), t0, .32, rng.uniform(-.3, .3))
    elif k == 'slide': add(whoosh(.35, up=False), t0, .25, .2); add(plop(), t0 + .3, .35)
    elif k == 'swipe': add(whoosh(.3), t0, .35, -.4); add(key_click(), t0 + .25, .6)
    elif k == 'string': add(clink(2000), t0, .35, -.3); add(clink(1500), t0 + .5, .35, .3)
    elif k == 'tick':
        t = t0
        while t < t0 + e['d']: add(key_click(), t, .25, .4); t += .5
    elif k == 'end': add(sparkle(), t0, .5)

# ---------- score on the film's cuts ----------
C_, Am, F_, G_, E7 = [60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 56, 59, 62]
MEL = [[72, 0, 76, 79, 81, 79, 76, 0], [81, 0, 84, 81, 79, 0, 76, 74], [72, 74, 77, 0, 81, 0, 79, 77], [79, 0, 74, 0, 71, 74, 79, 0]]
PROG = [C_, Am, F_, G_]
CUT = sorted(e['t'] + .2 for e in ev('whoosh'))          # scene starts (the whoosh sits .2 s before each cut)
VO = {e['id']: e['t'] for e in ev('vo')}
start = [0.0] + CUT
scene_of = lambda t: max(i for i, s in enumerate(start) if s <= t + 1e-6)
MODE = {0: 'intro', 1: 'full', 2: 'full', 3: 'sneak', 4: 'full', 5: 'full', 6: 'sneak', 7: 'build', 8: 'outro', 9: 'end'}
tS8 = next((s for s in STAMPS if s > start[7]), None) if len(start) > 7 else None
quiet = lambda t: any(0 <= s - t < .45 for s in STAMPS)   # the music empties before every stamp
b = 0; t0 = .4
while t0 < DUR - 1.0:
    sc = scene_of(t0); mode = MODE.get(sc, 'full')
    if mode == 'build' and tS8 and t0 >= tS8 - .05: mode = 'drop'
    ch = PROG[b % 4]; root = ch[0] - 24
    for k in range(8):
        tt = t0 + k * BEAT / 2
        if tt >= DUR - 1 or quiet(tt): continue
        if mode in ('intro', 'full', 'drop'):
            if k % 2 == 0: add(kick(), tt, .85 if mode != 'intro' else .7)
            if k in (2, 6) and mode != 'intro': add(snare(), tt, .5); add(clap(), tt, .3, .15)
            add(hat(k == 7), tt + (.012 if k % 2 else 0), .5, .35)
            if [0, None, 12, 0, None, 0, 12, None][k] is not None: add(bass(root + [0, 0, 12, 0, 0, 0, 12, 0][k]), tt, .5)
            if mode != 'intro' and MEL[b % 4][k]: add(pluck(MEL[b % 4][k]), tt, .28, .2 if k % 2 else -.2)
        elif mode == 'sneak':
            m = [45, 0, 48, 0, 49, 50, 0, 0][k] if b % 2 == 0 else [52, 0, 51, 50, 49, 0, 47, 0][k]
            if m: add(pizz(m), tt, .75)
            if k in (2, 6): add(snap(), tt, .5, .3)
            if k in (0, 4): add(kick(.6), tt, .6)
        elif mode == 'build':
            if k % 2 == 0: add(kick(.7), tt, .5 + .05 * k)
        elif mode == 'outro':
            m = [84, 79, 76, 79, 84, 0, 86, 0][k]
            if m: add(bell(m), tt, .2, -.3 + .08 * k)
    if mode in ('full', 'drop') and not quiet(t0): add(pad([m + 12 for m in ch], BAR), t0, .14)
    if mode == 'build':
        add(pad([m + 12 for m in G_], BAR), t0, .18)
        tt = t0
        while tt < t0 + BAR and not (tS8 and tt >= tS8 - .45):
            p = (tt - t0) / BAR; add(snare(), tt, .12 + .4 * p, rng.uniform(-.2, .2)); tt += .125 * (1 - p) + .03 * p
    if mode == 'outro': add(pad([m + 12 for m in C_], BAR), t0, .12); add(bass(36, 1.2), t0, .3)
    b += 1; t0 += BAR
te = next((e['t'] for e in EV if e['type'] == 'end'), DUR - 2)
for k, m in enumerate([72, 76, 79, 84, 88]): add(bell(m, 2.2), te + k * .035, .2, -.4 + .2 * k)

music = np.stack([L, R], 1)
# ---------- narration + duck ----------
def smooth(x, n):
    n = max(1, int(n)); c = np.cumsum(np.concatenate([np.zeros(1), x])); y = (c[n:] - c[:-n]) / n
    pad_ = len(x) - len(y); return np.concatenate([np.full(pad_ // 2, y[0]), y, np.full(pad_ - pad_ // 2, y[-1])])
vo = np.zeros(N); on = np.zeros(N)
for e in ev('vo'):
    p = os.path.join(HERE, 'out', 'vo', e['id'].lower() + '.wav')
    if not os.path.exists(p): continue
    x, sr = sf.read(p, dtype='float32')
    if x.ndim > 1: x = x.mean(1)
    if sr != SR: x = soxr.resample(x, sr, SR)
    i = int(e['t'] * SR)
    if i >= N: continue
    n = min(len(x), N - i); vo[i:i + n] += x[:n]; on[i:i + n] = 1
duck = np.clip(smooth(on, .25 * SR) * 1.5, 0, 1)
music *= (1 - .5 * duck)[:, None]
rms = lambda x: float(np.sqrt(np.mean(x ** 2)) + 1e-12)
if on.any():
    m = on > 0; vo *= rms(music[m].mean(1)) * 10 ** (9 / 20) / rms(vo[m])
mix = music + np.stack([vo, vo], 1)
tt = np.arange(N) / SR
mix *= np.clip((DUR - tt) / 1.2, 0, 1)[:, None]
mix = mix / (np.max(np.abs(mix)) + 1e-9) * 1.6
mix = np.tanh(mix) * 0.9
os.makedirs(os.path.join(HERE, 'out'), exist_ok=True)
sf.write(os.path.join(HERE, 'out', 'mix.wav'), mix.astype(np.float32), SR)
open(os.path.join(HERE, 'out', 'music-credits.txt'), 'w', encoding='utf8').write('Score & SFX synthesized in code (no samples): synths from the Lemo-Opuscar halftone-dossier demo (MIT).')
print('mix', mix.shape, 'peak', round(float(np.abs(mix).max()), 3))
