# Procedural audio for teasers 04/05/06: one shared music bed + per-teaser sound effects.
# Everything is synthesized here with numpy (no samples, no third-party music), so it is ours to use.
# Usage: python3 sound.py <04|05|06> out.wav [--music-only|--sfx-only]
import sys, wave
import numpy as np

SR = 48000
TOTAL = 12.1
N = int(TOTAL * SR)
rng = np.random.default_rng(7)

# Shared timeline (same constants as over6.py / render-05.py / render-06c.py)
T_TYPE0, T_TYPE1, T_SAVE = 1.0, 2.5, 2.9
T_KEY0, T_KEY1 = 2.55, 2.8
T_SHRINK0, T_SHRINK1 = 3.02, 3.37
T_HIT, T_END = 3.39, 9.39
BEAT = 0.5                      # 120 BPM: T_HIT and T_END both fall on downbeats, key press on the beat before


def t_arr(dur):
    return np.arange(int(dur * SR)) / SR


def place(buf, sig, at, gain=1.0, pan=0.0):
    i = int(round(at * SR))
    if i >= buf.shape[1]:
        return
    j = min(buf.shape[1], i + len(sig))
    s = sig[: j - i] * gain
    l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
    buf[0, i:j] += s * l * 1.414
    buf[1, i:j] += s * r * 1.414


def fft_filter(x, lo=None, hi=None, order=2):
    """Zero-phase band filter in the frequency domain (smooth Butterworth-like magnitude)."""
    n = len(x)
    X = np.fft.rfft(x, n * 2)
    f = np.fft.rfftfreq(n * 2, 1 / SR)
    g = np.ones_like(f)
    if lo:
        g *= 1 / np.sqrt(1 + (lo / np.maximum(f, 1e-3)) ** (2 * order))
    if hi:
        g *= 1 / np.sqrt(1 + (f / hi) ** (2 * order))
    return np.fft.irfft(X * g)[:n]


def env(dur, a=0.002, d=0.2, curve=1.0):
    t = t_arr(dur)
    e = np.minimum(1, t / max(a, 1e-4)) * np.exp(-np.maximum(0, t - a) / d * curve)
    return e


def note_hz(n):  # midi
    return 440.0 * 2 ** ((n - 69) / 12)


def saw(f, t, detune=0.0):
    ph = (f * (1 + detune)) * t
    return 2 * (ph - np.floor(ph + 0.5))


def reverb(x, secs=1.6, mix=0.25, seed=1):
    r = np.random.default_rng(seed)
    L = int(secs * SR)
    tt = np.arange(L) / SR
    ir = r.standard_normal(L) * np.exp(-tt / (secs / 6))
    ir = fft_filter(ir, lo=200, hi=7000)
    ir /= np.sqrt((ir ** 2).sum())
    n = len(x) + L
    y = np.fft.irfft(np.fft.rfft(x, n) * np.fft.rfft(ir, n), n)[: len(x)]
    return x * (1 - mix) + y * mix * 1.2


# ---------------- instruments ----------------
def kick(gain=1.0):
    t = t_arr(0.45)
    f = 48 + 110 * np.exp(-t / 0.035)
    ph = 2 * np.pi * np.cumsum(f) / SR
    s = np.sin(ph) * np.exp(-t / 0.18)
    click = fft_filter(rng.standard_normal(len(t)), lo=1500, hi=6000) * np.exp(-t / 0.004) * 0.3
    return (s + click) * gain


def snare():
    t = t_arr(0.3)
    nz = fft_filter(rng.standard_normal(len(t)), lo=1200, hi=9000) * np.exp(-t / 0.07)
    tone = np.sin(2 * np.pi * 190 * t) * np.exp(-t / 0.05)
    return nz * 0.6 + tone * 0.5


def clap():
    t = t_arr(0.35)
    nz = fft_filter(rng.standard_normal(len(t)), lo=900, hi=5000)
    e = np.zeros_like(t)
    for k, o in enumerate([0, 0.011, 0.022]):
        e += np.where(t >= o, np.exp(-(t - o) / (0.006 if k < 2 else 0.09)), 0)
    return nz * e * 0.7


def hat(open_=False):
    t = t_arr(0.25 if open_ else 0.06)
    nz = fft_filter(rng.standard_normal(len(t)), lo=7000, hi=16000)
    return nz * np.exp(-t / (0.08 if open_ else 0.018)) * 0.45


