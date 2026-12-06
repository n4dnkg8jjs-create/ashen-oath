"""The game's sounds.

  python3 tools/bake_sounds.py                 packs sounds/*.ogg into src/sound_data.js (data URIs: the game runs from disk,
                                               where fetch() of files is refused)
  python3 tools/bake_sounds.py build DL        rebuilds sounds/*.ogg from the downloaded CC0 packs (see sounds/CREDITS.md),
                                               unpacked under DL/<pack>/x/, by the RECIPE below, then packs them
  python3 tools/bake_sounds.py report          prints length, peak, loudness of every file in sounds/

Each recipe line cuts one take from a source file, filters it, trims its silences, fades its ends, sets its loudness (the
loudest 50 ms at a fixed level, the peak kept under -1 dBFS, so the variants of one event match), and writes it mono, 32 kHz
Ogg Vorbis. Loops get their tail crossfaded into their head so they repeat without a seam. Needs ffmpeg and numpy.
"""
import base64, glob, json, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
SND = os.path.join(HERE, '..', 'sounds')
OUT = os.path.join(HERE, '..', 'src', 'sound_data.js')
SR = 32000

# name: (pack/path under DL (glob), t0, t1, options)
#   hp/lp: high/low pass (Hz); rate: played at this speed (pitch and length); lvl: dB for the loudest 50 ms (default -12);
#   fade: fade-out seconds (default 12% of the take); max: longest length kept; loop: crossfade seconds (a seamless loop);
#   q: vorbis quality (default 2); keep: an existing file in sounds/ kept as it is (an older take from the same CC0 packs)
RECIPE = {
    # ---- the knight's blade through the air (artisticdude's swishes and RPG pack)
    'swing_1': ('swishes/x/swishes/swish-4.wav', 0, None, dict(hp=120, lvl=-13)),
    'swing_2': ('swishes/x/swishes/swish-6.wav', 0, None, dict(hp=120, lvl=-13)),
    'swing_3': ('swishes/x/swishes/swish-10.wav', 0, None, dict(hp=120, lvl=-13)),
    'swing_4': ('swishes/x/swishes/swish-12.wav', 0, None, dict(hp=120, lvl=-13)),
    'swingH_1': ('rpgpack/x/RPG Sound Pack/battle/swing.wav', 0, None, dict(rate=0.72, hp=60, lvl=-12)),
    'swingH_2': ('rpgpack/x/RPG Sound Pack/battle/swing2.wav', 0, None, dict(rate=0.68, hp=60, lvl=-12)),
    'swingH_3': ('rpgpack/x/RPG Sound Pack/battle/swing3.wav', 0, None, dict(rate=0.75, hp=60, lvl=-12)),
    # ---- what a blow lands with: the edge, the meat, the bone, the spatter
    'slice_1': ('kenney_rpg/x/OGG/knifeSlice.ogg', 0.19, None, dict(hp=900, lvl=-14, max=0.22)),
    'slice_2': ('kenney_rpg/x/OGG/knifeSlice2.ogg', 0.24, None, dict(hp=900, lvl=-14, max=0.22)),
    'slice_3': ('kenney_rpg/x/OGG/chop.ogg', 0, None, dict(hp=300, lvl=-13)),
    'flesh_1': ('wettowel/x/wet_towel_on_body/wet_towel_on_body-04.flac', 0, None, dict(hp=50, lvl=-11, max=0.35)),
    'flesh_2': ('wettowel/x/wet_towel_on_body/wet_towel_on_body-06.flac', 0, None, dict(hp=50, lvl=-11, max=0.35)),
    'flesh_3': ('wettowel/x/wet_towel_on_body/wet_towel_on_body-25.flac', 0, None, dict(hp=50, lvl=-11, max=0.35)),
    'flesh_4': ('wettowel/x/wet_towel_on_body/wet_towel_on_body-26.flac', 0, None, dict(hp=50, lvl=-11, max=0.35)),
    'crunch_1': ('deepbreaks/x/Deep Break 1.wav', 0, None, dict(hp=50, lvl=-11, max=0.7)),
    'crunch_2': ('deepbreaks/x/Deep Break 6.wav', 0, None, dict(hp=50, lvl=-11, max=0.7)),
    'crunch_3': ('deepbreaks/x/Deep Break 9.wav', 0, None, dict(hp=50, lvl=-11, max=0.6)),
    'gore_1': ('wetbreaks/x/Wet Break 2.wav', 0, None, dict(hp=80, lvl=-12, max=0.75)),
    'gore_2': ('wetbreaks/x/Wet Break 4.wav', 0, None, dict(hp=80, lvl=-12, max=0.8)),
    'gore_3': ('wetsquish/x/impsplat/impactsplat03.mp3.flac', 0, None, dict(hp=60, lvl=-12, max=0.8)),
    'gore_4': ('splatter/x/extreme_splatter/crack12.mp3.flac', 0.88, 1.36, dict(hp=60, lvl=-12)),
    'splat_1': ('mud25/x/mud_24.ogg', 0, None, dict(hp=150, lvl=-14)),
    'splat_2': ('mud25/x/mud_11.ogg', 0, None, dict(hp=150, lvl=-14)),
    'splat_3': ('mud25/x/mud_08.ogg', 0, None, dict(hp=150, lvl=-14)),
    'splat_4': ('slime40/x/splash_09.ogg', 0, None, dict(hp=150, lvl=-14)),
    'clang_1': ('swords/x/sword_clash.2.ogg', 0, None, dict(hp=200, lvl=-13, max=0.7)),
    'clang_2': ('swords/x/sword_clash.4.ogg', 0.03, None, dict(hp=200, lvl=-13, max=0.7)),
    'clang_3': ('swords/x/sword_clash.8.ogg', 0.1, None, dict(hp=200, lvl=-13, max=0.7)),
    # ---- the knight: steps on stone (Kenney's boots), grass (Fantozzi's sand), grass and blood, his mail, his roll, his grunts
    'step_1': ('kenney_rpg/x/OGG/footstep02.ogg', 0, None, dict(hp=60, lvl=-13, max=0.24)),
    'step_2': ('kenney_rpg/x/OGG/footstep04.ogg', 0, None, dict(hp=60, lvl=-13, max=0.24)),
    'step_3': ('kenney_rpg/x/OGG/footstep05.ogg', 0, None, dict(hp=60, lvl=-13, max=0.24)),
    'step_4': ('kenney_rpg/x/OGG/footstep06.ogg', 0, None, dict(hp=60, lvl=-13, max=0.24)),
    'step_5': ('kenney_rpg/x/OGG/footstep07.ogg', 0, None, dict(hp=60, lvl=-13, max=0.24)),
    'step_6': ('kenney_rpg/x/OGG/footstep09.ogg', 0, None, dict(hp=60, lvl=-13, max=0.24)),
    'grass_1': ('fantozzi/x/Fantozzi-footsteps/flac/Fantozzi-SandL1.flac', 0, None, dict(hp=90, lp=7000, lvl=-15, max=0.3)),
    'grass_2': ('fantozzi/x/Fantozzi-footsteps/flac/Fantozzi-SandL2.flac', 0, None, dict(hp=90, lp=7000, lvl=-15, max=0.3)),
    'grass_3': ('fantozzi/x/Fantozzi-footsteps/flac/Fantozzi-SandR1.flac', 0, None, dict(hp=90, lp=7000, lvl=-15, max=0.3)),
    'grass_4': ('fantozzi/x/Fantozzi-footsteps/flac/Fantozzi-SandR3.flac', 0, None, dict(hp=90, lp=7000, lvl=-15, max=0.3)),
    'wet_1': ('sfx100v2/x/sfx100v2_footstep_wet_01.ogg', 0, None, dict(hp=90, lvl=-15)),
    'wet_2': ('sfx100v2/x/sfx100v2_footstep_wet_02.ogg', 0, None, dict(hp=90, lvl=-15)),
    'wet_3': ('sfx100v2/x/sfx100v2_footstep_wet_03.ogg', 0, None, dict(hp=90, lvl=-15)),
    'mail_1': ('rpgpack/x/RPG Sound Pack/inventory/chainmail1.wav', 0, 0.3, dict(hp=700, lvl=-16)),
    'mail_2': ('rpgpack/x/RPG Sound Pack/inventory/chainmail2.wav', 0, 0.32, dict(hp=700, lvl=-16)),
    'mail_3': ('rpgpack/x/RPG Sound Pack/inventory/chainmail2.wav', 0.3, 0.7, dict(hp=700, lvl=-16)),
    'mail_4': ('rpgpack/x/RPG Sound Pack/inventory/armor-light.wav', 0, None, dict(hp=500, lvl=-16, max=0.4)),
    'cloth_1': ('rpgpack/x/RPG Sound Pack/inventory/cloth-heavy.wav', 0, None, dict(hp=80, lvl=-14)),
    'cloth_2': ('rpgpack/x/RPG Sound Pack/inventory/cloth.wav', 0, None, dict(hp=80, lvl=-14)),
    'grunt_1': ('creature2/x/human_03.ogg', 0, None, dict(hp=90, lvl=-12)),
    'grunt_2': ('creature2/x/human_07.ogg', 0, None, dict(hp=90, lvl=-12)),
    'grunt_3': ('creature2/x/human_05.ogg', 0, None, dict(hp=90, lvl=-12)),
    # ---- the demons and the beasts
    'growl_1': ('rpgpack/x/RPG Sound Pack/NPC/gutteral beast/mnstr1.wav', 0, None, dict(hp=60, lvl=-12)),
    'growl_2': ('rpgpack/x/RPG Sound Pack/NPC/gutteral beast/mnstr2.wav', 0, None, dict(hp=60, lvl=-12)),
    'growl_3': ('rpgpack/x/RPG Sound Pack/NPC/gutteral beast/mnstr3.wav', 0, None, dict(hp=60, lvl=-12)),
    'growl_4': ('rpgpack/x/RPG Sound Pack/NPC/gutteral beast/mnstr7.wav', 0, None, dict(hp=60, lvl=-12)),
    'growl_5': ('rpgpack/x/RPG Sound Pack/NPC/gutteral beast/mnstr13.wav', 0, None, dict(hp=60, lvl=-12)),
    'growlB_1': ('rpgpack/x/RPG Sound Pack/NPC/giant/giant2.wav', 0, None, dict(hp=40, lvl=-11)),
    'growlB_2': ('rpgpack/x/RPG Sound Pack/NPC/ogre/ogre3.wav', 0, None, dict(hp=40, lvl=-11)),
    'snarl_1': ('snarls/x/monster-snarl-attack.ogg', 3.41, 4.15, dict(hp=120, lvl=-12)),
    'snarl_2': ('snarls/x/monster-snarl-attack.ogg', 5.19, 5.97, dict(hp=120, lvl=-12)),
    'snarl_3': ('snarls/x/monster-snarl-attack.ogg', 8.78, 9.79, dict(hp=120, lvl=-12, max=0.8)),
    'shriek_1': ('rd_creature/scream_01.ogg', 0, None, dict(hp=200, lvl=-13)),
    'shriek_2': ('rd_creature/scream_02.ogg', 0, None, dict(hp=200, lvl=-13)),
    'die_1': ('creature2/x/die_01.ogg', 0, None, dict(hp=80, lvl=-12)),
    'die_2': ('creature2/x/die_02.ogg', 0, None, dict(hp=80, lvl=-12)),
    'die_3': ('creature2/x/die_03.ogg', 0, None, dict(hp=60, lvl=-12)),
    'roar_1': ('troll/x/troll-roars_0.ogg', 1.86, 2.95, dict(hp=40, lvl=-10)),
    'roar_2': ('troll/x/troll-roars_0.ogg', 0.02, 1.05, dict(hp=40, lvl=-10)),
    'roar_3': ('deeproar/x/monster_roar.wav', 0.1, 3.6, dict(hp=30, lvl=-10, fade=1.2)),
    # ---- the blobs and the rot: retching, spitting, squelching, the whip of a tentacle
    'retch_1': ('rd_creature/burp_01.ogg', 0, None, dict(rate=0.8, hp=50, lvl=-12)),
    'retch_2': ('rd_creature/burp_02.ogg', 0, None, dict(rate=0.78, hp=50, lvl=-12)),
    'spit_1': ('rd_creature/spit_01.ogg', 0, None, dict(hp=100, lvl=-13)),
    'spit_2': ('rd_creature/spit_02.ogg', 0, None, dict(hp=100, lvl=-13)),
    'spit_3': ('rd_creature/spit_03.ogg', 0, None, dict(hp=100, lvl=-13)),
    'pour_1': ('slime40/x/splash_04.ogg', 0, None, dict(hp=60, lvl=-13)),
    'pour_2': ('mud25/x/mud_18.ogg', 0, None, dict(hp=60, lvl=-13)),
    'pour_3': ('mud25/x/mud_03.ogg', 0, None, dict(hp=60, lvl=-13)),
    'squelch_1': ('slime40/x/slime_16.ogg', 0, None, dict(hp=80, lvl=-13)),
    'squelch_2': ('slime40/x/slime_04.ogg', 0, None, dict(hp=80, lvl=-13)),
    'squelch_3': ('creature2/x/slime_07.ogg', 0, None, dict(hp=80, lvl=-13)),
    'crack_1': ('metalwood100/x/wood_cracking_04.ogg', 0, None, dict(hp=900, lvl=-12, max=0.2)),
    'crack_2': ('metalwood100/x/wood_cracking_02.ogg', 0, None, dict(hp=900, lvl=-12, max=0.2)),
    # ---- traps
    'shing_1': ('rpgpack/x/RPG Sound Pack/battle/sword-unsheathe2.wav', 0, None, dict(hp=400, lvl=-14)),
    'shing_2': ('rpgpack/x/RPG Sound Pack/battle/sword-unsheathe4.wav', 0, None, dict(hp=400, lvl=-14)),
    'latch': ('kenney_rpg/x/OGG/metalLatch.ogg', 0, None, dict(hp=300, lvl=-14)),
    'flame_1': ('catchfire/x/flame_0.ogg', 0, None, dict(hp=50, lvl=-12)),
    'flame_2': ('firestaff/x/*/Wavs/LEGIT_FIR_Fire_Staff 11-Audio.wav', 0, 2.0, dict(hp=100, lvl=-12, max=0.9, fade=0.4)),
    'flame_3': ('firestaff/x/*/Wavs/LEGIT_FIR_Fire_Staff 14-Audio.wav', 0, 3.0, dict(hp=100, lvl=-12, max=1.4, fade=0.5)),
    'fire_loop': ('firecrackle/x/fire-1_0.ogg', 0, None, dict(hp=120, lvl=-16, loop=0.25, q=1)),
    'grind_1': ('stonedoor/x/stone_door.ogg', 0, None, dict(hp=35, lvl=-11)),
    'grind_2': ('boulder/x/move_boulder_0.ogg', 0, None, dict(hp=35, lvl=-11)),
    'stone_1': ('boulder/x/boulder_drop_0.ogg', 0, None, dict(hp=30, lvl=-10)),
    'stone_2': ('rockbreak/x/rock_break_0.ogg', 0, None, dict(hp=40, lvl=-11)),
    'rock_1': ('break75/x/bfh1_rock_falling_02.ogg', 0, None, dict(hp=60, lvl=-13)),
    'rock_2': ('break75/x/bfh1_rock_falling_06.ogg', 0, None, dict(hp=60, lvl=-13)),
    'rock_3': ('break75/x/bfh1_rock_hit_01.ogg', 0, None, dict(hp=60, lvl=-13)),
    'cavein': ('cavein/x/cave_in_-_starninjas_0.ogg', 0, None, dict(hp=35, lvl=-11, fade=1.0)),
    'iron_1': ('clangs/x/clang - Marker #10.wav', 0, 2.6, dict(hp=40, lvl=-10, fade=1.6)),
    'iron_2': ('clangs/x/clang - Marker #11.wav', 0, 2.2, dict(hp=40, lvl=-10, fade=1.4)),
    'winch': ('winch/x/winch - Region #1.wav', 0, None, dict(hp=120, lvl=-13)),
    'unlock': ('doorlock/x/DoorLockSounds/UnlockDoor.ogg', 0, None, dict(hp=260, lvl=-13)),
    'irondoor': ('irondoor/x/iron_door_0.ogg', 0, None, dict(hp=60, lvl=-12)),
    'creak_1': ('kenney_rpg/x/OGG/creak1.ogg', 0, None, dict(hp=150, lvl=-14)),
    'creak_2': ('kenney_rpg/x/OGG/creak2.ogg', 0, None, dict(hp=150, lvl=-14)),
    'lid': ('metalwood100/x/wood_close_01.ogg', 0, None, dict(hp=60, lvl=-12)),
    'crate_1': ('metalwood100/x/wood_breaking_01.ogg', 0, None, dict(hp=70, lvl=-11)),
    'crate_2': ('metalwood100/x/wood_breaking_02.ogg', 0, None, dict(hp=70, lvl=-11)),
    'crate_3': ('woodcrack/x/wood_impact/crack10.mp3.flac', 0, None, dict(hp=60, lvl=-11, max=0.9)),
    'keys': ('metalwood100/x/keys_02.ogg', 0, None, dict(hp=300, lvl=-14)),
    'pick_1': ('rpgpack/x/RPG Sound Pack/inventory/metal-small1.wav', 0, None, dict(hp=300, lvl=-15)),
    'pick_2': ('rpgpack/x/RPG Sound Pack/inventory/metal-small3.wav', 0, None, dict(hp=300, lvl=-15)),
    'gulp': ('rpgpack/x/RPG Sound Pack/inventory/bubble.wav', 0, None, dict(hp=100, lvl=-14)),
    'page': ('kenney_rpg/x/OGG/bookFlip2.ogg', 0, None, dict(hp=300, lvl=-16)),
    'tome': ('kenney_rpg/x/OGG/bookPlace1.ogg', 0, None, dict(hp=80, lvl=-13)),
    'dark_1': ('darkmagic/x/dark_magic/fout-02.flac', 0, None, dict(hp=60, lvl=-13)),
    'dark_2': ('darkmagic/x/dark_magic/fout-01.flac', 0, 1.8, dict(hp=60, lvl=-13, fade=0.6)),
    'click': ('kenney_ui/x/Audio/select_002.ogg', 0, None, dict(hp=200, lvl=-16)),
    'thunk': ('kenney_ui/x/Audio/drop_002.ogg', 0, None, dict(hp=100, lp=3000, lvl=-15)),
    'gong': ('rd_sfx100/gong_02.ogg', 0, None, dict(rate=0.5, hp=30, lvl=-11, fade=0.9)),
    # ---- the dungeon itself: the bed, the drips, the far rumbles
    'amb_bed': ('dungeon_amb/x/dungeon_ambient_1_0.ogg', 0.5, 14.5, dict(hp=30, lp=6000, lvl=-20, loop=2.0, q=1)),
    'drip_1': ('drips/x/atmosbasement.mp3_.flac', 0.97, 2.15, dict(hp=300, lvl=-15)),
    'drip_2': ('drips/x/atmosbasement.mp3_.flac', 2.23, 3.08, dict(hp=300, lvl=-15)),
    'drip_3': ('drips/x/atmosbasement.mp3_.flac', 7.70, 9.31, dict(hp=300, lvl=-15)),
    'rumble': ('rumblefx/x/rumble.wav', 4.0, 10.0, dict(hp=25, lp=400, lvl=-12, fade=2.5)),
    # older takes from rubberduck's packs, kept (normalised once, to mono 32 kHz at -12 dB)
    'cast': (None, 0, None, dict(keep='cast.ogg')), 'heal': (None, 0, None, dict(keep='heal.ogg')),
    'pickup': (None, 0, None, dict(keep='pickup.ogg')), 'slam': (None, 0, None, dict(keep='slam.ogg')), 'chest': (None, 0, None, dict(keep='chest.ogg')), 'die': (None, 0, None, dict(keep='die.ogg')),
    'growl': (None, 0, None, dict(keep='growl.ogg')),
}


