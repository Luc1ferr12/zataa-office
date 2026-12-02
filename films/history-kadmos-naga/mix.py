"""Kadmos & Naga Ares (Stained Glass) · glass/lead/stone foley + organ & recorder score + voice -> out/mix.wav
(run from the library root with $LIB/.venv python; film.mjs build does it). Everything is placed from events.json (the page's EV).

  foley      the library demo's glass modes, lead creak, crack, welds, air (styles/stained-glass/demo/mix.py, MIT), plus the
             sown warriors rising out of the earth and two sinking back.
  score      the demo's original D-Dorian score (music/score.py: organ, recorder chant, harp, hand chimes, bells, glass), written on
             the demo clock tau; every note, silence and ramp is moved onto film time through the same warp the page uses
             (the 'warp' event: line starts <-> demo beats), so the battle stops dead on the blow and the bell lands on the kneel.
  narration  out/vo/l1.wav ... (VoxCPM2 / any engine), compressed, reverb of a small room; the score ducks under it.
"""
import json, os, sys
import numpy as np, soundfile as sf, soxr
LIB = os.environ.get('LIB') or os.getcwd()
sys.path.insert(0, LIB)
from core.audio import sampler as S
from core.audio.sfx import SR, t_, env_exp, bp, lp, hp, noise, norm, brown, compress, limit, add
from scipy.signal import fftconvolve

HERE = os.path.dirname(os.path.abspath(__file__))
EVJ = json.load(open(os.path.join(HERE, 'events.json'), encoding='utf8'))
DUR = float(EVJ['dur']); ev = EVJ['ev']; N = int(DUR * SR)
fx = np.zeros((N, 2)); vo = np.zeros((N, 2)); amb = np.zeros((N, 2))
rng = np.random.default_rng(34)
WP = next(e for e in ev if e['type'] == 'warp'); WT, WTAU = WP['wt'], WP['wtau']
def T(x):                                            # demo clock tau -> film time (piecewise linear, as film.js tOf)
    if x >= WTAU[-1]: return WT[-1] + (x - WTAU[-1])
    return float(np.interp(x, [0] + WTAU, [0] + WT))
