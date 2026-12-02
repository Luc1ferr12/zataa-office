"""Lawang Sewu (Archive Light Table) · light-table foley + small chamber score + voice -> out/mix.wav
(run from the library root with $LIB/.venv python; film.mjs build does it). Everything is placed from events.json (the page's EV).

  beds       the light table's ballast hum (100 Hz and harmonics) with starter clicks; it sinks while the table is dimmed
             (1942-1945) and inside the two photographs, where a little street air takes its place.
  foley      the loupe on glass (clack + high ring) on every landing, a softer one on every lift, paper sweeps on the glides,
             a push riser into the lens, a tick for every doorway ring, a pen stroke for the struck 1000, soft clicks on the index.
  score      felt piano (Salamander, CC BY 3.0), strings (VSCO 2 CE, CC0), glass and bowed vibraphone (VCSL, CC0); B minor,
             the low strings take over while the light is down, a silence before the five, the end resolves to D major.
  narration  out/vo/l1.wav ... (ElevenLabs Naya / any engine), compressed; music ~11 dB under it and ducked while it speaks.
"""
import json, os, sys
import numpy as np, soundfile as sf, soxr
LIB = os.environ.get('LIB') or os.getcwd()
sys.path.insert(0, LIB)
from core.audio import sampler as S
from core.audio.sfx import SR, add, noise, bp, lp, hp, env_exp, t_, norm, compress, limit, clack, whoosh, brown

HERE = os.path.dirname(os.path.abspath(__file__))
D = json.load(open(os.path.join(HERE, 'events.json'), encoding='utf8'))
EV = D['ev']; DUR = float(D['dur'])
N = int((DUR + 0.5) * SR); tt = np.arange(N) / SR
S.seed(19); rng = np.random.default_rng(1945)
ev = lambda typ: [e for e in EV if e['type'] == typ]
first = lambda typ, d=None: next((e['t'] for e in EV if e['type'] == typ), d)
VO = {e['id']: e['t'] for e in ev('vo')}
VD = {e['id']: e.get('d', 4) for e in ev('vo')}
L = lambda i: VO.get(f'L{i}', 0)
LE = lambda i: L(i) + VD.get(f'L{i}', 4)
seg = lambda x, a, c: np.clip((x - a) / (c - a), 0, 1)
st = lambda: np.zeros((N, 2), np.float32)
music, foley, beds, voice = st(), st(), st(), st()

# ---------------- score ----------------
SC = []
def P(t, pitch, dur, vel, pan=0.0, inst='piano', gain=1.0): SC.append((t, inst, pitch, dur, vel, pan, gain))
def H(t, inst, pitch, dur, vel, pan=0.0, attack=0.8, release=0.6): SC.append(dict(t=t, inst=inst, pitch=pitch, dur=dur, vel=vel, pan=pan, attack=attack, release=release))
CH = {'Bm': ['B3', 'D4', 'F#4', 'B4'], 'G': ['G3', 'B3', 'D4', 'G4'], 'D': ['A3', 'D4', 'F#4', 'A4'], 'A': ['A3', 'C#4', 'E4', 'A4'], 'Em': ['G3', 'B3', 'E4', 'G4']}
ORD = [0, 2, 1, 3, 2, 1, 0, 2]
BEAT = 60 / 84
def arp(t0, t1, chords, vel=.32, pan=-.1):
    i, t = 0, t0
    while t < t1 - 0.05:
        ch = chords[int((t - t0) / (8 * BEAT * 0.5)) % len(chords)]
        P(t, CH[ch][ORD[i % 8]], BEAT * 0.8, vel * (1.08 if i % 4 == 0 else 0.92), pan + 0.1 * ((i % 2) * 2 - 1)); t += BEAT * 0.5; i += 1

tl = first('light', 0.6)
P(tl, 'D5', 2.5, .40, .1)                                             # the first note, with the light
arp(L(1) + 0.6, L(2), ['Bm', 'G'], .28)
# L2: inside the main print — strings open under the record
for d in ev('push'):
    if d['id'] == 'A':
        for pitch, inst, pan, v in [('D3', 'cellos', -.3, .30), ('A3', 'violas', -.1, .28), ('F#4', 'violins', .3, .24)]:
            H(d['t'], inst, pitch, LE(2) - d['t'] + 0.4, v, pan, 1.4, 0.8)
        P(d['t'] + d['d'], 'B5', 2.5, .42, .25, 'glass', .7)