def load(path, t0=0, t1=None, af=None, sr=SR):
    import numpy as np
    cmd = ['ffmpeg', '-v', 'error', '-ss', str(t0)] + (['-to', str(t1)] if t1 else []) + ['-i', path, '-ac', '1']
    if af: cmd += ['-af', af]
    r = subprocess.run(cmd + ['-ar', str(sr), '-f', 'f32le', '-'], capture_output=True, check=True)
    return np.frombuffer(r.stdout, dtype=np.float32).astype('float64')


def shape(x, o, sr=SR):
    import numpy as np
    if not len(x): raise ValueError('empty take')
    hop = int(sr * 0.005); n = len(x) // hop
    env = np.sqrt((x[:n * hop].reshape(n, hop) ** 2).mean(1) + 1e-12)
    if not o.get('loop'):                                   # silences off both ends (-50 dB under the loudest 5 ms), 5 ms kept before
        on = np.where(env > env.max() * 10 ** (-50 / 20))[0]
        a = max(0, on[0] * hop - hop); b = min(len(x), (on[-1] + 2) * hop); x = x[a:b]
        if o.get('max'): x = x[:int(o['max'] * sr)]
        fi = int(0.003 * sr); fo = int(min(len(x) * 0.5, o.get('fade', max(0.02, len(x) / sr * 0.12)) * sr))
        x[:fi] *= np.linspace(0, 1, fi) ** 2
        x[-fo:] *= np.cos(np.linspace(0, np.pi / 2, fo)) ** 2
    else:                                                   # a loop: the last X seconds crossfaded (equal power) over the first X
        X = int(o['loop'] * sr); L = len(x) - X; t = np.linspace(0, np.pi / 2, X)
        y = x[:L].copy(); y[:X] = x[:X] * np.sin(t) + x[L:L + X] * np.cos(t); x = y
    w = int(sr * 0.05); n = max(1, len(x) // (w // 2) - 1)  # loudness: the loudest 50 ms window (half-overlapped)
    loud = max(np.sqrt((x[i * w // 2:i * w // 2 + w] ** 2).mean()) for i in range(n))
    g = 10 ** (o.get('lvl', -12) / 20) / max(loud, 1e-9)
    g = min(g, 10 ** (-1 / 20) / max(np.abs(x).max(), 1e-9))
    return x * g


def build(dl):
    import numpy as np, tempfile, wave
    done = 0
    for name, (src, t0, t1, o) in RECIPE.items():
        out = os.path.join(SND, name + '.ogg')
        if o.get('keep'):
            if not os.path.exists(os.path.join(SND, o['keep'])): print('MISSING kept file', o['keep'])
            continue
        hits = glob.glob(os.path.join(dl, src))
        if not hits: print('MISSING', name, src); continue
        af = []
        if o.get('rate'): af.append('asetrate=%d,aresample=%d' % (int(SR * o['rate']), SR))
        if o.get('hp'): af.append('highpass=f=%d:poles=2' % o['hp'])
        if o.get('lp'): af.append('lowpass=f=%d:poles=2' % o['lp'])
        x = shape(load(hits[0], t0, t1, ','.join(af) or None), o)
        pcm = (np.clip(x, -1, 1) * 32767).astype('<i2').tobytes()
        with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as f: tmp = f.name
        with wave.open(tmp, 'wb') as wv: wv.setnchannels(1); wv.setsampwidth(2); wv.setframerate(SR); wv.writeframes(pcm)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', tmp, '-c:a', 'libvorbis', '-q:a', str(o.get('q', 2)), '-ar', str(SR), '-ac', '1', out], check=True)
        os.unlink(tmp); done += 1
    print(done, 'built')


def report():
    import numpy as np
    for f in sorted(glob.glob(os.path.join(SND, '*.ogg'))):
        x = load(f, sr=SR); w = int(SR * 0.05)
        loud = max((np.sqrt((x[i:i + w] ** 2).mean()) for i in range(0, max(1, len(x) - w), w // 2)), default=0)
        print('%-14s %5.2fs  peak %6.1f dBFS  loudest50ms %6.1f dBFS  %5.1f KB' % (os.path.basename(f)[:-4], len(x) / SR, 20 * np.log10(np.abs(x).max() + 1e-9), 20 * np.log10(loud + 1e-9), os.path.getsize(f) / 1024))


def pack():
    out = {}
    for f in sorted(glob.glob(os.path.join(SND, '*.ogg'))):
        out[os.path.splitext(os.path.basename(f))[0]] = 'data:audio/ogg;base64,' + base64.b64encode(open(f, 'rb').read()).decode()
    open(OUT, 'w').write('window.SOUND_DATA = ' + json.dumps(out) + ';\n')
    print(len(out), 'sounds', os.path.getsize(OUT) // 1024, 'KB')


if __name__ == '__main__':
    if len(sys.argv) > 2 and sys.argv[1] == 'build': build(sys.argv[2]); pack()
    elif len(sys.argv) > 1 and sys.argv[1] == 'report': report()
    else: pack()