def crash(dur=2.5):
    t = t_arr(dur)
    nz = fft_filter(rng.standard_normal(len(t)), lo=3500, hi=15000)
    return nz * np.exp(-t / 0.7) * np.minimum(1, t / 0.003) * 0.5


def bass(n, dur):
    t = t_arr(dur)
    f = note_hz(n)
    s = 0.6 * np.sin(2 * np.pi * f * t) + 0.35 * fft_filter(saw(f, t), hi=900)
    e = np.minimum(1, t / 0.004) * np.exp(-t / 0.35) * np.minimum(1, (dur - t) / 0.01)
    return s * e


def keys_stab(notes, dur=0.35, bright=1.0):
    """Electric-piano-ish stab: decaying sine partials."""
    t = t_arr(dur)
    out = np.zeros_like(t)
    for n in notes:
        f = note_hz(n)
        for h, a, dd in [(1, 1, 0.5), (2, 0.35 * bright, 0.25), (3, 0.12 * bright, 0.12), (4, 0.08 * bright, 0.06)]:
            out += a * np.sin(2 * np.pi * f * h * t + 0.3 * h) * np.exp(-t / dd)
    out *= np.minimum(1, t / 0.003) * np.minimum(1, (dur - t) / 0.02)
    return out / max(1, len(notes))


def bell(n, dur=1.2, gain=1.0):
    t = t_arr(dur)
    f = note_hz(n)
    s = (np.sin(2 * np.pi * f * t) * np.exp(-t / 0.6)
         + 0.5 * np.sin(2 * np.pi * f * 2.76 * t) * np.exp(-t / 0.25)
         + 0.3 * np.sin(2 * np.pi * f * 5.4 * t) * np.exp(-t / 0.1))
    return s * np.minimum(1, t / 0.002) * gain


def pad(notes, dur, attack=0.6, release=0.8, cutoff=1800):
    t = t_arr(dur)
    out = np.zeros_like(t)
    for n in notes:
        f = note_hz(n)
        for dt in (-0.006, 0.0, 0.007):
            out += saw(f, t + rng.uniform(0, 1), dt)
    out = fft_filter(out, hi=cutoff, order=2)
    e = np.minimum(1, t / attack) * np.minimum(1, np.maximum(0, dur - t) / release)
    return out * e / (len(notes) * 3)


def whoosh(dur, f0, f1, gain=1.0, shape='up'):
    t = t_arr(dur)
    nz = rng.standard_normal(len(t))
    # time-varying band: process in chunks
    out = np.zeros_like(nz)
    hop = int(0.02 * SR)
    for i in range(0, len(t), hop):
        seg = nz[max(0, i - hop): i + 2 * hop]
        p = i / len(t)
        fc = f0 * (f1 / f0) ** p
        y = fft_filter(seg, lo=fc * 0.6, hi=fc * 1.6)
        k0 = i - max(0, i - hop)
        out[i: i + hop] = y[k0: k0 + min(hop, len(t) - i)]
    p = t / dur
    e = np.sin(np.pi * p) ** 1.5 if shape == 'swell' else (p ** 2 if shape == 'up' else (1 - p) ** 2)
    return out * e * gain


