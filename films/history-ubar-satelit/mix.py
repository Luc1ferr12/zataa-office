"""Ubar (Radar Sweep Documentary) · desert wind + scan foley + low score + voice → out/mix.wav
(run from the library root with $LIB/.venv python; film.mjs build does it). Everything is placed from events.json (the page's EV).

  ambience   a night desert: low wind bed with slow gusts and a fine sand hiss; it thins in the orbit shot (B).
  foley      an air surge on every scan push, sonar pings with two quieter echoes (panned), a radar carrier in the swath,
             a struck cold ring on each tag, the collapse: a deep rumble, a thud and falling grit.
  score      92 bpm, CC0 samples: contrabass + cellos held long, bowed vibraphone pads; a vibraphone pulse when the tracks
             appear; timpani at the collapse; a thin open fifth on the question (L9); glockenspiel under the end card.
  narration  out/vo/l1.wav … (VoxCPM2 / any engine), compressed, ~10 dB over the bed; music ducks and gives up 300 Hz – 4 kHz.
"""
import json, os, sys
import numpy as np, soundfile as sf, soxr
LIB = os.environ.get('LIB') or os.getcwd()
sys.path.insert(0, LIB)
from core.audio import sampler as S
from core.audio.sfx import SR, bp, lp, hp, add, compress, limit, thump, whoosh, click

HERE = os.path.dirname(os.path.abspath(__file__))
D = json.load(open(os.path.join(HERE, 'events.json'), encoding='utf8'))
EV = D['ev']; DUR = float(D['dur'])
N = int(DUR * SR); tt = np.arange(N) / SR
rng = np.random.default_rng(1992)
BEAT = 60 / 92
ev = lambda typ: [e for e in EV if e['type'] == typ]
first = lambda typ: next((e['t'] for e in EV if e['type'] == typ), None)
VO = {e['id']: e['t'] for e in ev('vo')}
VD = {e['id']: e.get('d', 3) for e in ev('vo')}
SHOT = {e['id']: e['t'] for e in ev('shot')}
L = lambda i: VO.get(f'L{i}', 0)


