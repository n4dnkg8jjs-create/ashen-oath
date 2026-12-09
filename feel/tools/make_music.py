"""The game's music: scores in source/music/*.score played by a sampler from real recorded instruments (CC0), mixed in a
generated stone hall, mastered, and written as Ogg Vorbis loops into music/ with their loop points in music/music.json
(and the same table in src/music.js, which can't fetch a JSON from file://).

  python3 -I tools/make_music.py render DL [names]   renders source/music/<name>.score (all of them by default)
  python3 -I tools/make_music.py check DL OUTDIR     waveform + spectrogram PNGs, loudness, loop-seam report for music/*.ogg
  python3 -I tools/make_music.py keys DL OUTDIR      renders every instrument's range and checks the pitch it plays (f0)
  python3 -I tools/make_music.py mixdown DL OUTDIR SEQ.json   a game sequence: music states and sfx takes, as one WAV

DL holds the sample sets as they were fetched (see music/CREDITS.md): DL/vsco (VSCO-2-CE, github.com/sgossner/VSCO-2-CE,
master), DL/sfz (that repo's SFZ branch: the key maps), DL/vcsl (VCSL, github.com/sgossner/VCSL), DL/fs (Freesound HQ
previews, named by sound id). Decoded samples are cached under DL/_cache. Needs numpy, Pillow (check) and ffmpeg.

The score format (plain text; '#' at the start of a line or after a space starts a comment):
  tempo 54           beats (quarter notes) a minute          meter 4      beats a bar          bars 20     the length
  loop yes|no        a loop: what rings past the end is folded into the start, and the file carries 2 s more of the
                     loop's start so the engine can hand over between two players. A sting ('no') rings out and fades.
  lufs -14           the loudness it is mastered to (integrated, EBU R128); peaks are held under -1 dBTP
  gain 0.8           the level the engine plays it at (0..1), written into music.json
  hall 3.0           the hall's reverb time (s)                include FILE.inc     read another file here
  quality 5          the Ogg Vorbis quality (-q:a)             mark NAME BEATS      a named time for the engine (the sting's blow)
  voice NAME INST [vol dB] [pan -1..1] [verb send 0..1] [lp Hz] [hp Hz] [width 0..1] [hum ms] [rel s] [att s]
  pat NAME: TOKENS
  at WHEN VOICE: TOKENS     WHEN is BAR[.BEAT] (both from 1; BEAT may be fractional), or several: 1,5,9 or 1-13/4
TOKENS run one after another from WHEN:
  D3  Eb3  F#2  a pitch;  D2+A2+F3 a chord;  x  an unpitched hit;  _  a rest;  |  a bar line (checked: it must fall on one)
  /LEN   length in beats (kept for the notes after it)       !pp .. !fff or !N (1-127): dynamic (kept, like a score's)
  ~ a swell (in and out)   < crescendo through the note   > diminuendo   ^ an accent   ' cut short (half its length, damped)
  @pat  @pat+5 (transposed)  @pat*4 (repeated)  @pat-2*3
"""
import glob, hashlib, json, math, os, re, subprocess, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..'))
SRC = os.path.join(ROOT, 'source', 'music')
OUT = os.path.join(ROOT, 'music')
JS = os.path.join(ROOT, 'src', 'music.js')
SR = 44100
NOTE = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
DYN = {'ppp': 22, 'pp': 34, 'p': 48, 'mp': 62, 'mf': 78, 'f': 94, 'ff': 110, 'fff': 124}

def midi_of(name):
    m = re.fullmatch(r'([A-Ga-g])([#b]?)(-?\d)', name)
    if not m: raise ValueError('not a pitch: ' + name)
    return NOTE[m.group(1).upper()] + (1 if m.group(2) == '#' else -1 if m.group(2) == 'b' else 0) + 12 * (int(m.group(3)) + 1)

def name_of(midi):
    return 'C C# D D# E F F# G G# A A# B'.split()[midi % 12] + str(midi // 12 - 1)

# ------------------------------------------------------------------------------------------------ audio in and out
def decode(path, dl):
    """A file as float32 stereo at 44.1 kHz (cached under DL/_cache)."""
    key = hashlib.sha1(os.path.relpath(path, dl).encode()).hexdigest()[:16]
    cp = os.path.join(dl, '_cache', key + '.npy')
    if os.path.exists(cp): return np.load(cp)
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True)
    if r.returncode: raise RuntimeError('ffmpeg could not read ' + path)
    x = np.frombuffer(r.stdout, dtype=np.float32).reshape(-1, 2).copy()
    os.makedirs(os.path.dirname(cp), exist_ok=True); np.save(cp, x)
    return x

def write_wav(path, x):
    x = np.clip(x, -1, 1); d = (x * 32767).astype('<i2').tobytes()
    import struct
    with open(path, 'wb') as f:
        f.write(b'RIFF' + struct.pack('<I', 36 + len(d)) + b'WAVEfmt ' + struct.pack('<IHHIIHH', 16, 1, 2, SR, SR * 4, 4, 16) + b'data' + struct.pack('<I', len(d)) + d)

def write_ogg(path, x, q=5):
    tmp = path + '.wav'; write_wav(tmp, x)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', tmp, '-c:a', 'libvorbis', '-q:a', str(q), path], check=True)
    os.remove(tmp)