# ---------------- music bed ----------------
def music_groove():
    buf = np.zeros((2, N))
    # chords (midi): pre-hit C sus -> hit F | Dm | Bb C | sting F
    Csus = [60, 65, 67, 72]
    C = [60, 64, 67, 72]
    F = [65, 69, 72, 77]
    Dm = [62, 65, 69, 74]
    Bb = [58, 62, 65, 70]
    # intro pad, quiet, swelling under the build
    p = pad([48] + Csus, T_HIT + 0.2, attack=1.4, release=0.25, cutoff=1400)
    place(buf, p, 0.0, 0.45)
    # intro pulse: muted keys on each beat from 0.39, light hat on the offbeats
    b = T_HIT - BEAT * 6
    while b < T_HIT - 0.01:
        place(buf, keys_stab(Csus if b < T_SAVE - 0.1 else C, 0.22, 0.6), b, 0.27, -0.2)
        place(buf, hat(), b + BEAT / 2, 0.18, 0.3)
        b += BEAT
    # groove: 3 bars from T_HIT
    bars = [(F, 41), (Dm, 38), (Bb, 34)]
    for bi, (ch, root) in enumerate(bars):
        t0 = T_HIT + bi * 4 * BEAT
        for k in range(4):
            tb = t0 + k * BEAT
            chord, r = ch, root
            if bi == 2 and k >= 2:
                chord, r = C, 36
            place(buf, kick(), tb, 0.95)
            if k in (1, 3):
                place(buf, clap(), tb, 0.55, 0.1)
                place(buf, snare(), tb, 0.25)
            place(buf, hat(), tb + BEAT / 2, 0.32, 0.35)
            place(buf, hat(), tb + BEAT / 4, 0.12, -0.35)
            place(buf, hat(), tb + 3 * BEAT / 4, 0.12, -0.35)
            # offbeat house stabs
            place(buf, keys_stab(chord, 0.3), tb + BEAT / 2, 0.32, -0.15)
            # bass: root on beat, octave on offbeat
            place(buf, bass(r, BEAT * 0.48), tb, 0.55)
            place(buf, bass(r + 12, BEAT * 0.4), tb + BEAT / 2, 0.38)
        # sustained pad per bar
        place(buf, pad([root + 12] + ch, 4 * BEAT, attack=0.05, release=0.3, cutoff=2600), t0, 0.22)
    # light bell hook, bars 1-3 (F major pentatonic)
    hook = [(0, 77), (0.75, 79), (1.5, 81), (2.5, 84), (4, 81), (4.75, 79), (5.5, 77), (6.5, 74),
            (8, 77), (8.75, 79), (9.5, 81), (10.5, 79), (11, 76)]
    for bt, n in hook:
        place(buf, bell(n, 0.9), T_HIT + bt * BEAT, 0.10, 0.25)
    # end-card sting at T_END: F chord, kick, crash, long ring-out
    place(buf, kick(), T_END, 1.0)
    place(buf, crash(2.7), T_END, 0.35)
    place(buf, keys_stab([53] + F + [81], 2.6, 1.0) * np.exp(-t_arr(2.6) / 1.4), T_END, 0.7)
    place(buf, pad([41, 53] + F, TOTAL - T_END, attack=0.02, release=2.2, cutoff=2200), T_END, 0.3)
    place(buf, bass(29, 1.6) * np.exp(-t_arr(1.6) / 0.8), T_END, 0.6)
    for k, n in enumerate([77, 81, 84, 89]):
        place(buf, bell(n, 1.6), T_END + 0.06 * k, 0.09, -0.3 + 0.2 * k)
    # duck the bed while the editor shrinks, so the impact lands
    tt = np.arange(N) / SR
    duck = np.ones(N)
    m = (tt >= T_SHRINK0) & (tt < T_HIT)
    duck[m] = 1 - 0.7 * (tt[m] - T_SHRINK0) / (T_HIT - T_SHRINK0)
    buf *= duck
    buf = np.stack([reverb(buf[0], 1.4, 0.18, 2), reverb(buf[1], 1.4, 0.18, 3)])
    # fade at the very end
    fade = np.clip((TOTAL - tt) / 0.6, 0, 1)
    return buf * fade


# ---------------- sound effects ----------------
def keyclick(soft=False):
    t = t_arr(0.07)
    hi_ = fft_filter(rng.standard_normal(len(t)), lo=2500, hi=8000) * np.exp(-t / 0.006)
    lo_ = np.sin(2 * np.pi * rng.uniform(170, 230) * t) * np.exp(-t / 0.018)
    return (hi_ * (0.35 if soft else 0.5) + lo_ * 0.35)


def big_key_press():
    t = t_arr(0.35)
    thock = np.sin(2 * np.pi * (90 + 60 * np.exp(-t / 0.02)) * t) * np.exp(-t / 0.09)
    clack = fft_filter(rng.standard_normal(len(t)), lo=1500, hi=7000) * np.exp(-t / 0.012)
    return thock * 0.9 + clack * 0.6


def impact():
    t = t_arr(2.0)
    f = 35 + 80 * np.exp(-t / 0.12)
    sub = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.6)
    nz = fft_filter(rng.standard_normal(len(t)), lo=80, hi=4000) * np.exp(-t / 0.25)
    return np.tanh(1.6 * (sub + 0.5 * nz)) * 0.9


