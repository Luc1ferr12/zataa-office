"""Ghost Rider (80s Cel Anime) · city-pop score re-cut to the film + engine / fire / rain foley + voice -> out/mix.wav
(run from the library root with $LIB/.venv python; film.mjs build does it). Everything is placed from events.json (the page's EV).

  score      the library demo's original city-pop / synth-funk score (styles/cel-anime-80s/demo/music/score.py, MIT, 116 BPM),
             rendered once into the library and re-cut bar by bar: the page's 'music' event says which demo bar plays under
             each film bar (intro -> title brass -> verse -> pre-chorus with the one-beat cut-out -> chorus on the
             transformation -> key-changed chorus -> ending chord). Neighbouring demo bars stay one piece; jumps get a short crossfade.
  foley      engine, rain, whoosh, impact, ignite and roar follow the demo's mix.py / core/audio/sfx.py; new here: pen scratch,
             paper burning, the fire crackle around the rider and the penance-stare drone.
  narration  out/vo/l1.wav ... (ElevenLabs Indah / any engine), compressed and level-matched; score ducks ~9 dB under it.
  No Marvel music or sound is used.
"""
import json, os, sys, subprocess
import numpy as np, soundfile as sf, soxr
from scipy.ndimage import maximum_filter1d, uniform_filter1d
LIB = os.environ.get('LIB') or os.getcwd()
sys.path.insert(0, os.path.join(LIB, 'core', 'audio'))
from sfx import *          # SR (48 kHz), noise, bp/lp/hp, norm, brown, click, crash, thump, ignite, roar, heartbeat, compress, limit, add

HERE = os.path.dirname(os.path.abspath(__file__))
E = json.load(open(os.path.join(HERE, 'events.json'), encoding='utf8'))
DUR = float(E['dur']); EV = E['ev']; N = int(DUR * SR)
rng = np.random.default_rng(1972)

# ---------- score: demo bars re-cut onto the film's bars ----------
SCORE = os.path.join(LIB, 'styles', 'cel-anime-80s', 'demo', 'music', 'score.wav')
if not os.path.exists(SCORE):
    subprocess.run([sys.executable, os.path.join(os.path.dirname(SCORE), 'score.py')], check=True)
sc, sr = sf.read(SCORE, dtype='float32')
if sr != SR: sc = soxr.resample(sc, sr, SR)
M = next(e for e in EV if e['type'] == 'music'); BARS, BAR = M['bars'], float(M['bar'])
mus = np.zeros((N, 2)); XF = int(.02 * SR)
k = 0
while k < len(BARS):
    j = k                                                  # run of consecutive demo bars = one uncut piece
    while j + 1 < len(BARS) and BARS[j + 1] == BARS[j] + 1: j += 1
    a, b = int(BARS[k] * BAR * SR), int((BARS[j] + 1) * BAR * SR) + XF
    if j == len(BARS) - 1: b = len(sc)                     # the last piece rings out to the end of the score
    piece = sc[a:min(b, len(sc))].astype(np.float64).copy()
    s0 = int(k * BAR * SR)
    if k > 0: piece[:XF] *= np.linspace(0, 1, XF)[:, None]
    if j < len(BARS) - 1: piece[-XF:] *= np.linspace(1, 0, XF)[:, None]
    n = min(len(piece), N - s0)
    if n > 0: mus[s0:s0 + n] += piece[:n]
    k = j + 1

# ---------- foley ----------
def sweep_noise(d, f0, f1, v=1.0):
    n = noise(d); out = np.zeros_like(n); step = 480
    for i in range(0, len(n), step):
        u = i / len(n); f = f0 * (f1 / f0) ** u; s = bp(n[max(0, i - 2000):i + step], f * .7, min(f * 1.4, 20000))[-step:]; out[i:i + len(s)] = s
    return norm(out * np.sin(np.pi * t_(d) / d) ** 1.5) * v
def engine(d, v=1.0):        # harmonic saw at a cruising rpm, uneven ignition, exhaust put-put (demo mix.py, steady rpm)
    tt = t_(d); f0 = 32 + 190 * (.72 + .05 * np.sin(2 * np.pi * .3 * tt)); ph = np.cumsum(f0 / SR) * 2 * np.pi
    jit = 1 + .06 * lp(noise(d), 30) / .1; x = sum(a * np.sin(ph * h + h * .3) * jit for h, a in [(1, 1), (2, .7), (3, .45), (4, .35), (6, .2), (8, .12)])
    x = np.tanh((x + bp(noise(d), 180, 2400) * (.5 + .5 * np.sin(ph)) ** 3 * .6) * 1.4)
    return lp(x, 3200) * np.minimum(1, np.minimum(tt / .25, (d - tt) / .25)) * v
def rain(d):
    x = hp(lp(noise(d), 7000), 300) * .18; dr = np.zeros(len(x)); ii = rng.integers(0, len(x), int(800 * d)); dr[ii] = rng.uniform(.2, 1, len(ii))
    return (x + bp(dr, 2000, 9000) * 1.5) * np.minimum(1, np.minimum(t_(d) / .1, (d - t_(d)) / .1))
def crackle(d, dens=60, v=1.0):   # fire / burning paper: pops on a low roar
    x = lp(brown(d), 600) * .4; c = np.zeros(len(x)); ii = rng.integers(0, len(x), int(dens * d)); c[ii] = rng.uniform(.3, 1, len(ii))
    x = x + hp(c, 1500) * 3
    return norm(x) * np.minimum(1, np.minimum(t_(d) / .2, (d - t_(d)) / .3)) * v