arp(L(2) + 1.2, LE(2), ['D', 'A'], .24, .1)
# L3: 1904 -> 1907, the arpeggio climbs with the count
arp(L(3), LE(3) + 0.4, ['G', 'D', 'Em', 'A'], .28)
for r in ev('reading'):
    if r['id'] == '1907': P(r['t'], 'A5', 2.0, .45, .2, 'glass', .7); P(r['t'], 'D4', 1.5, .36); P(r['t'], 'F#4', 1.5, .3)
# L4: the count — piano eighths on an A pedal, glass when 928 lands
t = L(4) + 0.3; i = 0
while t < LE(4):
    P(t, ['A3', 'E4', 'A4', 'C#5', 'E4', 'A4', 'C#5', 'E5'][i % 8], BEAT * 0.6, .26 + .008 * min(i, 16), .2 * (i % 2 * 2 - 1)); t += BEAT * 0.5; i += 1
for r in ev('reading'):
    if r['id'] == '928': P(r['t'], 'E6', 2.2, .48, -.2, 'glass', .75); P(r['t'], 'A3', 1.6, .4)
# L5-L6: the light goes down — low strings and a few low piano notes; a hush before the five
td, tu = first('dim', LE(4)), first('undim', LE(6))
H(td, 'contrabass', 'B1', tu - td + 0.6, .36, 0.0, 1.6, 1.0); H(td, 'cellos', 'F#2', tu - td + 0.6, .30, -.3, 2.0, 1.0)
H(L(5) + 1.0, 'violas', 'D3', LE(5) - L(5), .22, .3, 2.5, 1.0)
for k, (o, n) in enumerate([(0.0, 'B2'), (2.1, 'D3'), (4.4, 'C#3'), (6.6, 'B2')]): P(L(5) + o, n, 2.6, .30, -.15)
P(L(5) + 0.4, 'F#5', 2.5, .34, .25, 'vibraphone_bowed', .6)
H(L(6), 'cellos', 'B2', LE(6) - L(6), .30, -.25, 1.2, 0.6)
P(L(6) + 0.2, 'B1', 3.0, .5, 0, 'timpani', .35)
for r in ev('reading'):
    if r['id'] == 'five': P(r['t'], 'B1', 3.0, .55); P(r['t'], 'F#2', 3.0, .45); P(r['t'], 'D6', 2.5, .5, .3, 'glass', .75); P(r['t'], 'B2', 2.5, .5, 0, 'timpani', .45)
# L7: the light returns, into the slide — D major opens
tp = next((e['t'] for e in ev('enter') if e['id'] == 'E'), L(7) + 2)
for pitch, inst, pan, v in [('D3', 'cellos', -.35, .40), ('A3', 'violas', -.15, .36), ('F#4', 'violins', .25, .34), ('A4', 'violins', .4, .30), ('D2', 'contrabass', 0, .36)]:
    H(tu + 0.4, inst, pitch, LE(7) - tu, v, pan, 1.2, 1.2)
for p in ['D3', 'A3', 'D4', 'F#4', 'A4']: P(tp, p, 3.0, .44, 0)
P(tp, 'D6', 3.0, .45, .2, 'glass', .7); P(tp, 'A5', 4.0, .32, -.2, 'vibraphone_bowed', .6)
for i, n in enumerate(['A4', 'F#4', 'D4', 'E4', 'F#4']): P(tp + 2.6 + i * BEAT, n, BEAT * 1.6, .28 - .015 * i, .15)
# L8 + end: the theme slow, resolving on D
ti, te = first('index', L(8)), first('end', LE(8))
for i, n in enumerate(['F#4', 'A4', 'D5', 'C#5', 'A4', 'B4', 'A4']): P(ti + i * BEAT, n, BEAT * 1.8, .32, .15 * (i % 2 * 2 - 1))
for p in ['D3', 'A3', 'D4', 'F#4', 'A4', 'D5']: P(te, p, 4.0, .42, 0)
for pitch, inst, pan, v in [('D3', 'cellos', -.3, .34), ('A3', 'violas', -.1, .30), ('F#4', 'violins', .25, .28), ('D5', 'violins', .1, .24)]:
    H(te, inst, pitch, DUR - te + 0.3, v, pan, 0.4, 1.2)