def stamp_bad():
    t = t_arr(0.6)
    thud = np.sin(2 * np.pi * (70 + 120 * np.exp(-t / 0.015)) * t) * np.exp(-t / 0.12)
    crunch = fft_filter(rng.standard_normal(len(t)), lo=400, hi=5000) * np.exp(-t / 0.06)
    buzz = np.sign(np.sin(2 * np.pi * 92 * t)) * np.exp(-t / 0.16) * 0.25    # low "wrong" buzz
    return np.tanh(2.2 * (thud + 0.6 * crunch + buzz)) * 0.7


def ding_good():
    out = np.zeros(int(1.5 * SR))
    for k, n in enumerate([84, 88, 91, 96]):        # C major arpeggio sparkle
        s = bell(n, 1.4)
        i = int(k * 0.055 * SR)
        out[i: i + len(s)] += s[: len(out) - i] * (0.6 if k < 3 else 0.45)
    return out * 0.6


def huh():
    """Confused agent: a wobbling 'hm?' that dips then rises."""
    t = t_arr(0.55)
    p = t / t[-1]
    f = 330 * (1 - 0.25 * np.sin(np.pi * np.minimum(1, p * 1.6))) * (1 + 0.45 * np.maximum(0, p - 0.55) ** 1.2)
    f *= 1 + 0.02 * np.sin(2 * np.pi * 9 * t)
    ph = 2 * np.pi * np.cumsum(f) / SR
    s = np.sin(ph) + 0.3 * np.sin(2 * ph) + 0.15 * np.sin(3 * ph)
    e = np.minimum(1, t / 0.02) * np.minimum(1, (t[-1] - t) / 0.08)
    return s * e * 0.45


def blip(n, dur=0.12, up=True):
    t = t_arr(dur)
    f = note_hz(n) * (1 + (0.5 if up else -0.3) * (t / dur))
    ph = 2 * np.pi * np.cumsum(f) / SR
    return (np.sin(ph) + 0.25 * np.sign(np.sin(ph))) * np.exp(-t / (dur / 3)) * 0.5


def notify():
    out = np.zeros(int(0.6 * SR))
    for k, n in enumerate([81, 88]):
        s = bell(n, 0.5) * 0.5
        i = int(k * 0.09 * SR)
        out[i: i + len(s)] += s[: len(out) - i]
    return out


def mouse_click():
    t = t_arr(0.03)
    return fft_filter(rng.standard_normal(len(t)), lo=2000, hi=9000) * np.exp(-t / 0.003) * 0.6 \
        + np.sin(2 * np.pi * 1200 * t) * np.exp(-t / 0.004) * 0.2


def tick_pop():
    t = t_arr(0.16)
    f = 500 + 900 * (t / 0.16)
    ph = 2 * np.pi * np.cumsum(f) / SR
    return np.sin(ph) * np.exp(-t / 0.045) * 0.55


def sticker():
    t = t_arr(0.12)
    f = 900 * np.exp(-t / 0.05) + 500
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.03) * 0.35 \
        + fft_filter(rng.standard_normal(len(t)), lo=3000, hi=9000) * np.exp(-t / 0.005) * 0.15