def scratch(d, v=1.0):       # pen on paper: band noise in short strokes
    tt = t_(d); env = (np.sin(2 * np.pi * 5.5 * tt) > -.2) * 1.0
    return norm(bp(noise(d), 2500, 7000) * uniform_filter1d(env, int(.01 * SR))) * v
def drone(d, v=1.0):         # low swell + heartbeat under the penance stare
    tt = t_(d); x = sum(np.sin(2 * np.pi * f * tt + p) for f, p in [(55, 0), (55.7, 1), (82.4, 2)]) * .3 + bp(noise(d), 200, 900) * .2
    x = x * np.minimum(1, tt / 1.2) * np.minimum(1, (d - tt) / .4)
    for b in np.arange(.4, d - .5, .9): hb = heartbeat(.9); i = int(b * SR); n = min(len(hb), len(x) - i); x[i:i + n] += hb[:n] * .8
    return norm(x) * v

sfxb = np.zeros((N, 2))
G = dict(crton=.35, whoosh=.32, launch=.5, engine=.22, rain=.35, fire=.3, burn=.45, sign=.35, ignite=.9, roar=.55, impact=1.0, stare=.6, tapenoise=.3, end=.35)
for e in EV:
    ty, t0, v = e['type'], e['t'], e.get('v', 1.0); d = e.get('d', 1.0); pan = 0.0
    if ty == 'crton':
        dd = 1.2; tt = t_(dd); th = thump(1, 60); th = np.pad(th, (0, max(0, len(tt) - len(th))))[:len(tt)]
        x = norm(th) * .8 + np.sin(2 * np.pi * 15700 * tt) * .05 * np.exp(-tt / .8) + hp(noise(dd), 4000) * np.exp(-tt / .05) * .3
    elif ty == 'whoosh': x = sweep_noise(.5, 600, 5000, v); pan = .3
    elif ty == 'launch': x = sweep_noise(.9, 400, 6000, v)
    elif ty == 'engine': x = engine(d, v)
    elif ty == 'rain': x = rain(d); pan = -.2
    elif ty == 'fire': x = crackle(d, 40, v); pan = .2
    elif ty == 'burn': x = crackle(d, 90, v)
    elif ty == 'sign': x = scratch(d, v); pan = .15
    elif ty == 'ignite': x = ignite(v)
    elif ty == 'roar': x = roar(d, v)
    elif ty == 'impact':
        parts = [thump(1, 45), crash(.6) * .6, lp(noise(.35), 2500) * np.exp(-t_(.35) / .08)]
        n = max(len(q) for q in parts); x = norm(sum(np.pad(q, (0, n - len(q))) for q in parts)) * v
    elif ty == 'stare': x = drone(d, v)
    elif ty == 'tapenoise':
        tt = t_(d); x = bp(noise(d), 1500, 9000) * (.6 + .4 * np.sign(np.sin(2 * np.pi * 23 * tt))) + np.sin(2 * np.pi * (60 + 30 * np.sin(2 * np.pi * 7 * tt)) * tt) * .5
        x = norm(x) * np.minimum(1, (d - tt) / .08) * v
    elif ty == 'end': x = norm(sum(np.sin(2 * np.pi * f * t_(1.8)) * np.exp(-t_(1.8) / .6) for f in (1318, 1976, 2637))) * v
    else: continue
    add(sfxb, x, t0, G.get(ty, .4), pan)

# ---------- narration ----------
vob = np.zeros((N, 2))
for e in EV:
    if e['type'] != 'vo': continue
    p = os.path.join(HERE, 'out', 'vo', e['id'].lower() + '.wav')
    if not os.path.exists(p): continue
    y, sr = sf.read(p, dtype='float32')
    if y.ndim > 1: y = y.mean(1)
    if sr != SR: y = soxr.resample(y, sr, SR)
    y = y.astype(np.float64); y = y / (np.abs(y).max() + 1e-9)
    y = compress(limit(y, .6, .005) / .6, .3, 3.0)
    y = y / (np.sqrt((y ** 2).mean()) + 1e-9) * .12
    add(vob, y, e['t'], 1.0, 0.0)

# ---------- duck + master ----------
act = (np.abs(vob).max(1) > .01).astype(float)
cov = np.clip(uniform_filter1d(maximum_filter1d(act, int(.3 * SR)), int(.25 * SR)), 0, 1)
mix = mus * (1 - .64 * cov)[:, None] + sfxb * .8 * (1 - .3 * cov)[:, None] + vob * 1.75
tt = np.arange(N) / SR
mix *= np.clip((DUR - tt) / 1.0, 0, 1)[:, None]
mix *= .98 / (np.percentile(np.abs(mix), 99.99) + 1e-9)
for c in range(2): mix[:, c] = limit(mix[:, c], .97)
os.makedirs(os.path.join(HERE, 'out'), exist_ok=True)
sf.write(os.path.join(HERE, 'out', 'mix.wav'), mix.astype(np.float32), SR)
open(os.path.join(HERE, 'out', 'music-credits.txt'), 'w', encoding='utf8').write('Score & SFX synthesized in code (no samples): original city-pop score from the Lemo-Opuscar cel-anime-80s demo (MIT), re-cut to this film.')
print('mix', mix.shape, 'peak', round(float(np.abs(mix).max()), 3))