def ebur128(x):
    """(integrated LUFS, true peak dBTP) by ffmpeg's ebur128 filter."""
    tmp = os.path.join(OUT, '_meter.wav'); write_wav(tmp, x)
    r = subprocess.run(['ffmpeg', '-nostats', '-i', tmp, '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True)
    os.remove(tmp)
    s = r.stderr[r.stderr.rfind('Summary:'):]
    I = float(re.search(r'I:\s+(-?[\d.]+|-inf) LUFS', s).group(1).replace('-inf', '-99'))
    tp = re.search(r'Peak:\s+(-?[\d.]+|-inf) dBFS', s); tp = float(tp.group(1).replace('-inf', '-99')) if tp else 0.0
    return I, tp

# ------------------------------------------------------------------------------------------------ the instruments
# Each: where its samples come from, how it is played. kind 'sus' (held for the note, looped in its sustain if the note is
# longer than the take, released at its end) or 'hit' (plays out; rel cuts it at the note's end + rel when 'damp' is set).
#   sfz: the VSCO SFZ branch's key map (key centres, velocity ranges, round robins)
#   files: a glob under DL with a regex giving the note name (oct: added to its octave) and the layer, for sets with no map
#   gain: dB, to sit the instrument among the others (samples are all first matched to the same loudness)
VSCO, VCSL = 'vsco', 'vcsl'
INSTRUMENTS = {
    # strings (VSCO 2 CE: sections, the solo contrabass)
    'cello':      dict(sfz=['CelloEnsSusVib.sfz'], kind='sus', rel=0.7, att=0.06),
    'cello_trem': dict(sfz=['CelloEnsTrem.sfz'], kind='sus', rel=0.6, att=0.05),
    'cello_spic': dict(sfz=['CelloEnsSpic.sfz'], kind='hit', rel=0.25, damp=True),
    'cello_pizz': dict(sfz=['CelloEnsPizz.sfz'], kind='hit', rel=0.4),
    'bass':       dict(sfz=['ContrabassSusNV.sfz'], kind='sus', rel=0.8, att=0.08),
    'bass_spic':  dict(sfz=['ContrabassSpic.sfz'], kind='hit', rel=0.25, damp=True),
    'bass_pizz':  dict(sfz=['ContrabassPizz.sfz'], kind='hit', rel=0.5),
    'viola':      dict(sfz=['ViolaEnsSusVib.sfz'], kind='sus', rel=0.7, att=0.06),
    'viola_spic': dict(sfz=['ViolaEnsSpic.sfz'], kind='hit', rel=0.2, damp=True),
    'violin':     dict(sfz=['ViolinEnsSusVib.sfz'], kind='sus', rel=0.7, att=0.06),
    'violin_trem': dict(sfz=['ViolinEnsTrem.sfz'], kind='sus', rel=0.6, att=0.04),
    'violin_spic': dict(sfz=['ViolinEnsSpic.sfz'], kind='hit', rel=0.2, damp=True),
    # col legno (the wood of the bow): there is none in the sets; the violins' and violas' spiccato cut to its first 70 ms,
    # its body taken out (high-passed) so the tick of the bow is what's left
    'legno':      dict(sfz=['ViolinEnsSpic.sfz', 'ViolaEnsSpic.sfz'], kind='hit', cut=0.07, hp=900, gain=-3),
    'harp':       dict(sfz=['Harp.sfz'], kind='hit', rel=0.6),
    # brass and reed
    'tuba':       dict(sfz=['TubaSus.sfz'], kind='sus', rel=0.5, att=0.05),
    'tuba_stac':  dict(sfz=['TubaStac.sfz'], kind='hit', rel=0.3, damp=True),
    'trombone':   dict(sfz=['TromboneSus.sfz'], kind='sus', rel=0.5, att=0.05),
    'horn':       dict(sfz=['FHornSus.sfz'], kind='sus', rel=0.6, att=0.06),
    'bassoon':    dict(sfz=['BassoonSus.sfz'], kind='sus', rel=0.35, att=0.03),
    'organ':      dict(sfz=['OrganQuiet.sfz', 'OrganQuietPedal.sfz'], kind='sus', rel=0.9, att=0.12, gain=-2),
    # percussion
    'timp':       dict(sfz=['Timpani.sfz'], kind='hit', rel=0.8, audit=False),
    'timp_roll':  dict(sfz=['TimpaniRolls.sfz'], kind='sus', rel=1.0, att=0.02, grain=0.5, audit=False),
    'bell':       dict(files=[(VCSL, 'Idiophones/Struck Idiophones/Tubular Bells 2/TB_hit_*.wav', r'TB_hit_([A-G]#?\d)_v(\d)', 0, 'v'),
                              (VSCO, 'Percussion/TB_hit_*.wav', r'TB_hit_([A-G]#?\d)_v(\d)', 0, 'v')], kind='hit', rel=2.0, gain=-3, audit=False),
    'bdrum':      dict(files=[(VSCO, 'Percussion/BDrumNewhit_*.wav', r'BDrumNewhit_v(\d)_rr(\d)', None)], kind='hit', rel=1.0),
    'bdrum_rub':  dict(files=[(VSCO, 'Percussion/bassdrum_rub*_v1.wav', r'bassdrum_rub(\d)', None)], kind='hit', rel=1.0, gain=-4),
    'frame':      dict(files=[(VCSL, 'Membranophones/Struck Membranophones/Frame Drum/HDrumL_Hit_*.wav', r'Hit_v(\d)_rr(\d)', None)], kind='hit', rel=0.5),
    'anvil':      dict(files=[(VSCO, 'Percussion/Anvil_Hit1_*.wav', r'Hit1_v(\d)', None)], kind='hit', rel=0.6, gain=-8),
    'gong':       dict(files=[(VSCO, 'Percussion/gongHit_*.wav', r'gongHit_(p|mf|f|fff)', None)], kind='hit', rel=3.0, gain=-3),
    'gongscrape': dict(files=[(VSCO, 'Percussion/gongscrape_*.wav', r'gongscrape_(pp|mf)', None)], kind='hit', rel=2.0, gain=-6),
    'cymbow':     dict(files=[(VSCO, 'Percussion/susCymb1-bow-*.wav', r'bow-(\d)', None)], kind='hit', rel=2.0, gain=-8),
    'cymswell':   dict(files=[(VSCO, 'Percussion/susCymb1-cresc-*_v1.wav', r'cresc-(Short|Median|Long)', None)], kind='hit', rel=1.0, gain=-6),
    # old instruments (VCSL): a folk harp, a harpsichord's lute stop, a bowed psaltery, a small Renaissance organ (8')
    'folkharp':   dict(files=[(VCSL, 'Chordophones/Composite Chordophones/Folk Harp/EWHarp_Normal_*.wav', r'Normal_([A-G]#?\d)_v(\d)', 0, 'v')], kind='hit', rel=0.8),
    'lute':       dict(files=[(VCSL, 'Chordophones/Zithers/Harpsichord, English/Sustains/Lute/*.wav', r'Lute_Sus_([A-G]#?\d)_rr(\d)', 0, 'rr')], kind='hit', rel=0.4, gain=-2),
    'psaltery':   dict(files=[(VCSL, 'Chordophones/Zithers/Psaltery, Bowed and Plucked/LongBow/*.wav', r'BowedPsaltery_([A-G]#?\d)_', 0, None)], kind='sus', rel=0.8, att=0.15, gain=-4),
    'renorgan':   dict(files=[(VCSL, "Aerophones/Edge-blown Aerophones/Renaissance Organ/8'/*.wav", r"Room_([A-G]#?\d)_rr", 0, None)], kind='sus', rel=0.5, att=0.08, gain=-4),
    'glass':      dict(files=[(VCSL, 'Idiophones/Friction Idiophones/Wine Glasses/Sustains/Slow/*.wav', r'glass\d_([A-G]#?\d)_', 0, None)], kind='sus', rel=1.2, att=0.4, gain=-6),
    'vibes_bow':  dict(files=[(VCSL, 'Idiophones/Struck Idiophones/Vibraphone/Bowed/*.wav', r'bowed_([A-G]#?\d)_', 0, None)], kind='hit', rel=2.0, gain=-5),
    # voices: a crowd singing together (Freesound, CC0), held and pitched as a pad
    'choir':      dict(files=[('fs', '763910.mp3', None, 'F3', (2.0, 7.0)), ('fs', '413713.mp3', None, 'C3', (1.4, 8.0))], kind='sus', rel=1.0, att=0.5, grain=1.4, gain=-1),
    'choir_oo':   dict(files=[('fs', '763894.mp3', None, 'F3', (2.2, 7.6)), ('fs', '413713.mp3', None, 'C3', (1.4, 8.0))], kind='sus', rel=1.0, att=0.5, grain=1.4, gain=-1),
}

def parse_sfz(path):
    regs, cur, path0, grp = [], None, '', {}
    for raw in open(path, encoding='utf8', errors='replace'):
        line = raw.split('//')[0].strip()
        if not line: continue
        if line.startswith('<'):
            tag = line[1:line.index('>')]
            if cur is not None: regs.append(cur); cur = None
            if tag == 'group': grp = {}
            if tag == 'region': cur = dict(grp)
            rest = line[line.index('>') + 1:].strip()
            if not rest: continue
            line = rest
        for k, v in re.findall(r'(\w+)=([^=]+?)(?=\s+\w+=|$)', line):
            if k == 'default_path': path0 = v.strip().replace('\\', '/')
            elif cur is not None: cur[k] = v.strip()
            else: grp[k] = v.strip()
    if cur is not None: regs.append(cur)
    for r in regs: r['path'] = path0 + r.get('sample', '')
    return regs

class Zone:
    def __init__(self, data, root, lo, hi, rr, tune=0.0, region=None):
        self.data, self.root, self.lo, self.hi, self.rr, self.tune = data, root, lo, hi, rr, tune
        self.region = region

def env_db(x, hop=441):
    m = np.abs(x).max(1); n = len(m) // hop
    return 20 * np.log10(np.maximum(m[:n * hop].reshape(n, hop).max(1), 1e-7))

def prep(x, kind, cut=None, hp=None, region=None):
    """Trims the silence before the note, matches its loudness (the loudest 400 ms at -16 dBFS RMS) and finds the sustain."""
    if region: x = x[int(region[0] * SR):int(region[1] * SR)]
    pk = np.abs(x).max() + 1e-9
    on = np.argmax(np.abs(x).max(1) > pk * (0.02 if kind == 'hit' else 0.012))
    x = x[max(0, on - int(0.004 * SR)):]
    if cut: n = int(cut * SR); x = x[:n] * np.r_[np.ones(n - int(0.02 * SR)), np.linspace(1, 0, int(0.02 * SR))][:len(x[:n]), None]
    if hp:
        X = np.fft.rfft(x, axis=0); f = np.fft.rfftfreq(len(x), 1 / SR)
        X *= (1 / np.sqrt(1 + (hp / np.maximum(f, 1)) ** 4))[:, None]; x = np.fft.irfft(X, len(x), axis=0)
    w = int((0.1 if kind == 'hit' else 0.4) * SR); s = (x ** 2).sum(1)
    w = min(w, len(s)); cs = np.r_[0, np.cumsum(s)]; c = (cs[w:] - cs[:-w]) / w          # a moving mean (sums, not a convolution)
    rms = math.sqrt(c.max() / 2) + 1e-9
    x = (x * (10 ** (-16 / 20) / rms)).astype(np.float32)
    if region: x[:int(0.3 * SR)] *= np.linspace(0, 1, int(0.3 * SR))[:len(x[:int(0.3 * SR)]), None]
    # the sustain: from the end of the attack to where it starts to die (6 dB under its body)
    e = env_db(x); body = np.median(e[len(e) // 5: max(len(e) // 5 + 1, len(e) * 3 // 5)]) if len(e) > 5 else e.max()
    a = int(np.argmax(e > body - 3)) if len(e) else 0
    alive = np.where(e > body - 6)[0]; b = int(alive[-1]) if len(alive) else len(e)
    return x, (max(a + 10, int(0.25 * SR / 441)) * 441, b * 441)

class Lib:
    def __init__(self, dl):
        self.dl, self.cache = dl, {}

    def inst(self, name):
        if name in self.cache: return self.cache[name]
        spec = INSTRUMENTS[name]; zones = []
        for sf in spec.get('sfz', []):
            for r in parse_sfz(os.path.join(self.dl, 'sfz', sf)):
                if 'sw_last' in r: continue
                p = os.path.join(self.dl, VSCO, r['path'])
                if not os.path.exists(p): continue
                zones.append(Zone(p, int(r['pitch_keycenter']), int(r.get('lovel', 0)), int(r.get('hivel', 127)), int(r.get('seq_position', 1)), float(r.get('tune', 0)) / 100))
        for f in spec.get('files', []):
            src, pat, rx = f[0], f[1], f[2]
            for p in sorted(glob.glob(os.path.join(self.dl, src, pat))):
                b = os.path.basename(p)
                if rx is None:                             # a single take named in the table: (src, file, None, note, region)
                    zones.append(Zone(p, midi_of(f[3]), 0, 127, 1, region=f[4])); continue
                m = re.search(rx, b)
                if not m: continue
                if f[3] is None:                           # unpitched: the groups are a layer and a round robin
                    g = m.groups(); lay = g[0]; rr = int(g[1]) if len(g) > 1 else 1
                    zones.append(Zone(p, 60, 0, 127, rr, region=None)); zones[-1].layer = lay
                else:
                    root = midi_of(m.group(1)) + 12 * f[3]; g2 = m.group(2) if len(m.groups()) > 1 else None
                    zones.append(Zone(p, root, 0, 127, int(g2) if (g2 and f[4] == 'rr') else 1))
                    if g2 and f[4] == 'v': zones[-1].layer = g2
        if not zones: raise RuntimeError('no samples for ' + name)
        # unpitched sets and sets with layers in their names: spread the layers over the velocity range
        lays = sorted({getattr(z, 'layer', None) for z in zones if getattr(z, 'layer', None) is not None}, key=lambda s: ({'pp': 0, 'p': 1, 'mp': 2, 'mf': 3, 'f': 4, 'ff': 5, 'fff': 6, 'Short': 0, 'Median': 1, 'Long': 2}.get(s, None) if not str(s).isdigit() else int(s)))
        if len(lays) > 1 and not spec.get('sfz'):
            n = len(lays)
            for z in zones:
                if getattr(z, 'layer', None) is None: continue
                i = lays.index(z.layer); z.lo = int(i * 128 / n); z.hi = int((i + 1) * 128 / n) - 1
        for z in zones:
            x = decode(z.data, self.dl)
            z.x, z.sus = prep(x, spec['kind'], spec.get('cut'), spec.get('hp'), z.region)
        # each pitched take checked against the note it is filed under (a harmonic comb over its body): one filed under the
        # wrong note is moved to the note it plays, one a little out (a crowd singing by ear) is tuned; not the timpani
        # and bells, whose partials don't sit on a harmonic series
        if spec.get('audit', True) and (spec.get('sfz') or any(f[3] is not None for f in spec.get('files', []))):
            for z in zones:
                a = int(0.03 * SR) if spec['kind'] == 'hit' else z.sus[0]
                seg = z.x[a:a + 16384].mean(1)
                if len(seg) < 4096: continue
                c, lo, od = comb(seg, 440 * 2 ** ((z.root - 69) / 12), 250)
                z.audit = c
                if abs(c) > 70 and abs(c - 100 * round(c / 100)) < 30: z.root += round(c / 100); z.moved = round(c / 100)
                elif abs(c) <= 60: z.tune = c / 100
        I = dict(spec, name=name, zones=zones, rr={}, pitched=bool(spec.get('sfz')) or any(f[3] is not None for f in spec.get('files', [])))
        self.cache[name] = I
        return I

    def pick(self, I, midi, vel):
        zs = [z for z in I['zones'] if z.lo <= vel <= z.hi] or I['zones']
        d = min(abs(z.root - midi) for z in zs)
        near = [z for z in zs if abs(z.root - midi) == d]
        # prefer sampling from above when an octave up / down tie (darker), then round robin
        k = (I['name'], near[0].root, near[0].lo)
        i = I['rr'].get(k, 0); I['rr'][k] = i + 1
        near.sort(key=lambda z: (z.rr, z.data))
        return near[i % len(near)]

# ------------------------------------------------------------------------------------------------ the sampler
def interp(x, pos):
    """Cubic (Catmull-Rom) interpolation of x (n, 2) at fractional positions."""
    n = len(x); i = np.floor(pos).astype(np.int64); f = (pos - i)[:, None]
    g = lambda k: x[np.clip(i + k, 0, n - 1)]
    xm, x0, x1, x2 = g(-1), g(0), g(1), g(2)
    return (((0.5 * (x2 - xm) + 1.5 * (x0 - x1)) * f + (xm - 2.5 * x0 + 2 * x1 - 0.5 * x2)) * f + 0.5 * (x1 - xm)) * f + x0

def lowpass(x, hz):
    X = np.fft.rfft(x, axis=0); f = np.fft.rfftfreq(len(x), 1 / SR)
    X *= (1 / np.sqrt(1 + (f / hz) ** 8))[:, None]; return np.fft.irfft(X, len(x), axis=0)

def stretch(z, need, rng, grain=None):
    """The take, its sustain extended by crossfaded grains until it is `need` samples long (then its own ending)."""
    x = z.x; a, b = z.sus
    if need <= b or b - a < int(0.6 * SR): return x
    G = int((grain or min(1.8, (b - a) / SR * 0.6)) * SR); C = int(G * 0.42)
    G = max(G, C * 2 + 1)
    out = [x[:b - C]]; L = b - C
    tailw = np.sqrt(np.linspace(0, 1, C))[:, None]; headw = np.sqrt(np.linspace(1, 0, C))[:, None]
    carry = x[b - C:b] * headw
    while L < need:
        s = int(rng.uniform(a, max(a + 1, b - G)))
        g = x[s:s + G].copy()
        g[:C] = g[:C] * tailw + carry
        out.append(g[:G - C]); L += G - C
        carry = g[G - C:] * headw
    # the take's own ending after the last grain
    end = x[b - C:].copy(); end[:C] = end[:C] * tailw + carry
    out.append(end)
    return np.concatenate(out)

def render_note(lib, I, midi, vel, dur, shape, rng, accent=False, short=False):
    z = lib.pick(I, midi, vel)
    ratio = 2 ** ((midi - z.root - z.tune) / 12) if I['pitched'] else 1.0
    rel = I.get('rel', 0.5) * (0.5 if short else 1)
    if short: dur *= 0.5
    sus = I['kind'] == 'sus'
    n_out = int((dur + rel) * SR) if (sus or I.get('damp') or short) else int(len(z.x) / ratio)
    need = int(n_out * ratio) + 4
    src = stretch(z, need, rng, I.get('grain')) if sus else z.x
    if ratio > 1.12: src = lowpass(src, SR / 2 / ratio * 0.95)
    n_out = min(n_out, int((len(src) - 2) / ratio))
    if n_out <= 16: return None
    y = interp(src, np.arange(n_out) * ratio)
    t = np.arange(n_out) / SR
    env = np.ones(n_out)
    att = I.get('att', 0.0)
    if shape == '~': env *= np.where(t < dur * 0.45, np.sin(np.clip(t / (dur * 0.45), 0, 1) * np.pi / 2) ** 2, 1 - 0.55 * np.sin(np.clip((t - dur * 0.45) / (dur * 0.55), 0, 1) * np.pi / 2) ** 1.5)
    elif shape == '<': env *= 0.12 + 0.88 * np.clip(t / max(dur, 0.01), 0, 1) ** 1.6
    elif shape == '>': env *= 1 - 0.85 * np.clip(t / max(dur, 0.01), 0, 1) ** 0.8
    elif att > 0 and sus: env *= np.clip(t / att, 0, 1)
    if sus or I.get('damp') or short:
        r = np.clip((t - dur) / max(rel, 0.01), 0, 1); env *= np.cos(r * np.pi / 2) ** 2
    else:
        k = int(min(0.05, len(env) / SR / 4) * SR); env[-k:] *= np.linspace(1, 0, k)
    g = (vel / 127) ** 1.7 * (1.25 if accent else 1) * 10 ** (I.get('gain', 0) / 20)
    return (y * (env * g)[:, None]).astype(np.float32)

# ------------------------------------------------------------------------------------------------ the score
class Score:
    def __init__(self, name):
        self.name, self.tempo, self.meter, self.bars, self.loop, self.lufs, self.gain, self.hall = name, 60, 4, 8, True, -14.0, 0.8, 3.0
        self.quality = 5.0
        self.voices, self.pats, self.events, self.notes = {}, {}, [], []
        self.marks = {}

    def beat_s(self): return 60.0 / self.tempo
    def length_s(self): return self.bars * self.meter * self.beat_s()

    def load(self, path):
        for ln, raw in enumerate(open(path, encoding='utf8'), 1):
            line = re.split(r'(?:^|\s)#', raw)[0].strip()               # ('#' starts a comment; C#4 is a pitch)
            if not line: continue
            try: self.line(line, os.path.dirname(path))
            except Exception as e: raise SystemExit('%s:%d: %s\n  %s' % (os.path.basename(path), ln, e, raw.rstrip()))
        return self

    def line(self, line, here):
        w = line.split()
        k = w[0]
        if k == 'include': return self.load(os.path.join(here, w[1]))
        if k in ('tempo', 'meter', 'bars'): setattr(self, k, float(w[1]) if k == 'tempo' else int(w[1])); return
        if k == 'loop': self.loop = w[1] in ('yes', 'true', '1'); return
        if k in ('lufs', 'gain', 'hall', 'quality'): setattr(self, k, float(w[1])); return
        if k == 'mark': self.marks[w[1]] = float(w[2]); return            # a named time (in beats from the start) for the engine
        if k == 'voice':
            v = dict(inst=w[2], vol=0.0, pan=0.0, verb=0.3, lp=None, hp=None, width=1.0, hum=8.0, rel=None, att=None)
            for a, b in zip(w[3::2], w[4::2]): v[a] = float(b)
            if v['inst'] not in INSTRUMENTS: raise ValueError('no instrument ' + v['inst'])
            self.voices[w[1]] = v; return
        if k == 'pat':
            nm, toks = line[3:].split(':', 1); self.pats[nm.strip()] = toks.split(); return
        if k == 'at':
            when, rest = line[2:].split(':', 1)
            when, voice = when.split()
            if voice not in self.voices: raise ValueError('no voice ' + voice)
            for b in self.whens(when): self.events.append((b, voice, rest.split()))
            return
        raise ValueError('unknown line')

    def whens(self, s):
        out = []
        for part in s.split(','):
            m = re.fullmatch(r'(\d+)-(\d+)/(\d+)', part)
            if m:
                for b in range(int(m.group(1)), int(m.group(2)) + 1, int(m.group(3))): out.append((b - 1) * self.meter)
                continue
            if '.' in part: b, bt = part.split('.', 1); out.append((int(b) - 1) * self.meter + float(bt) - 1)
            else: out.append((int(part) - 1) * self.meter)
        return out

    def expand(self, toks, tr=0, depth=0):
        for t in toks:
            m = re.fullmatch(r'@(\w+)([+-]\d+)?(?:\*(\d+))?', t)
            if m:
                if depth > 8: raise ValueError('patterns nest too deep')
                for _ in range(int(m.group(3) or 1)):
                    yield from self.expand(self.pats[m.group(1)], tr + int(m.group(2) or 0), depth + 1)
            else: yield t, tr

    def build(self):
        self.notes = []
        for beat0, voice, toks in self.events:
            pos, ln, dyn = beat0, 1.0, DYN['mf']
            for t, tr in self.expand(toks):
                if t == '|':
                    if abs(pos / self.meter - round(pos / self.meter)) > 1e-6: raise SystemExit('%s: voice %s: a bar line at beat %.3f (bar %.3f) is not on a bar' % (self.name, voice, pos, pos / self.meter + 1))
                    continue
                m = re.fullmatch(r"([A-Ga-g][#b]?-?\d(?:\+[A-Ga-g][#b]?-?\d)*|x|_|r)((?:/[\d.]+)?)((?:![a-z]+|!\d+)?)([~<>^']*)", t)
                if not m: raise SystemExit('%s: voice %s: cannot read "%s"' % (self.name, voice, t))
                p, l, d, mods = m.groups()
                if l: ln = float(l[1:])
                if d: dyn = DYN[d[1:]] if d[1:] in DYN else int(d[1:])
                if p not in ('_', 'r'):
                    pitches = [60] if p == 'x' else [midi_of(q) + tr for q in p.split('+')]
                    shape = next((c for c in mods if c in '~<>'), None)
                    for q in pitches: self.notes.append(dict(t=pos, len=ln, midi=q, vel=dyn, voice=voice, shape=shape, acc='^' in mods, short="'" in mods))
                pos += ln
            if self.loop and pos > self.bars * self.meter + 1e-6:
                raise SystemExit('%s: voice %s: runs to beat %.2f, past the loop\'s end (%d beats)' % (self.name, voice, pos, self.bars * self.meter))
        return self.notes

# ------------------------------------------------------------------------------------------------ the hall
def hall_ir(rt=3.0, seed=7):
    """A big stone hall: a few early reflections, then a dense tail that loses its top as it dies (octave bands)."""
    rng = np.random.default_rng(seed); n = int((rt * 1.35 + 0.1) * SR); t = np.arange(n) / SR
    ir = np.zeros((n, 2))
    bands = [(0, 180, 1.15), (180, 500, 1.05), (500, 1200, 1.0), (1200, 2800, 0.8), (2800, 6000, 0.55), (6000, 12000, 0.35), (12000, SR / 2, 0.22)]
    for ch in range(2):
        nz = rng.standard_normal(n); N = np.fft.rfft(nz); f = np.fft.rfftfreq(n, 1 / SR); y = np.zeros(n)
        for lo, hi, k in bands:
            B = np.where((f >= lo) & (f < hi), N, 0); yb = np.fft.irfft(B, n); y += yb * np.exp(-6.91 * t / (rt * k))
        y *= np.clip((t - 0.018) / 0.05, 0, 1) ** 1.5             # pre-delay, then the tail builds
        ir[:, ch] = y
    for d, g, pan in [(0.011, 0.5, -0.6), (0.017, 0.42, 0.7), (0.029, 0.33, -0.2), (0.037, 0.3, 0.4), (0.051, 0.24, -0.7), (0.066, 0.2, 0.6)]:
        i = int(d * SR); ir[i, 0] += g * (1 - pan) / 2 * 3; ir[i, 1] += g * (1 + pan) / 2 * 3
    ir /= np.sqrt((ir ** 2).sum() / 2) * 1.0
    return ir.astype(np.float32)

def fftconv(x, h):
    n = len(x) + len(h) - 1; N = 1 << (n - 1).bit_length()
    X = np.fft.rfft(x, N, axis=0); Hh = np.fft.rfft(h, N, axis=0)
    return np.fft.irfft(X * Hh, N, axis=0)[:n]

def filt(x, lp=None, hp=None):
    if not lp and not hp: return x
    X = np.fft.rfft(x, axis=0); f = np.maximum(np.fft.rfftfreq(len(x), 1 / SR), 1); g = np.ones_like(f)
    if lp: g /= np.sqrt(1 + (f / lp) ** 4)
    if hp: g /= np.sqrt(1 + (hp / f) ** 4)
    return np.fft.irfft(X * g[:, None], len(x), axis=0)

# ------------------------------------------------------------------------------------------------ mastering
def eq_master(x):
    """Gentle: rumble off under 32 Hz, a little out of the boxy low mids, a touch of air."""
    X = np.fft.rfft(x, axis=0); f = np.maximum(np.fft.rfftfreq(len(x), 1 / SR), 1)
    g = 1 / np.sqrt(1 + (32 / f) ** 6)
    g *= 10 ** ((-1.5 * np.exp(-(np.log2(f / 320)) ** 2 / 0.5)) / 20)
    g *= 10 ** ((1.2 / (1 + (9000 / f) ** 2)) / 20)
    return np.fft.irfft(X * g[:, None], len(x), axis=0)

def envelope(level, att, rel, hop):
    """A one-pole follower over block levels (attack/release in seconds)."""
    a = math.exp(-hop / (att * SR)); r = math.exp(-hop / (rel * SR)); out = np.empty_like(level); e = level[0]
    for i, v in enumerate(level):
        e = a * e + (1 - a) * v if v > e else r * e + (1 - r) * v
        out[i] = e
    return out

def glue(x, thr=-20.0, ratio=2.0, att=0.03, rel=0.35):
    hop = 256; n = len(x) // hop
    lv = np.sqrt((x[:n * hop] ** 2).mean(1).reshape(n, hop).mean(1) + 1e-12)
    e = 20 * np.log10(envelope(lv, att, rel, hop) + 1e-9)
    over = np.maximum(e - thr, 0); gdb = -over * (1 - 1 / ratio)
    g = 10 ** (np.interp(np.arange(len(x)), np.arange(n) * hop + hop / 2, gdb) / 20)
    return x * g[:, None]

def true_peaks(x):
    """|x| with the peaks between samples (Catmull-Rom at quarter steps): close to a 4x-oversampled true peak."""
    pk = np.abs(x).max(1)
    for ch in range(x.shape[1]):
        c = x[:, ch]; xm, x0, x1, x2 = np.r_[c[:1], c[:-1]], c, np.r_[c[1:], c[-1:]], np.r_[c[2:], c[-1:], c[-1:]]
        for f in (0.25, 0.5, 0.75):
            v = (((0.5 * (x2 - xm) + 1.5 * (x0 - x1)) * f + (xm - 2.5 * x0 + 2 * x1 - 0.5 * x2)) * f + 0.5 * (x1 - xm)) * f + x0
            pk = np.maximum(pk, np.abs(v))
    return pk

def limit(x, ceil_db=-1.8, look=0.005, rel=0.15):
    """A look-ahead limiter: instant gain down ahead of a peak, a smooth recovery."""
    c = 10 ** (ceil_db / 20); hop = 32
    pk = true_peaks(x); n = len(x) // hop + 1
    pk = np.r_[pk, np.zeros(n * hop - len(pk))].reshape(n, hop).max(1)
    need = np.minimum(1, c / np.maximum(pk, 1e-9))
    L = max(1, int(look * SR / hop))
    from numpy.lib.stride_tricks import sliding_window_view
    need = sliding_window_view(np.r_[need, np.ones(L)], L + 1).min(1)[:n]       # each block's gain is ready L blocks early
    g = 1 - envelope(1 - need, 0.0005, rel, hop)
    g = np.minimum(g, need)
    gs = np.interp(np.arange(len(x)), np.arange(n) * hop + hop / 2, g)
    return x * gs[:, None]

def master(x, lufs, loop):
    """EQ, glue (a slow 2:1 over the loud parts), then the limiter with the level set so the result measures `lufs`.
    A loop is processed with 20 s of its end before it and 20 s of its start after it, and the middle kept, so the
    compressor and the limiter are already settled at the seam."""
    n = len(x); pad = min(int(20 * SR), n)
    if loop: x = np.concatenate([x[-pad:], x, x[:pad]])
    mid = (lambda y: y[pad:pad + n]) if loop else (lambda y: y)
    x = eq_master(x)
    I0, _ = ebur128(mid(x)); x = x * 10 ** ((lufs - I0) / 20)
    x = glue(x, thr=lufs - 2, ratio=2.0)
    g = 1.0
    for it in range(6):
        y = limit(x * g); I, tp = ebur128(mid(y))
        if abs(lufs - I) < 0.2: break
        g *= 10 ** ((lufs - I) / 20)
    return mid(y), I, tp

# ------------------------------------------------------------------------------------------------ render a score
def render(lib, sc, seed=1):
    rng = np.random.default_rng(seed + sum(map(ord, sc.name)))
    bs = sc.beat_s(); L = int(round(sc.length_s() * SR)); tail = int((8 if sc.loop else 5) * SR)      # (a sting: 5 s of ring past its last bar)
    total = L + tail
    stems = {}
    notes = sc.build()
    for nt in notes:
        v = sc.voices[nt['voice']]; I = lib.inst(v['inst'])
        if v.get('rel') is not None: I = dict(I, rel=v['rel'])
        if v.get('att') is not None: I = dict(I, att=v['att'])
        vel = int(np.clip(nt['vel'] + rng.normal(0, 3.5), 1, 127))
        y = render_note(lib, I, nt['midi'], vel, nt['len'] * bs, nt['shape'], rng, nt['acc'], nt['short'])
        if y is None: continue
        jit = rng.normal(0, v['hum'] / 1000) if I['kind'] == 'hit' else rng.normal(0, 0.004)
        t0 = int(max(0, nt['t'] * bs + jit) * SR)
        if t0 >= total: continue
        s = stems.setdefault(nt['voice'], np.zeros((total, 2), np.float32))
        n = min(len(y), total - t0); s[t0:t0 + n] += y[:n]
    dry = np.zeros((total, 2)); send = np.zeros((total, 2))
    for name, s in stems.items():
        v = sc.voices[name]
        s = filt(s, v['lp'], v['hp'])
        if v['width'] < 1: m = s.mean(1, keepdims=True); s = m + (s - m) * v['width']
        p = v['pan']; gl, gr = math.cos((p + 1) * math.pi / 4) * math.sqrt(2), math.sin((p + 1) * math.pi / 4) * math.sqrt(2)
        s = s * np.array([min(1, gl), min(1, gr)]) * 10 ** (v['vol'] / 20)
        dry += s * (1 - 0.35 * v['verb']); send += s * v['verb']
    wet = fftconv(send, hall_ir(sc.hall))[:total] * 0.55
    mix = dry + wet
    if sc.loop:
        body = mix[:L].copy(); body[:tail] += mix[L:L + tail]           # what rings past the end comes round into the start
        out, I, tp = master(body, sc.lufs, True)
        return out, I, tp, L
    end = np.where(np.abs(mix).max(1) > np.abs(mix).max() * 10 ** (-48 / 20))[0]; n = (end[-1] + 1) if len(end) else len(mix)
    mix = mix[:n]; k = min(int(0.4 * SR), n // 4); mix[-k:] *= np.linspace(1, 0, k)[:, None] ** 2
    out, I, tp = master(mix, sc.lufs, False)
    return out, I, tp, len(out)

def update_js(table):
    s = open(JS, encoding='utf8').read()
    a, b = s.find('// <tracks>'), s.find('// </tracks>')
    if a < 0 or b < 0: print('src/music.js has no // <tracks> block: the table was only written to music/music.json'); return
    body = '// <tracks> (written by tools/make_music.py from music/music.json: do not edit by hand)\n  TRACKS: ' + json.dumps(table, separators=(',', ':')) + ',\n  '
    open(JS, 'w', encoding='utf8').write(s[:a] + body + s[b:])

def cmd_render(dl, names):
    lib = Lib(dl); os.makedirs(OUT, exist_ok=True)
    jp = os.path.join(OUT, 'music.json')
    table = json.load(open(jp))['tracks'] if os.path.exists(jp) else {}
    files = sorted(glob.glob(os.path.join(SRC, '*.score')))
    for f in files:
        name = os.path.basename(f)[:-6]
        if names and name not in names: continue
        sc = Score(name).load(f)
        out, I, tp, L = render(lib, sc)
        X = int(2.0 * SR)
        data = np.concatenate([out, out[:X]]) if sc.loop else out       # (a loop carries 2 s of its own start past the end)
        write_ogg(os.path.join(OUT, name + '.ogg'), data, q=sc.quality)
        table[name] = dict(file='music/' + name + '.ogg', dur=round(len(data) / SR, 4), loop=[0, round(L / SR, 6)] if sc.loop else None, loopN=L if sc.loop else None,
                           bpm=sc.tempo, beats=sc.meter, bars=sc.bars, gain=sc.gain, lufs=round(I, 1), tp=round(tp, 1), marks=sc.marks)
        print('%-22s %6.1fs  %s  %5.1f LUFS  %5.1f dBTP  %4d notes  %4.0f KB' % (name, len(data) / SR, 'loop' if sc.loop else 'once', I, tp, len(sc.notes), os.path.getsize(os.path.join(OUT, name + '.ogg')) / 1024), flush=True)
        json.dump(dict(tracks=table), open(jp, 'w'), indent=1)
    update_js(table)

# ------------------------------------------------------------------------------------------------ checks
def f0(x, lo=25, hi=2000):
    x = x - x.mean(); n = len(x)
    X = np.fft.rfft(x * np.hanning(n), 2 * n); ac = np.fft.irfft(np.abs(X) ** 2)[:n]
    a, b = int(SR / hi), int(SR / lo)
    if ac[0] <= 0: return 0
    seg = ac[a:b]; k = a + int(np.argmax(seg))
    # take the first lag within 90% of the best (avoids octave-down errors)
    good = np.where(seg > seg.max() * 0.9)[0]; k = a + int(good[0]) if len(good) else k
    # parabolic refinement
    if 1 <= k < n - 1:
        y0, y1, y2 = ac[k - 1], ac[k], ac[k + 1]; d = 0.5 * (y0 - y2) / (y0 - 2 * y1 + y2 + 1e-12); k = k + d
    return SR / k

def comb(x, want, span=700):
    """Where is the note? Harmonic-comb scores around the pitch it should be (+-7 semitones, 5-cent steps), so a wrong key
    centre or a mistuned take shows as cents off; and an octave check (are the odd halves of the comb lit, or only the even
    harmonics?)."""
    n = len(x); X = np.abs(np.fft.rfft(x * np.hanning(n), 4 * n)); fr = np.fft.rfftfreq(4 * n, 1 / SR)
    X = np.log1p(X / (X.max() + 1e-12) * 1000)
    at = lambda f: np.interp(f, fr, X)
    H = np.arange(1, 11)
    cs = np.arange(-span, span + 1, 5); sc = [at(want * 2 ** (c / 1200) * H[H * want * 2 ** (c / 1200) < 9000]).mean() for c in cs]
    c = int(cs[int(np.argmax(sc))]); f = want * 2 ** (c / 1200)
    hs = H[H * f < 9000]
    lower = at(f * (hs - 0.5)).mean() / (at(f * hs).mean() + 1e-9)               # strong between the harmonics: an octave down
    odd = at(f * hs[hs % 2 == 1]).mean() / (at(f * hs[hs % 2 == 0]).mean() + 1e-9)   # the odd harmonics missing: an octave up
    return c, round(float(lower), 2), round(float(odd), 2)

def cmd_keys(dl, outdir, which):
    lib = Lib(dl); rng = np.random.default_rng(3); os.makedirs(outdir, exist_ok=True)
    rows = []
    for name, spec in INSTRUMENTS.items():
        if which and name not in which: continue
        I = lib.inst(name)
        if not I['pitched']: continue
        roots = sorted({z.root for z in I['zones']})
        res = []
        for m in range(roots[0], roots[-1] + 1):
            y = render_note(lib, I, m, 80, 1.6, None, rng)
            if y is None: continue
            t0 = int(0.03 * SR) if I['kind'] == 'hit' else int(0.3 * SR)
            seg = y[t0:t0 + 16384].mean(1)
            if len(seg) < 2048: continue
            res.append((m,) + comb(seg, 440 * 2 ** ((m - 69) / 12)))
        bad = [(name_of(m), c) for m, c, lo, od in res if abs(c) > 35]
        octs = [(name_of(m), lo, od) for m, c, lo, od in res if lo > 0.92 or od < 0.75]
        med = float(np.median([c for m, c, lo, od in res])) if res else 0
        mv = [(name_of(z.root), z.moved) for z in I['zones'] if getattr(z, 'moved', 0)]
        tn = [(name_of(z.root), round(z.tune * 100)) for z in I['zones'] if abs(z.tune) > 0.15]
        if mv or tn: print('   %s: re-filed %s  tuned %s' % (name, mv, tn[:8]))
        rows.append('%-12s %s..%s zones %3d  median %+4.0fc  %2d/%2d off >35c %s  octave? %s' % (name, name_of(roots[0]), name_of(roots[-1]), len(I['zones']), med, len(bad), len(res), bad[:8], octs[:6]))
        print(rows[-1], flush=True)
    open(os.path.join(outdir, 'keys.txt'), 'w').write('\n'.join(rows) + '\n')

def cmd_check(dl, outdir):
    from PIL import Image, ImageDraw
    os.makedirs(outdir, exist_ok=True)
    table = json.load(open(os.path.join(OUT, 'music.json')))['tracks']
    rep = []; total = 0
    for name, T in sorted(table.items()):
        p = os.path.join(ROOT, T['file']); total += os.path.getsize(p)
        r = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True)
        x = np.frombuffer(r.stdout, dtype=np.float32).reshape(-1, 2)
        L = T.get('loopN') or (int(round(T['loop'][1] * SR)) if T['loop'] else len(x))
        I, tp = ebur128(x[:L])
        line = '%-22s %6.1fs  %5.1f LUFS  %5.1f dBTP  %5.0f KB' % (name, len(x) / SR, I, tp, os.path.getsize(p) / 1024)
        if T['loop']:
            body = x[:L]
            # the seam: the jump from the last sample to the first against the usual step, and the level either side
            step = np.abs(np.diff(body, axis=0)).mean(0).mean() + 1e-9
            jump = np.abs(body[0] - body[-1]).max()
            w = int(0.25 * SR); ra = np.sqrt((body[-w:] ** 2).mean()); rb = np.sqrt((body[:w] ** 2).mean())
            # and the handoff: the 2 s past the loop's end against the loop's start
            # (the same music encoded twice: lag 0 and a correlation near 1 say they line up; the rest is the codec's noise)
            ov = x[L:L + SR].mean(1); hd = body[:SR].mean(1)
            lag = max(range(-40, 41), key=lambda k: float(np.dot(ov[100:-100], np.roll(hd, k)[100:-100])))
            line += '  seam: jump %.4f (%.1fx a step)  rms %.1f/%.1f dB  handoff lag %d corr %.4f' % (jump, jump / step, 20 * np.log10(ra + 1e-9), 20 * np.log10(rb + 1e-9), lag, float(np.corrcoef(ov, hd)[0, 1]))
        rep.append(line); print(line, flush=True)
        # the picture: waveform over a spectrogram
        Wd, Hw, Hs = 1200, 120, 260
        img = Image.new('RGB', (Wd, Hw + Hs + 20), (12, 10, 14)); d = ImageDraw.Draw(img)
        m = x.mean(1); n = len(m); cols = np.array_split(np.arange(n), Wd)
        for i, c in enumerate(cols):
            if not len(c): continue
            a, b = m[c].min(), m[c].max(); d.line([(i, Hw / 2 - b * Hw / 2), (i, Hw / 2 - a * Hw / 2)], fill=(200, 170, 120))
        if T['loop']: xl = int(L / n * Wd); d.line([(xl, 0), (xl, Hw + Hs)], fill=(220, 60, 40))
        nf = 2048; hop = max(256, n // Wd); fr = np.arange(0, n - nf, hop)
        S = np.array([np.abs(np.fft.rfft(m[i:i + nf] * np.hanning(nf))) for i in fr]).T
        S = 20 * np.log10(S + 1e-6); S = np.clip((S - S.max() + 80) / 80, 0, 1)
        fb = np.fft.rfftfreq(nf, 1 / SR); ys = np.geomspace(30, 16000, Hs)[::-1]; idx = np.searchsorted(fb, ys)
        S = S[np.clip(idx, 0, len(fb) - 1)]
        Simg = Image.fromarray((np.stack([S ** 0.8 * 255, S ** 1.6 * 200, S ** 3 * 120], -1)).astype(np.uint8)).resize((Wd, Hs))
        img.paste(Simg, (0, Hw)); d.text((4, Hw + Hs + 4), line[:190], fill=(230, 220, 200))
        img.save(os.path.join(outdir, name + '.png'))
    rep.append('total %.2f MB of OGG' % (total / 1e6)); print(rep[-1])
    open(os.path.join(outdir, 'report.txt'), 'w').write('\n'.join(rep) + '\n')

def cmd_mixdown(dl, outdir, seqf):
    """A game sequence rendered offline: [{t, track, vol}] music cues (with fades) and [{t, sfx}] takes from sounds/, so the
    balance of music against the game's sounds can be looked at (and its loudness measured)."""
    seq = json.load(open(seqf)); table = json.load(open(os.path.join(OUT, 'music.json')))['tracks']
    T = seq['len']; mix = np.zeros((int(T * SR), 2))
    for c in seq['music']:
        p = os.path.join(ROOT, table[c['track']]['file'])
        x = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True).stdout, np.float32).reshape(-1, 2)
        L = table[c['track']]['loop']; t0, t1 = int(c['t'] * SR), int(c.get('end', T) * SR)
        n = t1 - t0; idx = np.arange(n) + int(c.get('from', 0) * SR)
        if L: idx = idx % int(L[1] * SR)
        idx = idx[idx < len(x)]; y = x[idx] * c.get('vol', 0.7) * table[c['track']]['gain']
        fi, fo = int(c.get('fin', 1) * SR), int(c.get('fout', 1) * SR)
        e = np.ones(len(y)); e[:fi] = np.linspace(0, 1, min(fi, len(y)))[:len(e[:fi])]; e[-fo:] *= np.linspace(1, 0, min(fo, len(y)))[:len(e[-fo:])]
        mix[t0:t0 + len(y)] += y * e[:, None]
    for s in seq.get('sfx', []):
        p = os.path.join(ROOT, 'sounds', s['take'] + '.ogg')
        y = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True).stdout, np.float32).reshape(-1, 2) * s.get('vol', 0.8)
        t0 = int(s['t'] * SR); n = min(len(y), len(mix) - t0); mix[t0:t0 + n] += y[:n]
    os.makedirs(outdir, exist_ok=True); write_wav(os.path.join(outdir, 'mixdown.wav'), mix * 0.9)
    print('mixdown', T, 's', 'loudness %.1f LUFS, peak %.1f dBTP' % ebur128(mix * 0.9))

if __name__ == '__main__':
    a = sys.argv[1:]
    if not a: print(__doc__); sys.exit(0)
    if a[0] == 'render': cmd_render(os.path.abspath(a[1]), a[2:])
    elif a[0] == 'keys': cmd_keys(os.path.abspath(a[1]), a[2], a[3:])
    elif a[0] == 'check': cmd_check(os.path.abspath(a[1]), a[2])
    elif a[0] == 'mixdown': cmd_mixdown(os.path.abspath(a[1]), a[2], a[3])
    else: print(__doc__)