def smooth(x, n):                                    # moving average via cumsum
    n = max(1, int(n)); c = np.cumsum(np.concatenate([np.zeros(1), x])); y = (c[n:] - c[:-n]) / n
    pad = len(x) - len(y); return np.concatenate([np.full(pad // 2, y[0]), y, np.full(pad - pad // 2, y[-1])])


rms = lambda x: float(np.sqrt(np.mean(x ** 2)) + 1e-12)
def pan_st(x, pan):
    th = (np.clip(pan, -1, 1) + 1) * np.pi / 4
    return np.stack([x * np.cos(th), x * np.sin(th)], 1)
def envpts(pts): xs, ys = zip(*pts); return np.interp(tt, xs, ys)

# ---------------- ambience ----------------
wind = lp(rng.standard_normal(N), 260, 2)
wind /= np.abs(wind).max() + 1e-9
gust = 0.6 + 0.4 * smooth(np.interp(tt, np.arange(0, DUR + 4, 2.7), rng.random(int((DUR + 4) / 2.7) + 1)), 1.2 * SR)
hiss = hp(rng.standard_normal(N), 3500, 2); hiss /= np.abs(hiss).max() + 1e-9
tB, tC = SHOT.get('B', 99), SHOT.get('C', 99)
amb_lv = envpts([(0, 0), (0.6, 1), (tB - .2, 1), (tB + .3, 0.35), (tC - .3, 0.35), (tC + .2, 1), (DUR - 1.5, 1), (DUR, 0)])
amb = np.stack([wind * gust, np.roll(wind, 4410) * gust], 1) * 0.32 + np.stack([hiss, np.roll(hiss, 977)], 1) * (0.012 * gust)[:, None]
amb *= amb_lv[:, None]

# ---------------- foley ----------------
fx = np.zeros((N, 2))
def ping(at, v=1.0, pan=0.0, f=1320):
    n = int(1.6 * SR); x = np.arange(n) / SR
    s = np.sin(2 * np.pi * f * x) * np.exp(-x / 0.32) + 0.25 * np.sin(2 * np.pi * f * 2.01 * x) * np.exp(-x / 0.12)
    for k, (dt, g) in enumerate([(0.0, 1.0), (0.42, 0.35), (0.84, 0.14)]):
        add(fx, s * 0.12 * v * g, at + dt, 1.0, pan * (1 if k % 2 == 0 else -0.6))
for e in ev('surge'):
    w = lp(whoosh(0.55, 1.0), 2400) * 0.10
    add(fx, w, e['t'] - 0.08, 1.0, -0.3 + 0.6 * rng.random())
for e in ev('ping'): ping(e['t'], 1.4 if e.get('big') else 0.9, 0.0, 1180 if e.get('last') else 1320)
for e in ev('tag'): add(fx, bp(click(pitch=1.6, v=1.0), 1500, 7000) * 0.10, e['t'], 1.0, -0.2)
sw = first('swath')
if sw is not None:                                  # the radar carrier while the swath passes: a soft high tone with a slow beat
    a, b = int((tB + .2) * SR), int(min(DUR, L(5)) * SR); x = np.arange(b - a) / SR
    car = (np.sin(2 * np.pi * 2093 * x) * 0.5 + np.sin(2 * np.pi * 2097 * x) * 0.5) * np.sin(np.pi * x / x[-1]) ** 0.5
    fx[a:b] += pan_st(car * 0.010, 0.25)
for e in ev('collapse'):
    t0 = e['t']; n = int(2.6 * SR); x = np.arange(n) / SR
    rum = lp(rng.standard_normal(n), 110, 2) * np.minimum(1, x / 0.08) * np.exp(-x / 0.9)
    add(fx, rum / (np.abs(rum).max() + 1e-9) * 0.42, t0, 1.0, 0.1)
    add(fx, thump(1.0, 48) * 0.5, t0 + 0.05, 1.0, 0.0)
    for k in range(26):                               # grit and small stones after
        add(fx, hp(click(pitch=0.8 + rng.random() * 1.2, v=1.0), 1200) * (0.05 * rng.random()), t0 + 0.2 + rng.random() * 1.8, 1.0, -0.5 + rng.random())

# ---------------- score ----------------
sc = []
def at(t, inst, p, d, v, pan=0.0, g=0.6): sc.append((t, inst, p, d, v, pan, g))
# A: a low D held, a bowed fifth opening above it
at(0.3, 'contrabass', 26, L(3) - 0.3, 0.42, 0.0, 0.7); at(0.3, 'cellos', 38, L(3) - 0.4, 0.34, -0.2, 0.55)
for p in [62, 69]: at(L(1) + 0.4, 'vibraphone_bowed', p, 5.5, 0.30, (p - 64) / 12, 0.45)
for p in [62, 65, 69]: at(L(2), 'vibraphone_bowed', p, 5.0, 0.28, (p - 64) / 12, 0.42)
# B: the orbit: higher and colder; when the tracks appear a vibraphone pulse on the beat, warm major colour
at(tB, 'cellos', 43, L(4) - tB, 0.30, -0.2, 0.5); at(tB, 'contrabass', 31, L(6) - tB, 0.36, 0.0, 0.6)
for p in [67, 74, 79]: at(tB + 0.2, 'vibraphone_bowed', p, L(4) - tB, 0.26, (p - 72) / 12, 0.38)
t = L(4) + 0.6; i = 0
while t < L(6) - 0.4:
    at(t, 'vibraphone', [74, 79, 81, 78][i % 4], 0.7, 0.30 + 0.06 * (i % 4 == 0), 0.25, 0.4); t += BEAT; i += 1
for p in [55, 62, 66, 71]: at(L(5), 'vibraphone_bowed', p, 4.0, 0.30, (p - 62) / 12, 0.42)
# C: 1992, the fort: low strings again, a single harp figure when it is named
at(tC, 'contrabass', 26, L(7) - tC, 0.38, 0.0, 0.6); at(tC, 'cellos', 38, L(7) - tC, 0.30, -0.2, 0.5)
for k, p in enumerate([50, 57, 62, 64, 69]): at(L(6) + 2.4 + k * 0.08, 'harp', p, 3.0, 0.40, -0.3 + k * 0.12, 0.55)
# D: the cave and the collapse
for p in [50, 53, 57]: at(L(7), 'vibraphone_bowed', p, 3.0, 0.28, (p - 53) / 10, 0.4)
tc = first('collapse') or L(7) + 2
at(tc, 'timpani', 38, 2.5, 0.75, 0.0, 0.8); at(tc + 0.02, 'contrabass', 26, 4.0, 0.45, 0.0, 0.7)
for p in [50, 56, 62]: at(L(8), 'vibraphone_bowed', p, 4.0, 0.26, (p - 56) / 10, 0.38)
# E: the question: an open fifth, thin, left hanging; then the end card resolves on D
for p in [62, 69, 76]: at(L(9), 'vibraphone_bowed', p, VD.get('L9', 5) + 0.5, 0.26, (p - 69) / 14, 0.4)
at(L(9), 'cellos', 38, VD.get('L9', 5), 0.24, -0.2, 0.42)
te = first('end') or DUR - 3
for k, p in enumerate([38, 45, 50, 54, 57, 62]): at(te + k * 0.06, 'harp', p, 4.0, 0.42, -0.3 + k * 0.1, 0.6)
for k, p in enumerate([74, 78, 81]): at(te + 0.9 + k * 0.4, 'glockenspiel', p, 1.6, 0.30, 0.2 - 0.1 * k, 0.4)
S.seed(7)
music = S.render([e for e in sc if e[0] < DUR], dur=DUR + 4, master=False)[:N]
if len(music) < N: music = np.pad(music, ((0, N - len(music)), (0, 0)))
music = S.room(music, size=0.6, mix=0.25)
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
music *= (1 - 0.4 * duck)[:, None]
bed = music * 0.8 + fx + amb * (1 - 0.35 * duck)[:, None]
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
cr = S.credits(sorted({e[1] for e in sc}))
open(os.path.join(HERE, 'out', 'music-credits.txt'), 'w', encoding='utf8').write('\n'.join(cr) if isinstance(cr, list) else str(cr))
print('mix', mix.shape, 'peak', round(float(np.abs(mix).max()), 3))