def smooth(x, n):                                    # moving average via cumsum
    n = max(1, int(n)); c = np.cumsum(np.concatenate([np.zeros(1), x])); y = (c[n:] - c[:-n]) / n
    pad = len(x) - len(y); return np.concatenate([np.full(pad // 2, y[0]), y, np.full(pad - pad // 2, y[-1])])

def hall_ir(d=2.6, damp=2600, pre=.02):
    n = int(d * SR); e = np.exp(-np.arange(n) / SR / (d / 6.9))
    ir = np.stack([lp(rng.standard_normal(n), damp) * e, lp(rng.standard_normal(n), damp) * e], 1)
    ir = np.concatenate([np.zeros((int(pre * SR), 2)), ir]); ir[0] = 1; return ir / np.abs(ir).sum(0) * 5
def verb(x, ir, mix=.3):
    y = np.stack([fftconvolve(x[:, c], ir[:, c])[:len(x)] for c in range(2)], 1); return x * (1 - mix) + y * mix
HALL = hall_ir(); ROOM = hall_ir(1.1, 3500, .008)

# ---------- glass & lead foley ----------
def glass_tink(v=1., f0=None, d=1.2, bright=1.):
    """struck glass: inharmonic modal partials (plate-ish ratios), fast attack, long-ish ring"""
    f0 = f0 or rng.uniform(2300, 3400); t = t_(d); y = np.zeros_like(t)
    for r, a, tau in [(1, 1, .5), (2.32, .6, .32), (4.25, .38, .2), (6.63, .22, .12), (9.38, .12, .07)]:
        y += a * np.sin(2 * np.pi * f0 * r * t + rng.uniform(0, 6)) * np.exp(-t / (tau * d))
    y += .25 * hp(noise(d), 5000) * np.exp(-t / .004) * bright
    return y * v * .35
def glass_crack(v=1.):
    d = 2.2; t = t_(d); y = np.zeros_like(t)
    y += hp(noise(d), 1500) * np.exp(-t / .03) * 1.2                              # the snap
    y += bp(noise(d), 180, 900) * np.exp(-t / .06) * .9                            # body of the pane
    for k in range(26):                                                            # the crack running + tinkle rain
        at = rng.uniform(.0, .28) if k < 12 else rng.uniform(.2, 1.4); n0 = int(at * SR)
        s = glass_tink(rng.uniform(.25, .8) * (1 if k < 12 else .5), rng.uniform(2500, 6200), rng.uniform(.25, .7))
        y[n0:n0 + len(s)] += s[:len(y) - n0]
    return y * v
def lead_creak(d=1.0, v=1.):
    """soft lead came bending: slow stick-slip friction, low band"""
    t = t_(d); rate = 18 + 10 * np.sin(2 * np.pi * .7 * t)
    ph = np.cumsum(rate) / SR; pulses = (np.sin(2 * np.pi * ph) > .92).astype(float)
    y = bp(pulses * noise(d) * .7 + pulses * .6, 260, 1400) * np.sin(np.pi * t / d) ** .5
    return y * v
def grind(d=1.0, v=1.):
    """glass edge sliding along a came: gritty band noise with a faint squeal"""
    t = t_(d); e = np.sin(np.pi * np.clip(t / d, 0, 1)) ** .7
    y = bp(noise(d), 1800, 5200) * .5 * (1 + .6 * np.sin(2 * np.pi * 23 * t) * rng.uniform(.3, 1))
    y += .12 * np.sin(2 * np.pi * (1900 + 200 * np.sin(2 * np.pi * 1.3 * t)) * t) * e
    return y * e * v
def weld(v=1.):
    d = .7; t = t_(d); y = hp(noise(d), 3500) * np.exp(-t / .12) * .45            # soldering hiss
    g = glass_tink(.5, 3000, .6); y[:len(g)] += g[:len(y)]
    return y * v
def air(d=1.2, v=1., lo=300, hi=2400):
    t = t_(d); e = np.sin(np.pi * np.clip(t / d, 0, 1)) ** 1.5
    return bp(noise(d), lo, hi) * e * v * .5
def step_tick(v=1.):
    return glass_tink(v * .35, rng.uniform(3800, 4600), .25, .6)
def wings(v=1.):
    d = .9; t = t_(d); y = np.zeros_like(t)
    for k in range(4):
        n0 = int((k * .16 + rng.uniform(0, .02)) * SR); s = bp(noise(.12), 300, 2500) * np.hanning(int(.12 * SR) + 0)[:int(round(.12 * SR))]
        y[n0:n0 + len(s)] += s * (1 - k * .15)
    return y * v * .6
def clash(v=1.):
    d = 1.0; t = t_(d); y = np.zeros_like(t); g = glass_tink(.7, rng.uniform(1900, 2600), .8); y[:len(g)] += g
    y += lp(noise(d), 180) * np.exp(-t / .07) * 1.2                                 # low thud of the swing
    return y * v
def ignite(v=1., d=2.4):
    t = t_(d); e = np.clip(t / 1.2, 0, 1) ** 1.5 * np.exp(-np.clip(t - 1.6, 0, None) / .6)
    y = lp(noise(d), 900) * .4 * e
    cr = (rng.random(len(t)) > .9994).astype(float); y += bp(cr, 1500, 6000) * 2.5 * e
    return y * v
def crackle_bed(d, v=1.):
    t = t_(d); cr = (rng.random(len(t)) > .99975).astype(float) * rng.uniform(.3, 1, len(t))
    return (bp(cr, 1200, 7000) * 2 + lp(noise(d), 260) * .04) * v

# ---------- events (already on film time) ----------
def earth(d, f=700, v=.5):
    t = t_(d); return lp(noise(d), f) * np.sin(np.pi * np.clip(t / d, 0, 1)) * v
for e in ev:
    t0, k = e['t'], e['type']
    if k == 'beam': add(fx, air(1.6, .5, 200, 1600), t0 - .1, .8); add(fx, glass_tink(.6, 2940, 1.8), t0, .9)
    elif k == 'title': add(fx, air(2.2, .35, 400, 3000), t0, .6)
    elif k == 'tink': add(fx, glass_tink(e.get('v', .6)), t0, .7, rng.uniform(-.3, .3))
    elif k == 'move': add(fx, air(e['d'] + .4, .45, 250, 2000), t0 - .1, .9, .2)
    elif k == 'step': add(fx, step_tick(e.get('v', .6)), t0, .55, -.1)
    elif k == 'clash': add(fx, clash(e.get('v', 1)), t0, .75, rng.uniform(-.2, .2))
    elif k == 'creak': add(fx, lead_creak(1.3, .5), t0, .6)
    elif k == 'crack': add(fx, glass_crack(1.0), t0 - .005, 1.35)
    elif k == 'grind': add(fx, grind(e['d'], .5), t0, .7, .25); add(fx, lead_creak(e['d'], .45), t0 + .1, .6)
    elif k == 'ignite': add(fx, ignite(.9), t0, .7, .3)
    elif k == 'slide': add(fx, grind(e['d'], .35), t0, .55, -.2); add(fx, lead_creak(e['d'], .35), t0, .5)
    elif k in ('weld', 'bell'): add(fx, weld(1), t0, .6, rng.uniform(-.2, .2))
    elif k == 'rise': add(fx, earth(e['d']), t0, .5, rng.uniform(-.4, .4)); add(fx, lead_creak(e['d'], .3), t0, .4)
    elif k == 'sink': add(fx, earth(e['d'], 400, .6), t0, .55, 0)
    elif k == 'dusk': add(fx, air(2.5, .25, 150, 900), t0, .6)
    elif k == 'dawnwink': add(fx, air(1.4, .25, 300, 2400), t0 + .1, .5)
    elif k == 'vo':
        p = os.path.join(HERE, 'out', 'vo', e['id'].lower() + '.wav')
        if os.path.exists(p):
            a, sr = sf.read(p, dtype='float32')
            if a.ndim > 1: a = a.mean(1)
            if sr != SR: a = soxr.resample(a, sr, SR)
            add(vo, a.astype(np.float64), t0, 1.0, 0)

# ---------- ambience: a large stone hall ----------
tt = t_(DUR)[:N]
room = (lp(brown(DUR), 380) * .06 + bp(noise(DUR), 400, 1600) * .004)[:N]
room = room * np.clip(.35 + .65 * np.clip((tt - .3) / 1.5, 0, 1), 0, 1)
room[int(T(31.8) * SR):int(T(33.6) * SR)] *= .45                                 # hush after the crack
amb[:len(room), 0] += room; amb[:len(room), 1] += np.roll(room, 311)
for at, g in [(7.8, .35), (13.4, .25), (36.4, .18)]:                               # far pigeons in the vault
    add(amb, verb(np.stack([wings(.8)] * 2, 1), HALL, .6)[:, 0], T(at), g, rng.uniform(-.7, .7))
t_e = T(33.0); add(amb, crackle_bed(DUR - t_e, .5), t_e, .5, .35)               # the glow, once lit

fx = verb(fx, HALL, .38)
vo[:, 0] = compress(vo[:, 0], .2, 3.0); vo[:, 1] = compress(vo[:, 1], .2, 3.0)
vo = verb(vo, ROOM, .12)

# ---------- score: the demo's note lists on the demo clock, mapped to film time ----------
S.seed(7); B = .75; E8 = .375
def warp_ev(events):
    out = []
    for e in events:
        if isinstance(e, dict):
            e = dict(e); t1 = T(e['t'] + e['dur']); e['t'] = T(e['t']); e['dur'] = max(.05, t1 - e['t']); out.append(e)
        else:
            e = list(e); t1 = T(e[0] + e[3]); e[0] = T(e[0]); e[3] = max(.05, t1 - e[0]); out.append(tuple(e))
    return out
def fit(x):
    return x[:N] if len(x) >= N else np.vstack([x, np.zeros((N - len(x), 2), np.float32)])
def stem(events, size=.82, mix=.3, damp=.5):
    return S.room(fit(S.render(warp_ev(events), dur=DUR + 2, master=False)), size=size, mix=mix, damp=damp).astype(np.float32)
def zero(x, a, b=None, fade=.015):
    a = T(a); b = DUR if b is None else T(b)
    i, j, f = int(a * SR), int(b * SR), int(fade * SR)
    if f and i - f > 0: x[i - f:i] *= np.linspace(1, 0, f)[:, None]
    x[i:j] = 0
def ramp(x, a, b, g0, g1):
    i, j = int(T(a) * SR), min(N, int(T(b) * SR))
    if j > i: x[i:j] *= np.linspace(g0, g1, j - i)[:, None]

# ------------------------------------------------------------------ drone (organ pedal + soft organ)
drone = []
drone += [(.5, 'organ_pedal', 'D2', 15.3, .42, 0, .55, ), ]
drone += [dict(t=.5, inst='organ_soft', pitch='D3', dur=15.2, vel=.35, pan=-.2, attack=2.5), dict(t=.5, inst='organ_soft', pitch='A3', dur=15.2, vel=.3, pan=.2, attack=3.0)]
# dawn pad Dm -> G
drone += [dict(t=9.6, inst='organ_soft', pitch=p, dur=3.0, vel=.3, pan=0, attack=.6) for p in ('F3', 'D4')]
drone += [dict(t=12.6, inst='organ_soft', pitch=p, dur=3.0, vel=.3, pan=0, attack=.6) for p in ('G3', 'B3', 'D4')]
# noon chords F C G Dm (2 beats each)
for k, ch in enumerate([('F3', 'A3', 'C4'), ('E3', 'G3', 'C4'), ('D3', 'G3', 'B3'), ('D3', 'F3', 'A3')]):
    for p in ch: drone.append(dict(t=17.2 + k * 1.5, inst='organ_soft', pitch=p, dur=1.55, vel=.32, pan=0, attack=.15))
drone.append(dict(t=17.2, inst='organ_pedal', pitch='F2', dur=3.0, vel=.35, pan=0)); drone.append(dict(t=20.2, inst='organ_pedal', pitch='G2', dur=2.4, vel=.35, pan=0))
# ember chords (tender, free)
for t0, d, ch in [(33.8, 2.6, ('D3', 'A3', 'E4', 'F4')), (36.4, 2.4, ('Bb2', 'F3', 'D4', 'A4')), (38.8, 1.8, ('C3', 'F3', 'A3', 'C4')),
                  (40.6, 2.2, ('G2', 'D3', 'Bb3', 'D4')), (42.8, 1.8, ('A2', 'E3', 'A3', 'D4'))]:
    for p in ch: drone.append(dict(t=t0, inst='organ_soft', pitch=p, dur=d + .3, vel=.3, pan=0, attack=.9))
# nocturne drone + open fifth arrival
drone += [dict(t=47.2, inst='organ_soft', pitch='D3', dur=8.6, vel=.3, pan=-.15, attack=1.8), dict(t=47.8, inst='organ_soft', pitch='A3', dur=8.0, vel=.26, pan=.15, attack=1.8)]
drone += [dict(t=52.9, inst='organ_pedal', pitch='D2', dur=3.3, vel=.3, pan=0, attack=.8), dict(t=52.9, inst='organ_soft', pitch='A4', dur=3.2, vel=.22, pan=0, attack=.8)]
DRONE = stem(drone, .85, .32)
ramp(DRONE, .5, 2.5, 0, 1)

# ------------------------------------------------------------------ melody (recorder chant)
mel = []
chantA = [(0, 'D5', .7), (.7, 'F5', .45), (1.15, 'G5', .45), (1.6, 'A5', .9), (2.5, 'C6', .5), (3.0, 'B5', .4), (3.4, 'A5', .5), (3.9, 'G5', .4), (4.3, 'A5', 1.2)]
for dt, p, d in chantA: mel.append(dict(t=4.7 + dt, inst='recorder', pitch=p, dur=d, vel=.5, pan=.1, attack=.04))
for dt, p, d in [(0, 'A5', .38), (.375, 'B5', .38), (.75, 'C6', .7), (1.5, 'A5', .9)]: mel.append(dict(t=13.95 + dt, inst='recorder', pitch=p, dur=d, vel=.4, pan=.1, attack=.04))
for dt, p, d in [(0, 'D6', .35), (.375, 'E6', .35), (.75, 'D6', .5)]: mel.append(dict(t=17.2 + dt, inst='recorder', pitch=p, dur=d, vel=.45, pan=.1, attack=.03))
for dt, p, d in [(0, 'C6', .36), (.375, 'D6', .36), (.75, 'E6', .36), (1.125, 'D6', .36)]: mel.append(dict(t=21.3 + dt, inst='recorder', pitch=p, dur=d, vel=.45, pan=.1, attack=.03))
# nocturne reprise (slower, softer), first half before the voice, arrival on the end card
for dt, p, d in [(0, 'D5', .9), (.9, 'F5', .6), (1.5, 'G5', .6), (2.1, 'A5', 1.4)]: mel.append(dict(t=47.4 + dt, inst='recorder', pitch=p, dur=d, vel=.36, pan=.1, attack=.08))
for dt, p, d in [(0, 'G5', .5), (.5, 'E5', .5), (1.0, 'D5', 2.2)]: mel.append(dict(t=52.4 + dt, inst='recorder', pitch=p, dur=d, vel=.34, pan=.1, attack=.08))
MEL = stem(mel, .82, .3)

# ------------------------------------------------------------------ harp + chimes (+ welds)
hc = []
arpDm = ['D3', 'A3', 'D4', 'F4', 'A4', 'F4', 'D4', 'A3']; arpG = ['G2', 'D3', 'G3', 'B3', 'D4', 'B3', 'G3', 'D3']
for bar, arp in [(9.6, arpDm), (12.6, arpG)]:
    for k in range(8): hc.append(dict(t=bar + k * E8, inst='harp', pitch=arp[k], dur=1.2, vel=.42 + (.08 if k == 0 else 0), pan=-.3))
hc += [dict(t=9.6, inst='hand_chimes', pitch='D5', dur=3, vel=.35, pan=.3), dict(t=9.6, inst='hand_chimes', pitch='A5', dur=3, vel=.3, pan=.35),
       dict(t=12.6, inst='hand_chimes', pitch='G5', dur=3, vel=.35, pan=.3), dict(t=12.6, inst='hand_chimes', pitch='D6', dur=3, vel=.28, pan=.35),
       dict(t=11.1, inst='hand_chimes', pitch='D6', dur=2.5, vel=.55, pan=.2)]
noon = [['F3', 'C4', 'F4', 'A4'], ['C3', 'G3', 'C4', 'E4'], ['G2', 'D3', 'G3', 'B3'], ['D3', 'A3', 'D4', 'F4']]
for k in range(15):
    t0 = 17.2 + k * E8
    if t0 >= 22.6: break
    ch = noon[min(3, int((t0 - 17.2) / 1.5))]; hc.append(dict(t=t0, inst='harp', pitch=ch[k % 4], dur=1.0, vel=.45 if k % 2 == 0 else .36, pan=-.3))
hc += [dict(t=17.2, inst='tubular_bells', pitch='D5', dur=4, vel=.45, pan=.2), dict(t=17.2, inst='hand_chimes', pitch='F5', dur=3, vel=.32, pan=.35),
       dict(t=20.2, inst='hand_chimes', pitch='G5', dur=2.5, vel=.3, pan=.35), dict(t=20.2, inst='glockenspiel', pitch='D6', dur=1.5, vel=.25, pan=.4)]
# ember: sparse chimes, harp harmonics (high soft notes)
hc += [dict(t=35.2, inst='hand_chimes', pitch='A5', dur=3, vel=.28, pan=.3), dict(t=37.8, inst='hand_chimes', pitch='F5', dur=3, vel=.26, pan=-.2),
       dict(t=40.2, inst='hand_chimes', pitch='D6', dur=3, vel=.26, pan=.3), dict(t=34.5, inst='harp', pitch='D6', dur=2, vel=.22, pan=-.3),
       dict(t=39.5, inst='harp', pitch='A5', dur=2, vel=.22, pan=-.3)]
WELDS = [41.75, 42.5, 43.25, 44.0]
for t0, p, q in zip(WELDS, ['D5', 'E5', 'F5', 'G5'], ['D6', 'E6', 'F6', 'G6']):
    hc += [dict(t=t0, inst='glass', pitch=p, dur=1.2, vel=.5, pan=.15), dict(t=t0, inst='hand_chimes', pitch=q, dur=1.2, vel=.32, pan=-.15)]
# nocturne harp harmonics + end-card arrival
hc += [dict(t=48.2, inst='harp', pitch='A5', dur=2, vel=.2, pan=-.3), dict(t=52.9, inst='harp', pitch='D5', dur=3, vel=.28, pan=-.3), dict(t=52.9, inst='harp', pitch='A5', dur=3, vel=.24, pan=.3)]
HC = stem(hc, .82, .3)

# ------------------------------------------------------------------ battle (organ full + pedal + timpani)
bt = []
for k, (r, ped) in enumerate([('D3', 'D2'), ('C3', 'C2'), ('Bb2', 'Bb1'), ('C3', 'C2')] * 3):
    t0 = 22.6 + k * 1.5
    if t0 >= 31.8: break
    bt.append(dict(t=t0, inst='organ_pedal', pitch=ped, dur=1.55, vel=.5, pan=0))
    for j in range(4):
        tt = t0 + j * E8
        if tt < 31.8: bt.append(dict(t=tt, inst='organ', pitch=r, dur=.3, vel=.5 + (.1 if j == 0 else 0), pan=-.1))
for tc, p in [(24.75, 'D3'), (26.25, 'A2'), (27.75, 'D3'), (29.25, 'A2')]:
    bt.append(dict(t=tc, inst='timpani', pitch=p, dur=2, vel=.9, pan=0))
    for q in ('D4', 'F4', 'A4'): bt.append(dict(t=tc, inst='organ', pitch=q, dur=.55, vel=.45, pan=.1))
tt, rate = 30.0, 7.0
while tt < 31.75:
    u = (tt - 30.0) / 1.8
    bt.append(dict(t=tt, inst='timpani', pitch='D3', dur=.5, vel=.3 + .65 * u, pan=0)); rate = 7 + 15 * u; tt += 1 / rate
BT = stem(bt, .8, .26)
ramp(BT, 22.6, 23.4, 0, 1)

# ------------------------------------------------------------------ bell + glass (the 'light')
gl = [dict(t=.5, inst='glass', pitch='D6', dur=3, vel=.45, pan=0), dict(t=5.4, inst='glass', pitch='D6', dur=2.5, vel=.4, pan=-.2),
      dict(t=5.45, inst='glass', pitch='A5', dur=2.5, vel=.35, pan=.2), dict(t=5.4, inst='hand_chimes', pitch='D6', dur=3, vel=.3, pan=.3),
      dict(t=5.5, inst='hand_chimes', pitch='A6', dur=3, vel=.24, pan=-.3)]
for k, p in enumerate(['D5', 'E5', 'F5', 'G5', 'A5', 'B5', 'C6', 'D6']): gl.append(dict(t=15.6 + k * .2, inst='glass', pitch=p, dur=1.4, vel=.32 + k * .02, pan=-.4 + k * .1))
gl.append(dict(t=55.2, inst='glass', pitch='D6', dur=2.5, vel=.42, pan=0))
GL = stem(gl, .85, .32)
bell = fit(S.render(warp_ev([dict(t=44.6, inst='tubular_bells', pitch='D4', dur=9, vel=.8, pan=0, release=6)]), dur=DUR + 2, master=False))
bell = S.room(bell, size=.96, mix=.55, damp=.35).astype(np.float32)
BG = GL + bell

# ------------------------------------------------------------------ hard windows
stems = {'drone': DRONE, 'melody': MEL, 'harp_chimes': HC, 'battle': BT, 'bell_glass': BG}
for k, x in stems.items(): zero(x, 0, .5, fade=0)
zero(BT, 31.8)                          # battle ends dead at the blow, reverb included
for k, x in stems.items(): zero(x, 31.8, 33.8)   # true silence for the crack
for k in ('drone', 'melody', 'harp_chimes', 'battle'): zero(stems[k], 44.6, 47.2, fade=.04)   # only the bell
GL_part = BG - bell; zero(GL_part, 44.6, 47.2); stems['bell_glass'] = GL_part + bell * (np.arange(N) >= int(T(44.6) * SR))[:, None]
zero(stems['bell_glass'], 0, .5, fade=0); zero(stems['bell_glass'], 31.8, 33.8)
for x in stems.values(): ramp(x, 55.6, 56.5, 1, 0)
gains = {'drone': .9, 'melody': 1.0, 'harp_chimes': .95, 'battle': 1.0, 'bell_glass': 1.0}
mus = sum(stems[k] * gains[k] for k in stems).astype(np.float64)

# ---------- duck the score under the narration ----------
env = smooth(np.abs(vo).max(1), .25 * SR)
duck = smooth(1 - .72 * np.clip(env / .04, 0, 1), .12 * SR)
mus *= duck[:, None]

mix = mus * 1.0 + fx * .9 + amb * 1.0 + vo * 1.7
mix[:int(.45 * SR)] *= 0
mix = np.stack([limit(mix[:, 0], .95), limit(mix[:, 1], .95)], 1)
os.makedirs(os.path.join(HERE, 'out'), exist_ok=True)
sf.write(os.path.join(HERE, 'out', 'mix.wav'), mix.astype(np.float32), SR)
cr = S.credits(['recorder', 'organ', 'organ_soft', 'organ_pedal', 'harp', 'hand_chimes', 'tubular_bells', 'timpani', 'glass', 'glockenspiel'])
open(os.path.join(HERE, 'out', 'music-credits.txt'), 'w', encoding='utf8').write('\n'.join(cr) if isinstance(cr, list) else str(cr))
print('mix', mix.shape, 'peak', round(float(np.abs(mix).max()), 3))