def sfx(which):
    buf = np.zeros((2, N))
    if which == '04':                                   # 'the contents of ' typed over 1.0-2.5
        n = 16
        for i in range(n):
            ti = T_TYPE0 + (i + 1) / n * (T_TYPE1 - T_TYPE0) - 0.01 + rng.uniform(-0.012, 0.012)
            place(buf, keyclick(), ti, rng.uniform(0.32, 0.45), rng.uniform(-0.2, 0.1))
    if which == '05':                                   # pinyin typing under the IME, five commits
        ti = T_TYPE0 - 0.25
        while ti < T_TYPE1:
            place(buf, keyclick(True), ti, rng.uniform(0.28, 0.38), rng.uniform(-0.2, 0.1))
            ti += rng.uniform(0.075, 0.11)
        for k in range(5):
            place(buf, keyclick(), T_TYPE0 + (k + 1) * 0.3 - 0.01, 0.45)   # space bar to commit each 字
    if which == '06':
        place(buf, notify(), 0.27, 0.22, 0.15)          # agent asks
        place(buf, whoosh(0.75, 1500, 3000, 0.04, 'swell'), 0.7, 1.0, -0.2)   # pointer glides
        place(buf, mouse_click(), 1.585, 0.9, -0.1)
        place(buf, mouse_click(), 1.675, 0.6, -0.1)
        place(buf, tick_pop(), 1.6, 0.8, -0.1)
    # shared: key slides up, gets pressed; editor shrinks; impact
    place(buf, whoosh(0.3, 900, 3500, 0.25, 'swell'), T_KEY0, 1.0)
    place(buf, big_key_press(), T_SAVE - 0.05, 0.95)
    place(buf, whoosh(T_HIT - T_SHRINK0 + 0.03, 400, 4500, 0.35, 'up'), T_SHRINK0, 1.0)
    place(buf, impact(), T_HIT, 1.0)
    place(buf, crash(2.2), T_HIT, 0.4)
    place(buf, sticker(), T_HIT + 0.27, 0.9, -0.3)      # 'auto-formatted' badge slaps on
    place(buf, kick(0.5), T_HIT + 0.27, 0.35, -0.3)
    place(buf, sticker(), T_HIT + 0.47, 0.8, 0.35)      # 'lossless' badge on the right
    place(buf, whoosh(0.18, 700, 2600, 0.3, 'swell'), 3.12 - 0.12, 1.0)   # VS flies in
    place(buf, kick(0.6), 3.12, 0.5)
    place(buf, big_key_press(), 3.12, 0.3)
    # stamps: bad one slams on the left, good one chimes on the right
    place(buf, stamp_bad(), T_HIT + 0.66, 0.85, -0.45)
    place(buf, ding_good(), T_HIT + 1.22, 0.8, 0.45)
    # yellow tags
    ntag = 0                                            # yellow reason tags removed
    for k in range(ntag):
        place(buf, sticker(), T_HIT + 1.72 + k * 0.45, 0.7, -0.4)
    if which == '06':
        place(buf, huh(), T_HIT + 0.9, 0.8, -0.5)       # "35 lines changed? What did you do?"
        for k, n in enumerate([76, 79, 83]):
            place(buf, blip(n, 0.1), T_HIT + 0.95 + k * 0.18, 0.32, -0.5)
        place(buf, blip(84, 0.09), T_HIT + 1.2, 0.3, 0.5)  # "1 line changed. Thanks!"
        place(buf, blip(91, 0.12), T_HIT + 1.28, 0.3, 0.5)
    # end card swoosh
    place(buf, whoosh(0.45, 600, 2500, 0.25, 'swell'), T_END - 0.3, 1.0)
    buf = np.stack([reverb(buf[0], 0.9, 0.12, 4), reverb(buf[1], 0.9, 0.12, 5)])
    return buf


