"""The game's sounds.

  python3 tools/bake_sounds.py                 packs sounds/*.ogg into src/sound_data.js (data URIs: the game runs from disk,
                                               where fetch() of files is refused)
  python3 tools/bake_sounds.py build DL [names]   rebuilds sounds/*.ogg from the downloaded CC0 packs (see sounds/CREDITS.md),
                                               unpacked under DL/<pack>/x/, by the RECIPE below, then packs them
  python3 tools/bake_sounds.py report          prints length, peak, loudness of every file in sounds/
  python3 tools/bake_sounds.py design [names]  renders the designed takes (DESIGN below: the beam, the thrum, the well, coins,
                                               links, breaths, the heartbeat) from numpy alone, then packs
  python3 tools/bake_sounds.py mix DL [names]  renders the mixed takes (MIX below: the crumbling wall's knocks, cracks and fall),
                                               designed in numpy round CC0 recordings from DL, then packs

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
    # ---- the knight hurt (batch 4): short pained grunts, bigger ones for heavy blows, his armour struck, the body thud
    'kgrunt_1': ('fs_hurtgrunt/x/128227_*', 2.19, 2.48, dict(hp=80, lvl=-12)),
    'kgrunt_2': ('fs_hurtgrunt/x/128227_*', 8.76, 9.16, dict(hp=80, lvl=-12)),
    'kgrunt_3': ('fs_hurtgrunt/x/128227_*', 1.19, 1.62, dict(hp=80, lvl=-12)),
    'kgrunt_4': ('fs_hurtgrunt/x/128227_*', 4.15, 4.43, dict(hp=80, lvl=-12)),
    'kgrunt_5': ('fs_hurtgrunt/x/128227_*', 9.86, 10.14, dict(hp=80, lvl=-12)),
    'kgrunt_6': ('fs_fossy/x/464678_*', 0, None, dict(hp=70, lvl=-12)),
    'kgrunt_7': ('fs_fossy/x/464679_*', 0, None, dict(hp=70, lvl=-12)),
    'kgrunt_8': ('fs_fossy/x/464685_*', 0, None, dict(hp=70, lvl=-12)),
    'kpain_1': ('emopain/x/*Huuurh*', 0, None, dict(hp=80, lvl=-11)),
    'kpain_2': ('emopain/x/*Urggh*', 0, None, dict(hp=80, lvl=-11)),
    'kpain_3': ('fs_hurtgrunt/x/610998_*', 19.27, 20.2, dict(hp=80, lvl=-11, fade=0.35)),
    'kpain_4': ('fs_hurtgrunt/x/610998_*', 12.66, 13.6, dict(hp=80, lvl=-11, fade=0.35)),
    'armour_1': ('metal27/x/*/dull_metal_collision_01_*', 0, None, dict(hp=150, lvl=-12, max=0.35)),
    'armour_2': ('metal27/x/*/dull_metal_collision_04_*', 0, None, dict(hp=150, lvl=-12, max=0.35)),
    'armour_3': ('metal27/x/*/dull_metal_collision_06_*', 0, None, dict(hp=150, lvl=-12, max=0.35)),
    'armour_4': ('metal27/x/*/dull_metal_collision_09_*', 0, None, dict(hp=150, lvl=-12, max=0.35)),
    'armour_5': ('metal27/x/*/dull_metal_collision_13_*', 0, None, dict(hp=150, lvl=-12, max=0.4)),
    'thud_1': ('combat150/x/01_combat_melee/impact_punch_heavy_000_*', 0, None, dict(hp=35, lvl=-10, max=0.45)),
    'thud_2': ('combat150/x/01_combat_melee/impact_punch_heavy_001_*', 0, None, dict(hp=35, lvl=-10, max=0.45)),
    'thud_3': ('combat150/x/01_combat_melee/impact_punch_heavy_002_*', 0, None, dict(hp=35, lvl=-10, max=0.45)),
    'thud_4': ('combat150/x/01_combat_melee/impact_punch_heavy_003_*', 0, None, dict(hp=35, lvl=-10, max=0.45)),
    # ---- the books: the cover, the pages, the leather
    'bkopen': ('kenney_rpg/x/OGG/bookOpen.ogg', 0, None, dict(hp=80, lvl=-13)),
    'bkclose_1': ('kenney_rpg/x/OGG/bookClose.ogg', 0, None, dict(hp=70, lvl=-12)),
    'bkclose_2': ('kenney_rpg/x/OGG/bookPlace2.ogg', 0, None, dict(hp=70, lvl=-12)),
    'flip_1': ('bookflips/x/book_flip.4.ogg', 0, None, dict(hp=300, lp=9000, lvl=-17, max=0.6)),
    'flip_2': ('bookflips/x/book_flip.6.ogg', 0, None, dict(hp=300, lp=9000, lvl=-17, max=0.6)),
    'flip_3': ('bookflips/x/book_flip.8.ogg', 0, None, dict(hp=300, lp=9000, lvl=-17, max=0.6)),
    'flip_4': ('bookflips/x/book_flip.5.ogg', 0, None, dict(hp=300, lp=9000, lvl=-17, max=0.6)),
    'leather_1': ('fs_leather/x/501015_*', 0.42, 1.25, dict(hp=120, lvl=-15)),
    'leather_2': ('fs_leather/x/536187_*', 5.95, 6.9, dict(hp=120, lvl=-15)),
    # ---- the Book of Thorns: the floor cracking, the stone giving, a thorn through meat
    'rupture_1': ('fs_stonecrack/x/703247_*', 0, 2.0, dict(hp=40, lvl=-10, fade=0.8)),
    'rupture_2': ('fs_stonecrack/x/703248_*', 0, 2.2, dict(hp=40, lvl=-10, fade=0.8)),
    'scrack_1': ('fs_groundcrack/x/157804_*', 0.24, 0.6, dict(hp=120, lvl=-12)),
    'scrack_2': ('fs_stonecrack/x/866169_*', 0.5, 0.8, dict(hp=120, lvl=-12)),
    'scrack_3': ('fs_stonecrack/x/398806_*', 0.13, 0.52, dict(hp=120, lvl=-12)),
    'scrack_4': ('fs_stonecrack/x/398806_*', 1.05, 1.48, dict(hp=120, lvl=-12)),
    'crackle': ('fs_stonecrack/x/398806_*', 5.28, 6.27, dict(hp=150, lvl=-13, fade=0.3)),
    'skewer_1': ('fs_stab/x/395373_*', 0.2, 0.6, dict(hp=90, lvl=-12)),
    'skewer_2': ('fs_stab/x/403532_*', 1.72, 1.86, dict(hp=90, lvl=-12)),
    'skewer_3': ('fs_stab/x/403532_*', 5.46, 5.62, dict(hp=90, lvl=-12)),
    'skewer_4': ('fs_stab/x/757508_*', 0.29, 0.5, dict(hp=90, lvl=-12)),
    # ---- the Book of Chains: the rattle, the snap
    'chain_1': ('fs_chain/x/536737_*', 0.07, 0.82, dict(hp=200, lvl=-13)),
    'chain_2': ('fs_chain2/x/561756_*', 0.02, 0.95, dict(hp=200, lvl=-13, fade=0.3)),
    'chain_3': ('fs_chain2/x/347820_*', 0.05, 0.32, dict(hp=200, lvl=-13)),
    'chain_4': ('fs_chain2/x/347820_*', 0.53, 0.84, dict(hp=200, lvl=-13)),
    'chain_5': ('fs_chain2/x/347820_*', 3.35, 3.68, dict(hp=200, lvl=-13)),
    'chain_6': ('fs_chain/x/401622_*', 6.22, 6.8, dict(hp=200, lvl=-13)),
    'snap_1': ('fs_snap/x/518731_*', 0.15, 0.32, dict(hp=300, lvl=-12)),
    'snap_2': ('fs_snap/x/518731_*', 0.73, 0.9, dict(hp=300, lvl=-12)),
    'snap_3': ('fs_snap/x/518731_*', 2.84, 3.1, dict(hp=300, lvl=-12)),
    # ---- the rot's whip: real whip cracks (G.Lamont, JayRom01, SciFiSounds)
    'whip_1': ('fs_whip/x/118068_*', 1.55, 1.8, dict(hp=200, lvl=-11)),
    'whip_2': ('fs_whip/x/118068_*', 3.53, 3.8, dict(hp=200, lvl=-11)),
    'whip_3': ('fs_whip/x/118068_*', 9.55, 9.8, dict(hp=200, lvl=-11)),
    'whip_4': ('fs_whip/x/615761_*', 0.03, 0.47, dict(hp=200, lvl=-11)),
    'whip_5': ('fs_whip/x/529925_*', 0.05, 0.41, dict(hp=200, lvl=-11)),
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


# ---------------------------------------------------------------- designed takes (numpy): the beam, the thrum, the well, the
# heartbeat, coins and falling links, breaths. Each returns a mono float array at SR; loops are built circularly (every noise
# band filtered over the whole period by FFT, every tone and LFO a whole number of cycles), so they repeat without a seam.
def _np():
    import numpy as np
    return np


def band(x, lo=None, hi=None, order=2):            # zero-phase Butterworth-shaped band (circular over the array)
    np = _np(); X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR); g = np.ones_like(f)
    if lo: g *= 1 / np.sqrt(1 + (lo / np.maximum(f, 1e-3)) ** (2 * order))
    if hi: g *= 1 / np.sqrt(1 + (f / hi) ** (2 * order))
    return np.fft.irfft(X * g, len(x))


def lfo(N, rate, seed, depth=1.0):                 # a smooth random wander, periodic over N samples (0 mean, ~unit size)
    np = _np(); r = np.random.default_rng(seed); X = np.zeros(N // 2 + 1, complex); k = max(1, int(rate * N / SR))
    X[1:k + 1] = r.normal(size=k) + 1j * r.normal(size=k); y = np.fft.irfft(X, N); return y / (np.abs(y).max() + 1e-9) * depth


def crackles(N, per_s, seed, lo=1200, hi=7000, dec=(0.002, 0.009), circ=True, env=None):
    np = _np(); r = np.random.default_rng(seed); y = np.zeros(N); n = int(per_s * N / SR)
    for _ in range(n):
        at = int(r.integers(0, N)); L = int(SR * 0.03); d = r.uniform(*dec); a = 10 ** r.uniform(-1.3, 0)
        if env is not None: a *= env[at]
        g = r.normal(size=L) * np.exp(-np.arange(L) / (d * SR)) * a
        idx = (at + np.arange(L)) % N if circ else np.arange(at, min(N, at + L))
        y[idx] += g[:len(idx)]
    return band(y, lo, hi)


def sweep(N, f0, f1, curve='exp'):                 # a phase for a tone gliding f0 -> f1 over N samples
    np = _np(); t = np.linspace(0, 1, N); f = f0 * (f1 / f0) ** t if curve == 'exp' else f0 + (f1 - f0) * t
    return 2 * np.pi * np.cumsum(f) / SR


def decay(N, a, d, sus=0.0):
    np = _np(); t = np.arange(N) / SR; e = np.where(t < a, t / max(a, 1e-4), np.exp(-(t - a) / d)); return np.maximum(e, sus * (t >= a))


def nrm(x, pk=0.9):
    np = _np(); return x / (np.abs(x).max() + 1e-9) * pk


def _beam_core(N, seed, hum=False):
    np = _np(); t = np.arange(N) / SR; T = N / SR; r = np.random.default_rng(seed)
    q = lambda f: round(f * T) / T                                      # a frequency with a whole number of cycles in the loop
    drone = np.zeros(N)
    for k in range(1, 13):                                              # a buzzing fundamental at A1, slowly beating partials
        f = q(55 * k + r.choice([-1, 0, 1]) / T * (k > 1)); drone += np.sin(2 * np.pi * f * t + r.uniform(0, 6.3)) / k ** 1.15
    drone += 0.35 * sum(np.sin(2 * np.pi * q(82.5 * k) * t + r.uniform(0, 6.3)) / k ** 1.5 for k in range(1, 6))
    drone = band(drone, 70 if not hum else 95, 1400 if not hum else 800) * (1 + 0.18 * np.sin(2 * np.pi * q(1.5) * t))
    roar = band(r.normal(size=N), 160, 1100, 2) * (0.65 + 0.35 * lfo(N, 4, seed + 1))
    hiss = band(r.normal(size=N), 2600, 9000, 2) * (0.5 + 0.5 * np.clip(lfo(N, 9, seed + 2) + 0.3, 0, 1.2))
    sizz = crackles(N, 34, seed + 3, 1500, 8000)
    pop = crackles(N, 6, seed + 4, 300, 3000, dec=(0.004, 0.02))
    vib = 2 * np.pi * q(220) * t + 0.6 * np.sin(2 * np.pi * q(5.5) * t)
    shim = (np.sin(vib) + 0.6 * np.sin(2 * vib + 0.4) + 0.3 * np.sin(3 * vib)) * (0.6 + 0.4 * np.sin(2 * np.pi * q(0.75) * t))
    if hum:
        air = band(r.normal(size=N), 800, 3000, 2)
        return nrm(drone) * 1.0 + nrm(shim) * 0.22 + nrm(air) * 0.05 + nrm(roar) * 0.12
    x = nrm(drone) * 0.9 + nrm(roar) * 0.55 + nrm(hiss) * 0.16 + nrm(sizz) * 0.32 + nrm(pop) * 0.35 + nrm(shim) * 0.14
    x = np.tanh(1.6 * nrm(x)) / np.tanh(1.6)                           # burnt: a little grit on the top
    return x


def d_beam_loop():
    return _beam_core(int(SR * 4.0), 11)


def d_beam_hum():
    return _beam_core(int(SR * 3.0), 23, hum=True)


def d_beamon():                                     # the beam catching: a whine winding up, a whump of ignition, a crackle off it
    np = _np(); N = int(SR * 0.75); r = np.random.default_rng(5); t = np.arange(N) / SR; ig = int(SR * 0.16)
    whine = np.sin(sweep(N, 140, 900)) * np.clip(t / 0.16, 0, 1) ** 2 * np.exp(-np.maximum(0, t - 0.16) / 0.05)
    rush = band(r.normal(size=N), 500, 5000) * np.clip(t / 0.16, 0, 1) ** 3 * np.exp(-np.maximum(0, t - 0.16) / 0.09)
    thump = np.zeros(N); L = N - ig; thump[ig:] = np.sin(sweep(L, 110, 38)) * decay(L, 0.004, 0.11)
    blast = np.zeros(N); blast[ig:] = band(r.normal(size=L), 200, 7000) * decay(L, 0.002, 0.07)
    tail = crackles(N, 60, 7, 1500, 8000, circ=False) * np.clip((t - ig / SR) / 0.02, 0, 1) * np.exp(-np.maximum(0, t - 0.2) / 0.18)
    body = _beam_core(N, 11) * np.clip((t - 0.16) / 0.05, 0, 1) * np.exp(-np.maximum(0, t - 0.3) / 0.2)
    return nrm(whine) * 0.25 + nrm(rush) * 0.35 + nrm(thump) * 0.9 + nrm(blast) * 0.55 + nrm(tail) * 0.35 + nrm(body) * 0.5


def d_beamoff():                                    # it shuts with a hot snap: a crack, a falling hiss, the drone dropping away
    np = _np(); N = int(SR * 0.7); r = np.random.default_rng(9); t = np.arange(N) / SR
    snap = band(r.normal(size=N), 1500, 12000) * decay(N, 0.0005, 0.012)
    crack = band(r.normal(size=N), 300, 4000) * decay(N, 0.001, 0.035)
    hiss = band(r.normal(size=N), 3000, 10000) * decay(N, 0.003, 0.18)
    tick = crackles(N, 50, 3, 1500, 8000, circ=False) * np.exp(-t / 0.15)
    drop = np.sin(sweep(N, 220, 45)) * decay(N, 0.003, 0.16)
    thoom = np.sin(sweep(N, 75, 32)) * decay(N, 0.004, 0.22)
    return nrm(snap) * 0.8 + nrm(crack) * 0.6 + nrm(hiss) * 0.3 + nrm(tick) * 0.3 + nrm(drop) * 0.25 + nrm(thoom) * 0.7


def d_sear(seed):                                   # flesh crossing the beam: a spitting sizzle
    np = _np(); N = int(SR * 0.38); r = np.random.default_rng(seed); t = np.arange(N) / SR
    e = decay(N, 0.006, 0.12)
    fizz = band(r.normal(size=N), 2500, 9000) * e
    spit = crackles(N, 140, seed, 1200, 7000, circ=False, env=e)
    fry = band(r.normal(size=N), 400, 1600) * decay(N, 0.004, 0.06) * (0.6 + 0.4 * np.sign(np.sin(2 * np.pi * 37 * t)))
    return nrm(fizz) * 0.45 + nrm(spit) * 0.8 + nrm(fry) * 0.4


def d_thrum(seed):                                  # the deep sound of a book of power opening: an organ-like swell low down
    np = _np(); N = int(SR * 1.1); r = np.random.default_rng(seed); t = np.arange(N) / SR; f0 = 56 + seed % 3 * 3
    ph = sweep(N, f0 * 1.05, f0 * 0.94); body = sum(np.sin(k * ph + r.uniform(0, 6)) / k ** 1.3 for k in range(1, 7))
    env = np.clip(t / 0.07, 0, 1) * np.exp(-t / 0.42)
    whomp = band(r.normal(size=N), 40, 300) * decay(N, 0.02, 0.12)
    shim = np.sin(sweep(N, f0 * 8, f0 * 7.6)) * np.exp(-t / 0.3) * np.clip(t / 0.05, 0, 1)
    return nrm(band(body, 50, 900) * env) * 0.9 + nrm(band(whomp, 60, None)) * 0.3 + nrm(shim) * 0.1


def d_well():                                       # the Book of Weight: the world groaning in toward a point for a second and a half
    np = _np(); N = int(SR * 1.75); r = np.random.default_rng(31); t = np.arange(N) / SR
    sub = np.sin(sweep(N, 82, 44)) * (0.75 + 0.25 * np.sin(2 * np.pi * np.cumsum(6.5 - 3.5 * t / 1.75) / SR)) * np.clip(t / 0.08, 0, 1) * np.clip((1.75 - t) / 0.25, 0, 1)
    groan = np.zeros(N)
    for k, f in enumerate([92, 131, 177]):          # metal straining: slow inharmonic tones bending down
        groan += np.sin(sweep(N, f, f * 0.72) + 0.8 * np.sin(2 * np.pi * (3 + k) * t)) * (0.5 + 0.5 * np.sin(np.pi * t / 1.75)) / (k + 1)
    suck = np.zeros(N); seg = 64
    nz = r.normal(size=N)
    for i in range(0, N, N // seg):                 # air pulled inward: a noise band sliding down as it swells
        j = min(N, i + N // seg); fc = 3200 * (0.12 ** (i / N)); suck[i:j] = band(nz, fc * 0.6, fc * 1.6)[i:j]
    suck *= (t / 1.75) ** 1.5
    grit = crackles(N, 30, 32, 200, 2500, circ=False, dec=(0.005, 0.03)) * (0.3 + t / 1.75)
    return nrm(band(sub, 40, None)) * 0.38 + nrm(band(groan, 60, 900)) * 0.6 + nrm(suck) * 0.45 + nrm(grit) * 0.35


def d_heart():                                      # one beat: lub-dub, felt more than heard
    np = _np(); N = int(SR * 0.55); x = np.zeros(N)
    for at, f, a in [(0.0, 58, 1.0), (0.24, 50, 0.7)]:
        i = int(at * SR); L = N - i; x[i:] += np.sin(sweep(L, f * 1.3, f * 0.8)) * decay(L, 0.008, 0.06) * a
    return band(x, 25, 180)


def d_coin(seed, strikes=2):                         # coin on coin: a few bright inharmonic partials, short, two touches
    np = _np(); r = np.random.default_rng(seed); N = int(SR * 0.55); x = np.zeros(N)
    at = 0
    for s_ in range(strikes):
        f0 = r.uniform(2300, 3400); i = int(at * SR); L = N - i; t = np.arange(L) / SR
        for k, rr_ in enumerate([1, 1.52, 2.27, 2.81, 3.47, 4.12]):
            x[i:] += np.sin(2 * np.pi * f0 * rr_ * t + r.uniform(0, 6)) * np.exp(-t / r.uniform(0.05, 0.28) * (1 + k * 0.25)) * r.uniform(0.3, 1) / (1 + k * 0.4) * (1 if s_ == 0 else 0.55)
        x[i:i + 64] += r.normal(size=min(64, L)) * np.exp(-np.arange(min(64, L)) / 10) * 0.4
        at += r.uniform(0.02, 0.06)
    return band(x, 1200, 13000)


def d_coins(seed):                                   # a handful: a spill of touches
    np = _np(); r = np.random.default_rng(seed); N = int(SR * 0.7); x = np.zeros(N)
    for k in range(8):
        y = d_coin(seed * 13 + k, 1); i = int(r.uniform(0, 0.28) * SR); L = min(len(y), N - i); x[i:i + L] += y[:L] * r.uniform(0.4, 1)
    return x


def d_tink(seed):                                    # an iron link dropping on stone: a dull ping and a tap
    np = _np(); r = np.random.default_rng(seed); N = int(SR * 0.3); t = np.arange(N) / SR; f0 = r.uniform(1100, 2100); x = np.zeros(N)
    for k, q in enumerate([1, 1.6, 2.4, 3.3]):
        x += np.sin(2 * np.pi * f0 * q * t) * np.exp(-t / r.uniform(0.03, 0.09) * (1 + k * 0.4)) / (k + 1)
    x += band(r.normal(size=N), 300, 3000) * decay(N, 0.0005, 0.006) * 0.8
    return x


def d_breath(seed, out=True):                        # a hard breath through the helm: shaped noise, two formants
    np = _np(); r = np.random.default_rng(seed); N = int(SR * (0.5 if out else 0.4)); t = np.arange(N) / SR; nz = r.normal(size=N)
    f1, f2 = (620, 1150) if out else (480, 1500)
    x = band(nz, f1 * 0.8, f1 * 1.2, 3) + 0.6 * band(nz, f2 * 0.85, f2 * 1.15, 3) + 0.08 * band(nz, 2500, 5000)
    e = np.sin(np.pi * np.clip(t / (N / SR), 0, 1)) ** (0.8 if out else 1.5)
    if out: e *= np.exp(-t / 0.35) * (1 + 2 * np.exp(-t / 0.04))
    return band(x * e, 250, 3200)


DESIGN = {
    'beam_loop': (d_beam_loop, dict(lvl=-15, loop=1)), 'beam_hum': (d_beam_hum, dict(lvl=-18, loop=1)),
    'beamon': (d_beamon, dict(lvl=-11)), 'beamoff': (d_beamoff, dict(lvl=-11)),
    **{'sear_%d' % k: ((lambda k=k: d_sear(40 + k)), dict(lvl=-13)) for k in range(1, 5)},
    **{'thrum_%d' % k: ((lambda k=k: d_thrum(k)), dict(lvl=-12)) for k in range(1, 3)},
    'well': (d_well, dict(lvl=-11)), 'heart': (d_heart, dict(lvl=-12)),
    **{'coin_%d' % k: ((lambda k=k: d_coin(100 + k)), dict(lvl=-15)) for k in range(1, 7)},
    **{'coins_%d' % k: ((lambda k=k: d_coins(200 + k)), dict(lvl=-15)) for k in range(1, 3)},
    **{'tink_%d' % k: ((lambda k=k: d_tink(300 + k)), dict(lvl=-15)) for k in range(1, 7)},
    **{'breath_%d' % k: ((lambda k=k: d_breath(400 + k, True)), dict(lvl=-17)) for k in range(1, 4)},
    'inhale': ((lambda: d_breath(410, False)), dict(lvl=-19)),
}


# ---------------------------------------------------------------- mixed takes: designed in numpy round CC0 recordings (need DL)
# The crumbling wall: each blow a dull knock into rubble and a crack that runs (crk A, the first; crk B, longer and higher, the
# second), and its fall (crumble): a hard snap as it breaks, a heavy crunch, its stones dropping and bouncing on the flags, each
# a few hits closer together and quieter (a bounce), the bigger ones lower, a rumble under it all and a hiss of dust after.
# The stones are single impacts cut out of rubberduck's rock falls (break75) at their onsets; the crunch is his rock breaking;
# the weight is themightyglider's boulder drop; the crack, his Breaking Rock and SoundCollectah's cracking; the rumble and the
# hiss are shaped noise.
def _rs(x, rate):                                   # played at a rate (pitch and length), by linear interpolation
    np = _np(); n = int(len(x) / rate); return np.interp(np.arange(n) * rate, np.arange(len(x)), x)


def _onsets(x, lo=0.004, hi=0.16, thr=0.18):        # single knocks cut out of a clatter: each from its onset to the next (or hi)
    np = _np(); hop = int(SR * 0.002); n = len(x) // hop; env = np.sqrt((x[:n * hop].reshape(n, hop) ** 2).mean(1)); m = env.max()
    on = [i for i in range(2, n) if env[i] > thr * m and env[i] > 2.2 * env[i - 2] and env[i] >= env[i - 1]]
    keep = []; [keep.append(i) for i in on if not keep or i - keep[-1] > int(0.03 * SR / hop)]
    cuts = []
    for j, i in enumerate(keep):
        a = max(0, i * hop - int(lo * SR)); b = min(len(x), a + int(hi * SR)); nx = keep[j + 1] * hop - int(0.004 * SR) if j + 1 < len(keep) else b
        y = x[a:max(a + int(0.03 * SR), min(b, nx))].copy(); f = min(len(y) // 3, int(0.03 * SR)); y[-f:] *= np.cos(np.linspace(0, np.pi / 2, f)) ** 2
        cuts.append(y / (np.abs(y).max() + 1e-9))
    return cuts


def _put(out, y, at, g=1.0):
    n = min(len(y), len(out) - at)
    if n > 0 and at >= 0: out[at:at + n] += y[:n] * g


def _stones(dl):
    if not hasattr(_stones, 'c'):
        c = []
        for k in (1, 2, 3, 5, 6, 9):
            x = load(glob.glob(os.path.join(dl, 'break75/x/bfh1_rock_falling_0%d.ogg' % k))[0], af='highpass=f=70:poles=2'); c += _onsets(x)
        _stones.c = c
    return _stones.c


def m_crack(dl, seed, size):                        # a crack running through rubble: a snap, a ripple of ticks rising, grit trickling
    np = _np(); r = np.random.default_rng(seed); N = int(SR * (0.55 + 0.35 * size)); t = np.arange(N) / SR; out = np.zeros(N)
    src = load(glob.glob(os.path.join(dl, 'fs_groundcrack/x/157804_*'))[0], 0.24, 0.6, 'highpass=f=150:poles=2')
    _put(out, nrm(_rs(src, 1.05 + 0.25 * size + r.uniform(-0.05, 0.05))), 0, 0.85)
    tick = crackles(N, 90 + 140 * size, seed, 900 + 1400 * size, 7500, circ=False, dec=(0.0008, 0.004), env=np.exp(-t / (0.12 + 0.18 * size)))
    out += nrm(tick) * (0.5 + 0.25 * size)
    grit = band(r.normal(size=N), 1500, 6000) * np.clip(t / 0.06, 0, 1) * np.exp(-t / (0.15 + 0.2 * size)) * 0.18
    return out + grit


def m_knock(dl, seed):                              # a blow into the rubble: the dull weight of it, a stone cracking, chips
    np = _np(); r = np.random.default_rng(seed); N = int(SR * 0.6); t = np.arange(N) / SR; out = np.zeros(N)
    bd = load(glob.glob(os.path.join(dl, 'boulder/x/boulder_drop_0.ogg'))[0], 0, 0.5, 'highpass=f=40:poles=2')
    _put(out, nrm(_rs(bd, r.uniform(1.15, 1.35))), 0, 0.8)
    hit = load(glob.glob(os.path.join(dl, 'break75/x/bfh1_rock_hit_01.ogg'))[0])
    _put(out, nrm(_rs(hit, r.uniform(0.75, 0.9))), int(0.002 * SR), 0.7)
    out += np.sin(sweep(N, 120, 48)) * np.exp(-t / 0.07) * 0.45
    st = _stones(dl)
    for k in range(r.integers(3, 6)): _put(out, _rs(st[r.integers(len(st))], r.uniform(1.4, 2.0)), int(r.uniform(0.04, 0.32) * SR), r.uniform(0.12, 0.3))
    return out


def m_crumble(dl, seed):                            # the wall coming down
    np = _np(); r = np.random.default_rng(seed); N = int(SR * 3.0); t = np.arange(N) / SR; out = np.zeros(N)
    # the break: a hard snap and the crunch of it giving
    rb = load(glob.glob(os.path.join(dl, 'rockbreak/x/rock_break_0.ogg'))[0], 0, None, 'highpass=f=60:poles=2')
    _put(out, nrm(_rs(rb, r.uniform(0.82, 0.92))), 0, 0.9)
    cr = load(glob.glob(os.path.join(dl, 'break75/x/bfh1_rock_breaking_0%d.ogg' % (1 + seed % 3)))[0], 0, None, 'highpass=f=50:poles=2')
    _put(out, nrm(_rs(cr, r.uniform(0.72, 0.82))), int(0.015 * SR), 0.85)
    snap = crackles(int(0.12 * SR), 400, seed, 1500, 9000, circ=False, dec=(0.0006, 0.003)); _put(out, nrm(snap) * np.exp(-np.arange(len(snap)) / SR / 0.04), 0, 0.5)
    # its weight: the drop, a low thump falling away
    bd = load(glob.glob(os.path.join(dl, 'boulder/x/boulder_drop_0.ogg'))[0], 0, None, 'highpass=f=30:poles=2')
    _put(out, nrm(_rs(bd, r.uniform(0.78, 0.88))), int(0.05 * SR), 0.9)
    out += np.sin(sweep(N, 78, 30)) * np.clip((t - 0.04) / 0.01, 0, 1) * np.exp(-np.maximum(t - 0.04, 0) / 0.32) * 0.55
    # the stones: each drops, strikes, and bounces two or three times closer together and quieter; the big ones lower, first
    st = _stones(dl); n = r.integers(13, 18)
    for k in range(n):
        big = k < 5; at = (0.1 + r.uniform(0, 0.25) if big else 0.18 + r.exponential(0.35)) ; g = (r.uniform(0.8, 1.0) if big else r.uniform(0.35, 0.75)) * np.exp(-max(0, at - 0.3) / 1.4)
        rate = r.uniform(0.62, 0.8) if big else r.uniform(0.9, 1.35); gap = r.uniform(0.12, 0.2) if big else r.uniform(0.07, 0.14)
        for b in range(r.integers(2, 4)):
            if at > 2.6: break
            _put(out, _rs(st[r.integers(len(st))], rate * (1 + 0.06 * b)), int(at * SR), g); at += gap; gap *= r.uniform(0.55, 0.7); g *= r.uniform(0.35, 0.5)
    # a rattle of small stuff as it settles
    out += nrm(crackles(N, 50, seed + 7, 700, 5000, circ=False, dec=(0.002, 0.008), env=np.clip((t - 0.2) / 0.2, 0, 1) * np.exp(-np.maximum(t - 0.4, 0) / 0.7))) * 0.1
    # the rumble under it, and the dust: a long soft hiss, coming up as the stones stop and dying away
    deb = load(glob.glob(os.path.join(dl, 'fs_stonecrack/x/703247_*'))[0], 0, 3.0, 'lowpass=f=260:poles=2,highpass=f=30:poles=2')
    deb = np.pad(deb, (0, max(0, N - len(deb))))[:N]; out += nrm(deb) * np.clip(t / 0.05, 0, 1) * np.exp(-t / 0.55) * 0.32
    hiss = band(r.normal(size=N), 1800, 6500) * np.clip((t - 0.25) / 0.4, 0, 1) * np.exp(-np.maximum(t - 0.65, 0) / 0.8)
    out += nrm(hiss) * 0.07
    return out


# For the boss entrance (batch 5): a brazier catching (a whoomp of gas taking light in an iron bowl, the bowl's ring, the fire
# crackling up: themightyglider's Catching fire over a designed whoomp), the drone after the grate (three low tones beating
# slowly over a rumble, swelling and dying), flags splitting under a fist with a hot hiss (the crack, a rupture's crunch, a
# seething hiss), and a heavy stamp for each letter of the title card (a soft low thump, no click).
def m_ignite(dl, seed):
    np = _np(); r = np.random.default_rng(seed); N = int(SR * 1.6); t = np.arange(N) / SR; out = np.zeros(N)
    nz = r.normal(size=N); env = np.clip(t / 0.06, 0, 1) ** 2 * np.exp(-np.maximum(t - 0.06, 0) / 0.22)
    out += nrm(band(nz, 60, 420)) * env * 0.9                                          # the gas taking: a low breath of flame
    out += np.sin(sweep(N, 95, 42)) * np.clip((t - 0.04) / 0.01, 0, 1) * np.exp(-np.maximum(t - 0.04, 0) / 0.18) * 0.6
    for f, a in ((410, 1), (1090, 0.5), (1720, 0.3)): out += np.sin(2 * np.pi * f * r.uniform(0.97, 1.03) * t) * np.exp(-t / 0.5) * np.clip(t / 0.005, 0, 1) * 0.05 * a   # the iron bowl's ring
    fl = load(glob.glob(os.path.join(dl, 'catchfire/x/flame_0.ogg'))[0], 0, None, 'highpass=f=80:poles=2'); fl = _rs(fl, r.uniform(0.85, 0.95))
    _put(out, nrm(fl) * np.linspace(1, 0.4, len(fl)), int(0.03 * SR), 0.55)
    out += nrm(crackles(N, 40, seed, 900, 6000, circ=False, dec=(0.001, 0.006), env=np.clip((t - 0.15) / 0.2, 0, 1) * np.exp(-np.maximum(t - 0.4, 0) / 0.6))) * 0.25
    return out


def m_drone(seed):
    np = _np(); r = np.random.default_rng(seed); N = int(SR * 4.5); t = np.arange(N) / SR; T = N / SR
    sw = np.clip(t / 0.9, 0, 1) ** 1.5 * np.clip((T - t) / 1.6, 0, 1) ** 1.2; x = np.zeros(N)
    for f, a in ((36, 1), (36.7, 0.8), (54.3, 0.45), (72.5, 0.22), (108.6, 0.08)): x += np.sin(2 * np.pi * f * t + r.uniform(0, 6)) * a
    x *= 1 + 0.15 * np.sin(2 * np.pi * 0.45 * t)
    rum = band(r.normal(size=N), 25, 140) * (1 + 0.4 * lfo(N, 1.2, seed)); air = band(r.normal(size=N), 300, 900) * 0.04
    return (nrm(x) * 0.8 + nrm(rum) * 0.35 + air) * sw


def m_floorcrack(dl, seed):
    np = _np(); r = np.random.default_rng(seed); N = int(SR * 1.5); t = np.arange(N) / SR; out = np.zeros(N)
    ck = m_crack(dl, seed, 1)[:N]; out[:len(ck)] += ck * 0.9                            # the flags splitting
    ru = load(glob.glob(os.path.join(dl, 'fs_stonecrack/x/70324%d_*' % (7 + seed % 2)))[0], 0, 1.2, 'highpass=f=45:poles=2')
    _put(out, nrm(ru) * np.exp(-np.arange(len(ru)) / SR / 0.35), int(0.01 * SR), 0.6)    # the crunch of them giving
    out += np.sin(sweep(N, 85, 34)) * np.exp(-t / 0.25) * 0.5
    hiss = band(r.normal(size=N), 2500, 9000) * (0.6 + 0.4 * lfo(N, 9, seed + 3)) * np.clip((t - 0.08) / 0.12, 0, 1) * np.exp(-np.maximum(t - 0.2, 0) / 0.5)
    out += nrm(hiss) * 0.22 + nrm(crackles(N, 120, seed + 9, 2500, 8000, circ=False, dec=(0.0005, 0.002), env=np.exp(-np.maximum(t - 0.15, 0) / 0.4) * np.clip(t / 0.1, 0, 1))) * 0.18
    return out


def m_stamp(seed):
    np = _np(); r = np.random.default_rng(seed); N = int(SR * 0.45); t = np.arange(N) / SR
    body = np.sin(sweep(N, r.uniform(78, 92), 40)) * np.clip(t / 0.004, 0, 1) * np.exp(-t / 0.11)
    thud = band(r.normal(size=N), 40, 260) * np.clip(t / 0.003, 0, 1) * np.exp(-t / 0.05)
    felt = band(r.normal(size=N), 300, 1200) * np.clip(t / 0.006, 0, 1) * np.exp(-t / 0.018) * 0.25    # (a soft face to it: no click)
    return nrm(body) * 0.8 + nrm(thud) * 0.45 + nrm(felt) * 0.12


MIX = {
    **{'crumble_%d' % k: ((lambda dl, k=k: m_crumble(dl, 600 + k)), dict(lvl=-10, fade=0.9)) for k in range(1, 4)},
    **{'chit_%d' % k: ((lambda dl, k=k: m_knock(dl, 620 + k)), dict(lvl=-12, fade=0.15)) for k in range(1, 4)},
    **{'crkA_%d' % k: ((lambda dl, k=k: m_crack(dl, 640 + k, 0)), dict(lvl=-15, fade=0.2)) for k in range(1, 3)},
    **{'crkB_%d' % k: ((lambda dl, k=k: m_crack(dl, 650 + k, 1)), dict(lvl=-13, fade=0.25)) for k in range(1, 3)},
    **{'ignite_%d' % k: ((lambda dl, k=k: m_ignite(dl, 700 + k)), dict(lvl=-12, fade=0.5)) for k in range(1, 3)},
    'drone': ((lambda dl: m_drone(710)), dict(lvl=-15, fade=1.2)),
    **{'fcrack_%d' % k: ((lambda dl, k=k: m_floorcrack(dl, 720 + k)), dict(lvl=-11, fade=0.4)) for k in range(1, 3)},
    **{'stamp_%d' % k: ((lambda dl, k=k: m_stamp(730 + k)), dict(lvl=-13, fade=0.15)) for k in range(1, 4)},
}


def mixes(dl, only=None):
    n = 0
    for name, (fn, o) in MIX.items():
        if only and not any(name == k or name.startswith(k + '_') for k in only): continue
        write_ogg(name, shape(fn(dl), o), o.get('q', 2)); n += 1
    print(n, 'mixed')


def write_ogg(name, x, q=2):
    import numpy as np, tempfile, wave
    out = os.path.join(SND, name + '.ogg'); pcm = (np.clip(x, -1, 1) * 32767).astype('<i2').tobytes()
    with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as f: tmp = f.name
    with wave.open(tmp, 'wb') as wv: wv.setnchannels(1); wv.setsampwidth(2); wv.setframerate(SR); wv.writeframes(pcm)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', tmp, '-c:a', 'libvorbis', '-q:a', str(q), '-ar', str(SR), '-ac', '1', out], check=True)
    os.unlink(tmp)


def design(only=None):
    import numpy as np
    n = 0
    for name, (fn, o) in DESIGN.items():
        if only and name not in only: continue
        x = np.asarray(fn(), dtype='float64')
        if o.get('loop'):                           # (already seamless: only its level is set)
            w = int(SR * 0.05); loud = max(np.sqrt((x[i:i + w] ** 2).mean()) for i in range(0, len(x) - w, w // 2))
            x = x * min(10 ** (o['lvl'] / 20) / loud, 10 ** (-1 / 20) / np.abs(x).max())
        else: x = shape(x, o)
        write_ogg(name, x, o.get('q', 3 if o.get('loop') else 2)); n += 1
    print(n, 'designed')


def build(dl, only=None):
    import numpy as np, tempfile, wave
    done = 0
    for name, (src, t0, t1, o) in RECIPE.items():
        if only and not any(name == k or name.startswith(k + '_') for k in only): continue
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
    if len(sys.argv) > 2 and sys.argv[1] == 'build': build(sys.argv[2], sys.argv[3:] or None); mixes(sys.argv[2], sys.argv[3:] or None); design(sys.argv[3:] or None); pack()
    elif len(sys.argv) > 2 and sys.argv[1] == 'mix': mixes(sys.argv[2], sys.argv[3:] or None); pack()
    elif len(sys.argv) > 1 and sys.argv[1] == 'design': design(sys.argv[2:] or None); pack()
    elif len(sys.argv) > 1 and sys.argv[1] == 'report': report()
    else: pack()