P(te, 'A5', 3.5, .42, -.2, 'vibraphone_bowed', .65)

mus = S.render([e for e in SC if (e[0] if isinstance(e, tuple) else e['t']) < DUR], dur=DUR + 0.5, master=False)
mus = mus[:N] if len(mus) >= N else np.pad(mus, ((0, N - len(mus)), (0, 0)))
mus = S.room(mus, size=.5, mix=.22)
gate = np.ones(N)
for h in ev('hush'): gate *= 1 - seg(tt, h['t'], h['t'] + 0.12) * (1 - seg(tt, h['t'] + h['d'] - 0.01, h['t'] + h['d']))
music += (mus * gate[:, None]).astype(np.float32)

# ---------------- foley ----------------
def glass_tap(v=1.0, pitch=1.0):
    d = .5; x = clack(1.6 * pitch, v); x = np.pad(x, (0, int(d * SR) - len(x)))
    rg = sum(a * np.sin(2 * np.pi * f * pitch * t_(d)) * env_exp(d, tau) for f, a, tau in [(3150, .25, .09), (5230, .15, .05), (1870, .12, .12)])
    return norm(x * .8 + rg * .5) * v
def paper(d=.45, v=1.0): return norm(bp(noise(d), 1800, 7000) * np.sin(np.pi * np.linspace(0, 1, int(round(d * SR)))) ** 1.5) * v
def tick(v=1.0):
    d = .05; return norm(bp(noise(d), 2500, 9000) * env_exp(d, .003) + np.sin(2 * np.pi * 2200 * t_(d)) * env_exp(d, .006) * .4) * v
def starter(v=1.0):
    d = .07; return norm(hp(noise(d), 800) * env_exp(d, .006) + np.sin(2 * np.pi * 900 * t_(d)) * env_exp(d, .01) * .5) * v
def pen(d=.3, v=1.0): return norm(bp(noise(d), 2500, 6500) * (1 + .5 * np.sin(2 * np.pi * 37 * t_(d))) * np.sin(np.pi * np.linspace(0, 1, int(round(d * SR)))) ** .6) * v
def thunk(v=1.0):                                    # the ballast relay when the light drops / returns
    d = .25; return norm(lp(noise(d), 400) * env_exp(d, .03) + np.sin(2 * np.pi * 70 * t_(d)) * env_exp(d, .05)) * v

for i, e in enumerate(ev('starter')): add(foley, starter([.5, .35, .3, .4, .3][i % 5]), e['t'], .5, .35)
for e in ev('drop'): add(foley, glass_tap(1.0), e['t'], .6, .1)
for e in ev('lift'): add(foley, glass_tap(.5, 1.2), e['t'], .25, .1); add(foley, whoosh(.4, .6), e['t'], .22, -.2)
for e in ev('glide'): add(foley, paper(.9, .8), e['t'] + 0.1, .22, -.3 + .6 * rng.random())
for e in ev('push'):
    d = e['d']; ns = noise(d); ramp = np.linspace(0, 1, len(ns))
    add(foley, (norm((bp(ns, 400, 2400) * .6 + hp(ns, 2400) * .4) * ramp ** 2.2) * .8).astype(np.float32), e['t'], .45, 0)
    add(foley, whoosh(d, .7), e['t'], .3, 0)
for e in ev('rise'): add(foley, whoosh(.9, .5), e['t'], .25, .1)
for e in ev('tick'): add(foley, tick(.8), e['t'], .26, -.4 + .8 * rng.random())
for e in ev('strike'): add(foley, pen(.32, 1.0), e['t'], .38, -.2)
for e in ev('mark'): add(foley, pen(.22, .6), e['t'], .2, .3)
for e in ev('reading'): add(foley, glass_tap(.6, 1.4), e['t'], .25, .25)
for e in ev('dim') + ev('undim'): add(foley, thunk(.9), e['t'], .4, 0)
for e in ev('row'): add(foley, tick(.6), e['t'], .2, .3)
for e in ev('pull'): add(foley, paper(1.4, .8), e['t'], .25, 0)