def write_wav(path, buf):
    peak = np.abs(buf).max()
    buf = buf / max(peak, 1e-9) * 0.89
    pcm = (np.clip(buf.T, -1, 1) * 32767).astype('<i2')
    with wave.open(path, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(pcm.tobytes())



# ---------------- more music options ----------------
def square(f, t, duty=0.5):
    ph = (f * t) % 1.0
    return np.where(ph < duty, 1.0, -1.0)


def tri(f, t):
    ph = (f * t) % 1.0
    return 4 * np.abs(ph - 0.5) - 1


def chip_note(n, dur, duty=0.25, gain=1.0, vib=0.0):
    t = t_arr(dur)
    f = note_hz(n) * (1 + vib * np.sin(2 * np.pi * 6 * t) * np.minimum(1, t / 0.15))
    ph = np.cumsum(f) / SR
    s = np.where((ph % 1.0) < duty, 1.0, -1.0)
    e = np.minimum(1, t / 0.003) * np.clip(1 - t / dur * 0.35, 0, 1) * np.minimum(1, (dur - t) / 0.006)
    return s * e * gain


def chip_tri(n, dur):
    t = t_arr(dur)
    return tri(note_hz(n), t) * np.minimum(1, (dur - t) / 0.006) * np.minimum(1, t / 0.002)


def chip_noise(dur, decay, hi=True):
    t = t_arr(dur)
    # 8-bit style noise: sample-and-hold at a low rate
    step = 6 if hi else 40
    nz = np.repeat(rng.choice([-1.0, 1.0], len(t) // step + 1), step)[: len(t)]
    return nz * np.exp(-t / decay)


def music_chip():
    """B: 8-bit, 160 BPM. 4 bars from the hit, fanfare on the end card."""
    buf = np.zeros((2, N))
    bt = 60 / 160
    # build: rising C-major arpeggio, 16ths, getting louder
    seq = [60, 64, 67, 72]
    k = 0
    tt = 0.2
    while tt < T_HIT - 0.02:
        n = seq[k % 4] + (12 if tt > T_KEY0 else 0)
        g = 0.10 + 0.18 * tt / T_HIT
        place(buf, chip_note(n, bt / 4 * 0.9, 0.125, g), tt, 1.0, 0.2 * ((-1) ** k))
        k += 1
        tt += bt / 4
    for i in range(int((T_HIT - 0.2) / bt)):
        place(buf, chip_tri(36 if i % 2 == 0 else 43, bt * 0.45), T_HIT - (i + 1) * bt, 0.35)
    # groove
    prog = [(41, [65, 69, 72]), (38, [62, 65, 69]), (34, [58, 62, 65]), (36, [60, 64, 67])]
    melody = [77, 81, 84, 81, 79, 77, 79, 81, 74, 77, 81, 77, 76, 74, 76, 77,
              74, 77, 82, 77, 81, 77, 74, 77, 76, 79, 84, 79, 76, 79, 72, 76]
    for b, (root, ch) in enumerate(prog):
        t0 = T_HIT + b * 4 * bt
        for q in range(4):
            tb = t0 + q * bt
            place(buf, chip_tri(root, bt * 0.48), tb, 0.55)
            place(buf, chip_tri(root + 12, bt * 0.4), tb + bt / 2, 0.45)
            place(buf, chip_noise(0.12, 0.03, False) * np.exp(-t_arr(0.12) / 0.04), tb, 0.6 if q % 2 == 0 else 0.0)
            place(buf, chip_noise(0.16, 0.05, True), tb, 0.0 if q % 2 == 0 else 0.45)
            place(buf, chip_noise(0.04, 0.01, True), tb + bt / 2, 0.18)
            # arp on 16ths
            for s16 in range(4):
                place(buf, chip_note(ch[(q * 4 + s16) % 3] + 12, bt / 4 * 0.8, 0.125, 0.10), tb + s16 * bt / 4, 1.0, -0.35)
        for e in range(8):
            n = melody[b * 8 + e]
            place(buf, chip_note(n, bt / 2 * 0.92, 0.5, 0.22, 0.004), t0 + e * bt / 2, 1.0, 0.15)
    # fanfare: quick F major run then held chord
    for k, n in enumerate([65, 69, 72, 77]):
        place(buf, chip_note(n + 12, 0.07, 0.25, 0.25), T_END - 0.28 + k * 0.07, 1.0)
    held = TOTAL - T_END
    for n, d in [(77, 0.5), (81, 0.25), (84, 0.125)]:
        place(buf, chip_note(n, held, d, 0.17, 0.006) * np.exp(-t_arr(held) / 1.4), T_END, 1.0)
    place(buf, chip_tri(29, 1.6) * np.exp(-t_arr(1.6) / 0.7), T_END, 0.7)
    place(buf, chip_noise(1.2, 0.35, True), T_END, 0.35)
    buf = np.stack([fft_filter(buf[0], hi=5500, order=3), fft_filter(buf[1], hi=5500, order=3)])
    return finish(buf, rev=0.08)


def rhodes(notes, dur, gain=1.0):
    t = t_arr(dur)
    out = np.zeros_like(t)
    for n in notes:
        f = note_hz(n) * (1 + 0.0015 * np.sin(2 * np.pi * 0.7 * t))
        ph = 2 * np.pi * np.cumsum(f) / SR
        out += (np.sin(ph) * np.exp(-t / 1.6) + 0.25 * np.sin(2 * ph) * np.exp(-t / 0.4)
                + 0.08 * np.sin(7 * ph) * np.exp(-t / 0.05))
    trem = 1 + 0.12 * np.sin(2 * np.pi * 4.5 * t)
    out *= trem * np.minimum(1, t / 0.004) * np.minimum(1, (dur - t) / 0.15)
    return out / len(notes) * gain


def music_lofi():
    """C: lo-fi hip hop, 80 BPM, swung, warm keys and vinyl crackle."""
    buf = np.zeros((2, N))
    bt = 0.75
    sw = 0.06                                   # swing on offbeat 8ths
    # vinyl crackle the whole way
    cr = np.zeros(N)
    pops = rng.integers(0, N, 900)
    cr[pops] = rng.uniform(-1, 1, len(pops))
    cr = fft_filter(cr, lo=1500, hi=9000) * 2.5 + fft_filter(rng.standard_normal(N), lo=200, hi=4000) * 0.012
    buf += cr * 0.15
    # intro: Gm9 then C9sus chords, soft, no drums
    place(buf, rhodes([55, 58, 62, 65, 69], 1.6, 0.9), 0.2, 0.55, -0.1)
    place(buf, rhodes([48, 58, 62, 65, 67], 1.6, 0.9), T_HIT - 2 * bt - 0.05, 0.55, -0.1)
    place(buf, rhodes([60, 65, 67, 70], 0.9, 0.9), T_HIT - bt, 0.45, -0.1)
    # groove 2 bars: Fmaj9 | Dm9 (Bbmaj7 last 2 beats)
    bars = [(41, [57, 60, 64, 67]), (38, [57, 60, 64, 65])]
    for b, (root, ch) in enumerate(bars):
        t0 = T_HIT + b * 4 * bt
        place(buf, rhodes(ch, 2 * bt, 1.0), t0, 0.6, -0.1)
        ch2 = [58, 62, 65, 69] if b == 1 else ch
        place(buf, rhodes(ch2, 2 * bt, 1.0), t0 + 2 * bt + sw, 0.5, -0.1)
        for q in range(4):
            tb = t0 + q * bt
            if q in (0, 2):
                place(buf, fft_filter(kick(), hi=2500), tb, 0.9)
            if q == 2 and b == 0:
                place(buf, fft_filter(kick(), hi=2500), tb + bt / 2 + sw, 0.55)
            if q in (1, 3):
                place(buf, fft_filter(snare(), hi=5000), tb, 0.55, 0.05)
            place(buf, fft_filter(hat(), hi=9000), tb, 0.22, 0.3)
            place(buf, fft_filter(hat(), hi=9000), tb + bt / 2 + sw, 0.15, 0.3)
            r = root if not (b == 1 and q >= 2) else 34
            place(buf, bass(r, bt * 0.85), tb, 0.5 if q in (0, 2) else 0.0)
            if q in (1, 3):
                place(buf, bass(r + 7, bt * 0.35), tb + bt / 2 + sw, 0.3)
        # little melody on top
    for bt_, n in [(0.5, 81), (1.0, 79), (1.5, 77), (2.5, 76), (3, 77), (4.5, 74), (5, 77), (6, 81), (6.5, 79)]:
        place(buf, bell(n, 0.8) * 0.6, T_HIT + bt_ * bt, 0.10, 0.3)
    # end card: Fmaj9 rolled, long tail
    for k, n in enumerate([41, 53, 57, 60, 64, 67, 72]):
        place(buf, rhodes([n], TOTAL - T_END - k * 0.05, 1.0), T_END + k * 0.05, 0.22, -0.3 + 0.1 * k)
    place(buf, bass(29, 2.0) * np.exp(-t_arr(2.0) / 0.9), T_END, 0.5)
    buf = np.stack([fft_filter(buf[0], hi=6500), fft_filter(buf[1], hi=6500)])
    return finish(buf, rev=0.22)


def timpani(n, dur=1.2):
    t = t_arr(dur)
    f = note_hz(n) * (1 + 0.15 * np.exp(-t / 0.03))
    ph = 2 * np.pi * np.cumsum(f) / SR
    body = (np.sin(ph) + 0.4 * np.sin(1.5 * ph) + 0.2 * np.sin(1.98 * ph)) * np.exp(-t / 0.5)
    hitn = fft_filter(rng.standard_normal(len(t)), lo=100, hi=2000) * np.exp(-t / 0.02)
    return body * 0.7 + hitn * 0.3


def brass(notes, dur, gain=1.0, attack=0.04):
    t = t_arr(dur)
    out = np.zeros_like(t)
    for n in notes:
        for dt in (-0.004, 0.0, 0.005):
            out += saw(note_hz(n), t + rng.uniform(0, 1), dt)
    cutoff_env = 600 + 3000 * np.exp(-t / 0.35)
    out = fft_filter(out, hi=2600)
    e = np.minimum(1, t / attack) * np.exp(-t / 1.2) * np.minimum(1, (dur - t) / 0.3)
    return np.tanh(out * e / len(notes) * 0.8) * gain


def pluck(n, dur=0.3):
    t = t_arr(dur)
    f = note_hz(n)
    s = sum(a * np.sin(2 * np.pi * f * h * t) * np.exp(-t / d) for h, a, d in [(1, 1, 0.12), (2, 0.4, 0.05), (3, 0.2, 0.03)])
    return s * np.minimum(1, t / 0.002)


def music_cine():
    """D: cinematic. Clock ticks and a swelling drone, a big low hit, playful pizzicato, brass 'ta-da'."""
    buf = np.zeros((2, N))
    # clock ticks on the 120 grid, tick-tock alternating pitch
    tb, k = 0.39, 0
    while tb < T_HIT - 0.05:
        t = t_arr(0.05)
        f = 2600 if k % 2 == 0 else 2000
        tick = np.sin(2 * np.pi * f * t) * np.exp(-t / 0.006) + fft_filter(rng.standard_normal(len(t)), lo=3000) * np.exp(-t / 0.003) * 0.5
        place(buf, tick, tb, 0.22 + 0.12 * tb / T_HIT, 0.25 * ((-1) ** k))
        tb += 0.5; k += 1
    # low string drone swelling into the hit
    dr = pad([36, 43, 48], T_HIT + 0.05, attack=T_HIT * 0.9, release=0.05, cutoff=900)
    place(buf, dr, 0.0, 0.55)
    # timpani roll crescendo during the shrink
    tr = T_SAVE
    while tr < T_HIT - 0.02:
        place(buf, timpani(36, 0.3), tr, 0.15 + 0.5 * (tr - T_SAVE) / (T_HIT - T_SAVE))
        tr += 0.045
    # the hit: brass "braam" + timpani + sub
    place(buf, brass([29, 41, 48, 53], 2.4, 1.0, 0.01), T_HIT, 0.75)
    place(buf, timpani(29, 1.6), T_HIT, 0.9)
    place(buf, crash(2.5), T_HIT, 0.3)
    # playful pizzicato ostinato after the hit settles (from beat 2 of the 2nd bar), F major
    pat = [65, 72, 69, 72, 65, 72, 69, 74, 62, 69, 65, 69, 70, 74, 72, 67]
    start = T_HIT + 4 * BEAT
    for i in range(16):
        tt = start + i * BEAT / 2
        if tt >= T_END - 0.05:
            break
        place(buf, pluck(pat[i]), tt, 0.5, -0.25)
        place(buf, pluck(pat[i] - 24, 0.4), tt, 0.35 if i % 4 == 0 else 0.0, 0.1)
        if i % 4 == 0:
            place(buf, timpani(41 if (i // 4) % 2 == 0 else 36, 0.6), tt, 0.35)
        if i % 8 == 6:
            place(buf, bell(84 + (i // 8) * 2, 0.9), tt, 0.12, 0.4)
    # ta-da on the end card
    place(buf, brass([53, 57, 60], 0.18, 0.8, 0.008), T_END - 0.2, 0.6)
    place(buf, brass([53, 57, 60, 65, 69], TOTAL - T_END, 0.9, 0.01), T_END, 0.75)
    place(buf, timpani(29, 1.6), T_END, 0.8)
    place(buf, crash(2.7), T_END, 0.35)
    for k, n in enumerate([77, 81, 84, 89]):
        place(buf, bell(n, 1.6), T_END + 0.05 * k, 0.1, -0.3 + 0.2 * k)
    return finish(buf, rev=0.3, revsecs=2.2)


def finish(buf, rev=0.18, revsecs=1.4):
    tt = np.arange(N) / SR
    duck = np.ones(N)
    m = (tt >= T_SHRINK0) & (tt < T_HIT)
    duck[m] = 1 - 0.5 * (tt[m] - T_SHRINK0) / (T_HIT - T_SHRINK0)
    buf = buf * duck
    buf = np.stack([reverb(buf[0], revsecs, rev, 2), reverb(buf[1], revsecs, rev, 3)])
    return buf * np.clip((TOTAL - tt) / 0.6, 0, 1)


MUSIC = {'groove': music_groove, 'chip': music_chip, 'lofi': music_lofi, 'cine': music_cine}

if __name__ == '__main__':
    # python3 sound.py <04|05|06> out.wav [--music groove|chip|lofi|cine] [--music-only|--sfx-only]
    args = sys.argv[1:]
    which, out = args[0], args[1]
    style = args[args.index('--music') + 1] if '--music' in args else 'groove'
    m = MUSIC[style]() if '--sfx-only' not in args else np.zeros((2, N))
    s = sfx(which) if '--music-only' not in args else np.zeros((2, N))
    mix = m * 0.55 + s * 0.85
    mix = np.tanh(mix * 1.1) / np.tanh(1.1)            # gentle bus saturation
    write_wav(out, mix)
    print(out, style)