# ---------------- beds ----------------
hum = sum(a * np.sin(2 * np.pi * f * tt + p) for f, a, p in [(100, .5, 0), (200, .35, 1), (300, .2, 2), (400, .12, 3), (1200, .03, 0)])
hum = hum * (1 + .1 * np.sin(2 * np.pi * .7 * tt)) + bp(noise(DUR + .5)[:N], 3000, 8000) * .05
lvl = seg(tt, tl - 0.25, tl) * (1 - 0.6 * seg(tt, td, td + 0.9) + 0.6 * seg(tt, tu, tu + 0.9))
inside = np.zeros(N)
for e in ev('inside'):
    a, c = e['t0'], e['t0'] + e['d']
    inside = np.maximum(inside, seg(tt, a, a + 0.6) * (1 - seg(tt, c - 0.6, c)))
h = hum * lvl * (1 - .85 * inside)
beds[:, 0] += (h * .05).astype(np.float32); beds[:, 1] += (h * .05).astype(np.float32)
air = lp(brown(DUR + .5)[:N], 600) * (0.6 + 0.4 * np.sin(2 * np.pi * 0.21 * tt + 1) ** 2)
air = norm(air) * inside
beds[:, 0] += (air * .14).astype(np.float32); beds[:, 1] += (np.roll(air, 900) * .14).astype(np.float32)

# ---------------- voice ----------------
for e in ev('vo'):
    p = os.path.join(HERE, 'out', 'vo', e['id'].lower() + '.wav')
    if not os.path.exists(p): continue
    x, sr = sf.read(p, dtype='float32')
    if x.ndim > 1: x = x.mean(1)
    if sr != SR: x = soxr.resample(x, sr, SR)
    x = compress(x / max(1e-6, np.abs(x).max()) * .9, thr=.22, ratio=3.0)
    add(voice, hp(x, 70).astype(np.float32), e['t'], 1.0, 0)

# ---------------- mix ----------------
def rms(x): return float(np.sqrt(np.mean(x ** 2)) + 1e-12)
vo = voice.mean(1); env = np.convolve((np.abs(vo) > .02).astype(float), np.ones(int(.25 * SR)) / (.25 * SR), 'same'); env = np.clip(env * 3, 0, 1)
hasvo = np.abs(voice).max() > 1e-4
vr = rms(voice[np.abs(voice).max(1) > .01]) if hasvo else 0.1
music *= (vr / rms(music[np.abs(music).max(1) > .005])) * 10 ** (-11 / 20)
music *= (1 - 0.45 * env)[:, None].astype(np.float32)
foley *= (vr / max(rms(foley[np.abs(foley).max(1) > .01]), 1e-6)) * 10 ** (-9 / 20)
beds *= (vr / max(rms(beds[np.abs(beds).max(1) > .002]), 1e-6)) * 10 ** (-24 / 20)
from scipy.signal import butter, sosfilt
hpf = butter(4, 38, 'high', fs=SR, output='sos')
for x in (music, foley, beds): x[:] = sosfilt(hpf, x, axis=0)
mix = music + foley + beds + voice
mix *= np.clip((DUR - tt) / 1.2, 0, 1)[:, None]
pk0 = np.abs(mix).max(); ceil = min(pk0, rms(mix) * 10 ** (11.5 / 20))
mix = np.stack([limit(mix[:, 0], ceil), limit(mix[:, 1], ceil)], 1).astype(np.float32)
mix *= .89 / (np.abs(mix).max() + 1e-9)
os.makedirs(os.path.join(HERE, 'out'), exist_ok=True)
sf.write(os.path.join(HERE, 'out', 'mix.wav'), mix, SR)
cr = S.credits(sorted({e[1] if isinstance(e, tuple) else e['inst'] for e in SC}))
open(os.path.join(HERE, 'out', 'music-credits.txt'), 'w', encoding='utf8').write('\n'.join(cr) if isinstance(cr, list) else str(cr))
print('mix', mix.shape, 'peak', round(float(np.abs(mix).max()), 3))
